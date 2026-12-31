import type { ObjectExpression } from "oxc-parser";

import type { ParsedSource } from "./ast";
import type { ContentFeatures } from "./content-features";
import type { GenerateContext } from "./generators";

import { ConfigError, UserError } from "../errors";
import {
  editableProperty,
  lookupModule,
  readParsed,
  readRootContainer,
  specifierFor,
  UnsupportedStructureError,
  withManual,
} from "./api-tree";
import {
  addNamedImport,
  addProperty,
  appendToArray,
  applyEdits,
  arrayValue,
  findCalls,
  findConstInit,
  isExported,
  listImports,
  objectArgument,
  parseSource,
  topLevelNames,
  unwrap,
} from "./ast";
import {
  contentSettings,
  resolveContentFeatures,
  withPagePreset,
} from "./content-features";
import { planLabels } from "./content-labels";
import { planContentPages } from "./content-pages";
import { planContentTests } from "./content-tests";
import {
  ensureBuilders,
  locatePermissionStaff,
  planModule,
  propertyKey,
  readAdminPermissions,
  STAFF_PERMISSIONS,
} from "./generators";
import { assertSegment, camelCase, humanize } from "./names";
import { API_BUILDERS, API_CONFIG } from "./project";

export interface ContentField {
  name: string;
  optional: boolean;
  type: ContentFieldType;
}

export type ContentFieldType =
  | "boolean"
  | "file[]"
  | "int"
  | "number"
  | "richText"
  | "slug"
  | "text"
  | "textarea";

const CONTENT_FIELD_TYPES: Record<
  ContentFieldType,
  (optional: boolean, title: string, uuid: boolean) => string
> = {
  boolean: () => "field.boolean({ defaultValue: false })",
  "file[]": optional =>
    `field.file({ multiple: true, maxBytes: 5242880, max: 10${optional ? "" : ", min: 1"} })`,
  int: optional =>
    `field.number({ integer: true${optional ? ", nullable: true" : ", required: true"} })`,
  number: optional =>
    `field.number({ integer: false${optional ? ", nullable: true" : ", required: true"} })`,
  richText: optional =>
    `field.richText({${optional ? " nullable: true" : " required: true"} })`,
  slug: (_, title, uuid) =>
    uuid
      ? "field.slug({ generated: true })"
      : `field.slug({ source: ${JSON.stringify(title)}, idPrefix: true })`,
  textarea: optional =>
    `field.textarea({ maxLength: 4000${optional ? ", nullable: true" : ", required: true"} })`,
  text: optional =>
    `field.text({ maxLength: 200${optional ? ", nullable: true" : ", required: true"} })`,
};

const CONTENT_ID = /^[a-z0-9]+(?:\.[a-z0-9-]+)+$/;
const TABLE_NAME = /^[a-z][a-z0-9_]*$/;

export const parseContentFields = (input: string): ContentField[] => {
  const fields = input
    .split(",")
    .map(part => part.trim())
    .filter(part => part !== "")
    .map(part => {
      const [, name, optional, type] =
        /^([^:?\s]+)(\?)?\s*:\s*(\S+)$/.exec(part) ?? [];
      if (name === undefined || type === undefined) {
        throw new UserError(`"${part}" is not a field definition.`, {
          details: [
            "Write fields as name:type, e.g. title:text,body:richText,featured?:boolean.",
          ],
        });
      }
      if (
        !/^[a-z][A-Za-z0-9]*$/.test(name) ||
        ["createdAt", "id", "updatedAt"].includes(name) ||
        Object.hasOwn(Object.prototype, name)
      ) {
        throw new UserError(`"${name}" is not a supported field name.`, {
          details: [
            "Use camelCase. id, createdAt and updatedAt are added by the Content Engine.",
          ],
        });
      }
      if (!Object.hasOwn(CONTENT_FIELD_TYPES, type)) {
        throw new UserError(
          `"${type}" is not a supported content field type here.`,
          {
            hint: `Use one of: ${Object.keys(CONTENT_FIELD_TYPES).join(", ")}. Add other field helpers by hand afterwards.`,
          },
        );
      }

      return {
        name,
        optional: optional === "?",
        type: type as ContentFieldType,
      };
    });

  if (!fields.some(field => field.type === "text" && !field.optional)) {
    throw new UserError(
      "A content type needs a required text field for its title.",
      {
        details: [
          "The first required text field becomes admin.titleField, which the AdminCP list and pickers show.",
          'For example: --fields "title:text,body:richText".',
        ],
      },
    );
  }

  const names = fields.map(field => field.name);
  const duplicate = names.find((name, index) => names.indexOf(name) !== index);
  if (duplicate !== undefined)
    throw new UserError(`The field "${duplicate}" is listed twice.`);

  return fields;
};

export interface ContentResourceOptions extends ContentFeatures {
  /** Set internally by the feed page preset. */
  feed?: boolean;
  fields: readonly ContentField[];
  id?: string;
  idStrategy: "bigint" | "serial" | "uuid";
  singular?: string;
  tableName?: string;
}

export interface ContentResourceResult {
  adminPath: string;
  contentTypeId: string;
  permissionModule: string;
  publicApi: boolean;
  publicPath: string;
  tableName: string;
}

const shortName = (pluginId: string) =>
  pluginId.includes("/") ? pluginId.slice(pluginId.indexOf("/") + 1) : pluginId;

const NAV = "src/admin/nav.tsx";
const CONTENT = "src/admin/content.tsx";
const RE_EXPORT =
  /^\s*export\s*\{\s*adminNav\s+as\s+adminContent\s*\}\s*from\s*["']\.\/nav["'];?\s*$/;

const CONTENT_ADMIN_PERMISSIONS = [
  "can_view",
  "can_create",
  "can_edit",
  "can_delete",
] as const;

const assertContentPermissions = (
  ctx: GenerateContext,
  permissionModule: string,
  extra: string[] = [],
): void => {
  const required = [...CONTENT_ADMIN_PERMISSIONS, ...extra];
  const declarations = readAdminPermissions(ctx);
  const lines = required.map(permission =>
    permission === "can_view"
      ? `    "can_view",`
      : `    { permission: ${JSON.stringify(permission)}, dependsOn: ["${permission === "can_restore" ? "can_edit" : "can_view"}"] },`,
  );

  if (declarations.status === "unresolved") {
    throw new UnsupportedStructureError(
      `Cannot tell whether the plugin declares the "${permissionModule}" permission module itself: ${declarations.reason}.`,
      [
        `The Content Engine adds ${required.join(", ")} to "${permissionModule}" only when the plugin does not declare that module.`,
      ],
      [
        `Check the admin permissions of the plugin's defineStaffPermissions(manifest, {...}) by hand: they must either have no ${JSON.stringify(permissionModule)} key, or list all of these:`,
        `  ${propertyKey(permissionModule)}: [`,
        ...lines,
        "  ],",
        `Then declare them with defineStaffPermissions(manifest, { admin }) in ${STAFF_PERMISSIONS}, pass that export as permissionStaff, and run the command again.`,
      ],
    );
  }

  const declared = declarations.modules.get(permissionModule);
  if (declared === undefined) return;

  const have = new Set(declared);
  const missing = required.filter(permission => !have.has(permission));
  if (missing.length === 0) return;

  const location = locatePermissionStaff(ctx);
  const file = location.kind === "defined" ? location.file : STAFF_PERMISSIONS;
  throw new ConfigError(
    `The plugin declares the permission module "${permissionModule}" without ${missing.join(", ")}.`,
    {
      details: [
        `The Content Engine adds ${required.join(", ")} to "${permissionModule}" only when the plugin does not declare it, and ${file} declares it with ${declared.length === 0 ? "no permissions" : declared.join(", ")}.`,
        "The generated staff routes would require permissions nobody can be granted. Nothing was written.",
        `Add the missing ones to admin[${JSON.stringify(permissionModule)}] in ${file}:`,
        ...lines.filter((_, index) => !have.has(required[index] ?? "can_view")),
        `Or remove the ${JSON.stringify(permissionModule)} entry, so the Content Engine declares them itself.`,
      ],
      hint: "Then run the command again.",
    },
  );
};

const navEntry = (definition: string) =>
  `{ definition: ${definition}, icon: <FileTextIcon aria-hidden weight="duotone" /> }`;

/** Search URLs are checked at API startup against the plugin's browser-safe ./content export. */
const planPublicContent = (
  { plan, project }: GenerateContext,
  definition: string,
  definitionFile: string,
): void => {
  const file = "src/content.ts";
  const specifier = specifierFor(project, file, definitionFile, false);
  const reason = `register ${definition} for public URL checks`;
  if (plan.exists("src/content.tsx")) {
    throw new ConfigError(
      "Cannot safely generate src/content.ts alongside src/content.tsx.",
    );
  }
  const source = plan.read(file);
  if (source === null) {
    plan.create(
      file,
      `import { ${definition} } from ${JSON.stringify(specifier)};

export const contentTypes = [${definition}];
`,
      reason,
    );
    return;
  }

  const parsed = parseSource(file, source);
  // Only extend the exported binding itself, not a local namesake of a re-export.
  const init = parsed.program.body
    .flatMap(statement =>
      statement.type === "ExportNamedDeclaration" &&
      statement.declaration?.type === "VariableDeclaration" &&
      statement.declaration.kind === "const"
        ? statement.declaration.declarations
        : [],
    )
    .find(
      ({ id }) => id.type === "Identifier" && id.name === "contentTypes",
    )?.init;
  const list = init && unwrap(init);
  if (list?.type !== "ArrayExpression") {
    throw new ConfigError(`Cannot safely extend contentTypes in ${file}.`, {
      hint: "Use `export const contentTypes = [...]` and run the command again.",
    });
  }
  if (topLevelNames(parsed.program).has(definition)) {
    throw new UserError(`${file} already declares ${definition}.`);
  }
  plan.update(
    file,
    applyEdits(source, [
      ...addNamedImport(parsed, specifier, definition),
      ...appendToArray(source, list, definition),
    ]),
    reason,
  );
};

const planAdminNav = (
  ctx: GenerateContext,
  definition: string,
  definitionFile: string,
  key: "containers" | "contentTypes" = "contentTypes",
): void => {
  const { plan, project } = ctx;
  const manual = [
    `Import ${definition} and FileTextIcon (@phosphor-icons/react/ssr) in ${NAV}, and add`,
    `  ${navEntry(definition)}`,
    `to the ${key} of its adminNav. src/admin/content.tsx must list it too.`,
  ];

  const contentSource = plan.read(CONTENT);
  const navSource = plan.read(NAV);

  if (
    contentSource !== null &&
    !RE_EXPORT.test(
      contentSource.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "").trim(),
    )
  ) {
    throw new UnsupportedStructureError(
      `${CONTENT} builds its own adminContent, so the generator cannot add the screen safely.`,
      [
        `Only a missing ${CONTENT} or \`export { adminNav as adminContent } from "./nav"\` is edited automatically.`,
      ],
      manual,
    );
  }

  if (navSource === null) {
    plan.create(
      NAV,
      `import type { AdminNavPluginSource } from "@vitnode/core/lib/plugin";

import { FileTextIcon } from "@phosphor-icons/react/ssr";

import { ${definition} } from ${JSON.stringify(specifierFor(project, NAV, definitionFile, true))};
import { manifest } from ${JSON.stringify(specifierFor(project, NAV, "src/manifest.gen.ts", true))};

/** The plugin's AdminCP sidebar entries. */
export const adminNav = {
  pluginId: manifest.id,
  ${key}: [${navEntry(definition)}],
} satisfies AdminNavPluginSource;
`,
      "AdminCP sidebar entry",
    );
  } else {
    let parsed: ParsedSource = parseSource(NAV, navSource);
    const init = findConstInit(parsed.program, "adminNav");
    const object = init === null ? null : unwrap(init);
    if (object?.type !== "ObjectExpression") {
      throw new UnsupportedStructureError(
        `${NAV} has no plain \`export const adminNav = { ... }\` object.`,
        [],
        manual,
      );
    }
    withManual(manual, () =>
      editableProperty(parsed, object, key, `adminNav in ${NAV}`),
    );

    let source = navSource;
    for (const [specifier, name] of [
      ["@phosphor-icons/react/ssr", "FileTextIcon"],
      [specifierFor(project, NAV, definitionFile, true), definition],
    ] as const) {
      if (topLevelNames(parsed.program).has(name)) {
        if (name === "FileTextIcon") continue;
        throw new UserError(`${NAV} already declares ${name}.`);
      }
      source = applyEdits(source, addNamedImport(parsed, specifier, name));
      parsed = parseSource(NAV, source);
    }

    const reread = unwrap(
      findConstInit(parsed.program, "adminNav") ?? object,
    ) as ObjectExpression;
    const property = withManual(manual, () =>
      editableProperty(parsed, reread, key, `adminNav in ${NAV}`),
    );
    const list = arrayValue(property);
    if (property !== null && list === null) {
      throw new UnsupportedStructureError(
        `adminNav.${key} in ${NAV} is not an array literal.`,
        [],
        manual,
      );
    }
    source = applyEdits(
      source,
      list === null
        ? addProperty(
            source,
            reread,
            `${key}: [${navEntry(definition)}]`,
            "pluginId",
          )
        : appendToArray(source, list, navEntry(definition)),
    );
    plan.update(NAV, source, `AdminCP sidebar entry for ${definition}`);
  }

  if (contentSource === null) {
    plan.create(
      CONTENT,
      `// The AdminCP screens: the same content types as the sidebar.
export { adminNav as adminContent } from "./nav";
`,
      "AdminCP screens, re-using the sidebar list",
    );
  }
};

const ensureContentBuilders = (
  ctx: GenerateContext,
  publicApi: boolean,
): void => {
  const parsed = readParsed(ctx.plan, API_BUILDERS);
  const builders = ["buildContentAdminModule"];
  if (publicApi) builders.push("buildContentPublicModule");
  const missing = builders.filter(name => !isExported(parsed.program, name));
  if (missing.length === 0) return;

  const names = topLevelNames(parsed.program);
  const binding = names.has("contentBuilders")
    ? "generatedContentBuilders"
    : "contentBuilders";
  if (
    !names.has("manifest") ||
    names.has(binding) ||
    missing.some(name => names.has(name))
  ) {
    throw new UnsupportedStructureError(
      `${API_BUILDERS} cannot export ${missing.join(", ")} safely.`,
      [],
      [
        'import { bindContentPlugin } from "@vitnode/api/content/server";',
        "const contentBuilders = bindContentPlugin(manifest);",
        ...missing.map(
          name => `export const ${name} = contentBuilders.${name};`,
        ),
      ],
    );
  }

  const source = applyEdits(
    parsed.source,
    addNamedImport(parsed, "@vitnode/api/content/server", "bindContentPlugin"),
  );
  const declarations = missing.map(
    name => `export const ${name} = ${binding}.${name};`,
  );
  ctx.plan.update(
    API_BUILDERS,
    `${source.trimEnd()}

const ${binding} = bindContentPlugin(manifest);

${declarations.join("\n")}
`,
    "bind the Content Engine builders",
  );
};

interface Registration {
  file: string;
  key: "containers" | "contentTypes";
  symbol: string;
}

/** Append to the effective literal, never a shadowed property or dynamic list. */
const appendRegistration = (
  parsed: ParsedSource,
  options: ObjectExpression,
  key: string,
  entry: string,
) => {
  const property = editableProperty(parsed, options, key, parsed.path);
  if (property === null) {
    return addProperty(parsed.source, options, `${key}: [${entry}]`);
  }

  const list = arrayValue(property);
  if (
    list === null ||
    list.elements.some(item => item?.type === "SpreadElement")
  ) {
    throw new UnsupportedStructureError(
      `Use a literal ${key} array without spreads in ${parsed.path}.`,
      [],
    );
  }

  return appendToArray(parsed.source, list, entry);
};

const planContentModule = (
  ctx: GenerateContext,
  surface: "admin" | "public",
  registrations: Registration[],
): void => {
  const { plan, project } = ctx;
  const isAdmin = surface === "admin";
  const builder = isAdmin
    ? "buildContentAdminModule"
    : "buildContentPublicModule";
  const lookup = isAdmin ? lookupModule(plan, project, ["admin"]) : null;
  const admin =
    lookup === null
      ? null
      : lookup.status === "found"
        ? lookup.module
        : planModule(ctx, ["admin"], { parents: false });
  const root = admin ? null : readRootContainer(plan, project);
  if (
    root?.entries.some(
      entry =>
        entry.kind === "unresolved" ||
        (entry.kind === "module" && entry.source.name === "content"),
    )
  ) {
    throw new UnsupportedStructureError(
      "Cannot safely mount a generated public content module.",
      [
        "Use direct module references and reserve content for the Content Engine.",
      ],
    );
  }

  const file = admin?.file ?? API_CONFIG;
  let parsed = readParsed(plan, file);
  const imports = [{ file: API_BUILDERS, symbol: builder }, ...registrations];
  for (const item of imports) {
    const specifier = specifierFor(project, file, item.file, true);
    if (topLevelNames(parsed.program).has(item.symbol)) {
      if (
        item.symbol === builder &&
        listImports(parsed.program).some(
          info =>
            info.source === specifier &&
            info.locals.some(
              local =>
                !local.isType &&
                local.local === builder &&
                local.imported === builder,
            ),
        )
      )
        continue;
      throw new UserError(`${file} already declares ${item.symbol}.`);
    }
    const source = applyEdits(
      parsed.source,
      addNamedImport(parsed, specifier, item.symbol),
    );
    parsed = parseSource(file, source);
  }

  for (const { key, symbol } of registrations) {
    const init = admin && findConstInit(parsed.program, admin.exportName);
    const call = admin
      ? init && unwrap(init)
      : findCalls(parsed.program, "buildApiPlugin")[0];
    const options =
      call?.type === "CallExpression" ? objectArgument(call) : null;
    if (options === null) {
      throw new UnsupportedStructureError(
        `Cannot read the ${surface} module in ${file}.`,
        [],
      );
    }

    const modules = arrayValue(
      editableProperty(parsed, options, "modules", file),
    );
    const existing = (modules?.elements ?? []).flatMap(node => {
      if (!node || node.type === "SpreadElement") return [];
      const value = unwrap(node);

      return value.type === "CallExpression" &&
        value.callee.type === "Identifier" &&
        value.callee.name === builder
        ? [value]
        : [];
    });
    if (
      existing.length > 1 ||
      modules?.elements.some(item => item?.type === "SpreadElement")
    ) {
      throw new UnsupportedStructureError(
        `Use a single ${builder} in a modules array without spreads in ${file}.`,
        [],
      );
    }
    const first = existing[0];
    const target = first ? objectArgument(first) : options;
    if (!target) {
      throw new UnsupportedStructureError(
        `Use a literal argument for ${builder} in ${file}.`,
        [],
      );
    }

    const edits = first
      ? appendRegistration(parsed, target, key, symbol)
      : appendRegistration(
          parsed,
          options,
          "modules",
          `${builder}({ ${key}: [${symbol}] })`,
        );
    parsed = parseSource(file, applyEdits(parsed.source, edits));
  }

  plan.update(
    file,
    parsed.source,
    `mount ${registrations.map(entry => entry.symbol).join(", ")} in the ${surface} module`,
  );
};

export const planContentResource = (
  ctx: GenerateContext,
  name: string,
  input: ContentResourceOptions,
): ContentResourceResult => {
  const options = withPagePreset(input);
  const { plan, project } = ctx;
  assertSegment(name, "resource name");
  const features = resolveContentFeatures(name, options);
  const plugin = shortName(project.id);
  const prefix = plugin.replace(/[^a-z0-9]/g, "");
  const contentTypeId = options.id ?? `${prefix}.${name}`;
  const tableName =
    options.tableName ??
    `${plugin.replace(/[^a-z0-9]+/g, "_")}_${name.replace(/-/g, "_")}`;

  if (!CONTENT_ID.test(contentTypeId)) {
    throw new UserError(`"${contentTypeId}" is not a valid content type id.`, {
      details: [
        'It must look like "plugin.entity": lower-case, dot separated, no dash in the first part.',
      ],
      hint: "Pass one with --content-id, e.g. --content-id sitenotes.articles.",
    });
  }
  if (
    !TABLE_NAME.test(tableName) ||
    tableName.length + (options.comments ? 9 : 0) > 63
  ) {
    throw new UserError(`"${tableName}" is not a valid table name.`, {
      hint: "Pass one with --table, in snake_case starting with a letter.",
    });
  }

  const entity = contentTypeId.split(".").slice(1).join("_");
  const permissionModule = entity
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const camel = camelCase(name);
  const definition = `${camel}ContentType`;
  const model = `${camel}Content`;
  const definitionFile = `src/content/${name}.ts`;
  const modelFile = `src/database/${name}.ts`;
  const adminPath = `${plugin.replace(/[^a-z0-9-]/g, "")}/${name}`;
  const title =
    options.fields.find(field => field.type === "text" && !field.optional)
      ?.name ?? "";
  const plural = humanize(name);
  const singular = options.singular ?? plural;

  const sections = `${camel}Sections`;
  const sectionFile = `src/content/${name}-sections.ts`;
  const comment = `${camel}CommentsContentType`;
  const commentFile = `src/content/${name}-comments.ts`;
  const extras = [
    ...(features.publication ? ["can_publish"] : []),
    ...(features.write ? ["can_restore", "can_hide"] : []),
  ];
  assertContentPermissions(ctx, permissionModule, extras);
  ensureBuilders(ctx);
  ensureContentBuilders(ctx, features.publicApi);
  const registrations: Registration[] = [
    { file: modelFile, key: "contentTypes", symbol: model },
  ];

  if (options.approval) {
    const sectionId = `${contentTypeId}-sections`;
    const module = sectionId.replace(/[^a-z0-9]+/g, "_");
    assertContentPermissions(ctx, module);
    plan.create(
      sectionFile,
      `import { defineContentContainer } from "@vitnode/api/content";

/** Create at least one section in the AdminCP before accepting submissions. */
export const ${sections} = defineContentContainer({
  id: "${sectionId}",
  policies: { defaults: { publish: "approve", edits: "approve" } },
  publicApi: { path: "${name}-sections", fields: [] },
  admin: { path: "${adminPath}-sections" },
});
`,
      "sections with moderator review for submissions and edits",
    );
    registrations.push({
      file: sectionFile,
      key: "containers",
      symbol: sections,
    });
    planLabels(ctx, {
      [project.id]: {
        containers: {
          [`${entity}-sections`]: {
            desc: "Choose where members can post and which changes need approval.",
            label: "{count, plural, one {Section} other {Sections}}",
            title: `${plural} sections`,
          },
        },
      },
      [`${project.id}:${module}`]: `${plural} sections`,
    });
  }

  const fields: ContentField[] = [...options.fields];
  if (features.publicApi && !fields.some(field => field.type === "slug")) {
    fields.push({ name: "slug", optional: false, type: "slug" });
  }
  const descriptors = fields.map(field => {
    const helper = CONTENT_FIELD_TYPES[field.type];

    return `    ${field.name}: ${helper(field.optional, title, options.idStrategy === "uuid")},`;
  });
  if (features.owner) descriptors.push("    author: field.user(),");
  if (options.approval) {
    descriptors.push(
      `    section: field.container({ definition: ${sections}, required: true }),`,
    );
  }

  const sectionImport = options.approval
    ? `import { ${sections} } from "./${name}-sections";\n`
    : "";
  plan.create(
    definitionFile,
    `import { defineContentType, field } from "@vitnode/api/content";
${sectionImport}
/** ${plural}, managed by staff in the AdminCP. */
export const ${definition} = defineContentType({
  id: ${JSON.stringify(contentTypeId)},
  tableName: ${JSON.stringify(tableName)},
${options.idStrategy === "serial" ? "" : `  idStrategy: ${JSON.stringify(options.idStrategy)},\n`}  fields: {
${descriptors.join("\n")}
  },
${contentSettings(name, title, options, features)}  admin: {
    path: ${JSON.stringify(adminPath)},
    titleField: ${JSON.stringify(title)},
    list: {
      columns: [${JSON.stringify(title)}, "updatedAt"],
    },
  },
});
`,
    `content type ${contentTypeId}`,
  );

  if (features.searchable.length > 0) {
    planPublicContent(ctx, definition, definitionFile);
  }

  const junctions = fields
    .filter(field => field.type === "file[]")
    .map(
      field =>
        `export const ${tableName}_${field.name} = ${model}.advancedTables.junctions.${field.name};\n`,
    );
  plan.create(
    modelFile,
    `import { createContentModel } from "@vitnode/api/content/server";

import { ${definition} } from ${JSON.stringify(specifierFor(project, modelFile, definitionFile, true))};

/** The server-side model of {@link ${definition}}. Server-only. */
export const ${model} = createContentModel(${definition});

export const ${tableName} = ${model}.table;
${junctions.join("")}`,
    `model and table ${tableName}`,
  );
  planAdminNav(ctx, definition, definitionFile);
  if (options.approval) planAdminNav(ctx, sections, sectionFile, "containers");

  if (options.comments) {
    const commentsModel = `${camel}CommentsContent`;
    const commentsModelFile = `src/database/${name}-comments.ts`;
    const commentsModule = `${permissionModule}_comments`;
    assertContentPermissions(ctx, commentsModule, [
      "can_publish",
      "can_hide",
      "can_restore",
    ]);

    plan.create(
      commentFile,
      `import { defineContentType, field } from "@vitnode/api/content";

import { ${definition} } from "./${name}";

/** Replies stay under the same record and inherit its visibility. */
export const ${comment} = defineContentType({
  id: "${contentTypeId}-comments",
  tableName: "${tableName}_comments",
  fields: {
    slug: field.slug({ generated: true }),
    body: field.richText({ required: true }),
    author: field.user(),
    root: field.relation({
      target: () => ${definition},
      required: true,
      onDelete: "cascade",
${options.approval ? "      container: true,\n" : ""}    }),
    parent: field.relation({ self: true, nullable: true, onDelete: "set null" }),
  },
  publication: true,
  editorial: true,
  visibility: true,
${options.reactions ? "  reactions: true,\n" : ""}  indexes: [{ on: ["root", "parent", "createdAt"] }],
  publicApi: {
    path: "${name}-comments",
    fields: ["id", "slug", "body", "root", "parent", "publishedAt", "createdAt", "updatedAt"],
    filterableFields: ["root"],
    people: ["author"],
  },
  publicWrite: {
    ownership: { field: "author" },
    create: { fields: ["body", "root", "parent"], status: "${options.approval ? "draft" : "published"}" },
    update: { fields: ["body"], own: true },
  },
  thread: { parent: "parent", root: "root" },
  admin: { path: "${adminPath}-comments", titleField: "slug" },
});
`,
      `threaded comments for ${name}`,
    );
    plan.create(
      commentsModelFile,
      `import { createContentModel } from "@vitnode/api/content/server";

import { ${comment} } from "../content/${name}-comments";
import { ${tableName} } from "./${name}";

export const ${commentsModel} = createContentModel(${comment}, {
  references: { root: () => ${tableName}.id },
});

export const ${tableName}_comments = ${commentsModel}.table;
`,
      `model and table ${tableName}_comments`,
    );
    registrations.push({
      file: commentsModelFile,
      key: "contentTypes",
      symbol: commentsModel,
    });
    planAdminNav(ctx, comment, commentFile);
    planLabels(ctx, {
      [project.id]: {
        content: {
          [`${entity}-comments`]: {
            desc: `Manage comments on ${plural.toLowerCase()}.`,
            fields: {
              author: "Author",
              body: "Comment",
              parent: "Reply to",
              root: singular,
              slug: "Slug",
            },
            label: "{count, plural, one {Comment} other {Comments}}",
            title: `${plural} comments`,
          },
        },
      },
      [`${project.id}:${commentsModule}`]: `${plural} comments`,
    });
  }

  planContentModule(ctx, "admin", registrations);
  if (features.publicApi) planContentModule(ctx, "public", registrations);

  const fieldLabels = Object.fromEntries([
    ...fields.map(field => [
      field.name,
      humanize(field.name.replace(/([A-Z])/g, " $1").toLowerCase()),
    ]),
    ...(features.owner ? [["author", "Author"]] : []),
    ...(options.approval ? [["section", "Section"]] : []),
    ["updatedAt", "Updated"],
  ]);
  planLabels(ctx, {
    [project.id]: {
      content: {
        [entity]: {
          desc: `Manage ${plural.toLowerCase()}.`,
          fields: fieldLabels,
          label: `{count, plural, one {${singular}} other {${plural}}}`,
          title: plural,
        },
      },
      title: humanize(plugin),
    },
    [`${project.id}:${permissionModule}`]: plural,
    [`${project.id}:${permissionModule}:can_view`]: `View ${plural.toLowerCase()}`,
    [`${project.id}:${permissionModule}:can_create`]: `Create ${plural.toLowerCase()}`,
    [`${project.id}:${permissionModule}:can_edit`]: `Edit ${plural.toLowerCase()}`,
    [`${project.id}:${permissionModule}:can_delete`]: `Delete ${plural.toLowerCase()}`,
  });

  const result = {
    adminPath,
    contentTypeId,
    permissionModule,
    publicApi: features.publicApi,
    publicPath: name,
    tableName,
  };
  if (features.publicApi) {
    ctx.notes.push(
      `Public reads at content/${name} serve published records. Review publicApi.fields before deploying.`,
    );
    if (features.create && !options.approval) {
      ctx.notes.push(
        "Member submissions publish immediately unless a content filter requires review.",
      );
    }
    if (features.searchable.length > 0 && !features.pages.includes("details")) {
      ctx.notes.push(
        `Provide a detail page at /${name}/:slug for search results.`,
      );
    }
  }
  if (options.approval) {
    ctx.notes.push(
      `After migration, create a section at /admin/${adminPath}-sections and grant moderators can_approve for the sections they review.`,
    );
  }
  if (options.feed) {
    ctx.notes.push(
      "Feed cards publish author summaries. Review reporting and hiding permissions in AdminCP.",
    );
  }
  if (options.tests) {
    planContentTests(ctx, name, options, features);
    ctx.notes.push("Run the generated tests with Vitest in the plugin.");
  }
  if (features.pages.length > 0) {
    planContentPages(
      ctx,
      name,
      {
        ...options,
        ownership: features.owner,
        pages: features.pages.join(","),
        publicApi: true,
        publication: true,
        search: features.searchable.join(",") || undefined,
        sort: features.orderable.join(",") || undefined,
      },
      result,
    );
  }

  return result;
};
