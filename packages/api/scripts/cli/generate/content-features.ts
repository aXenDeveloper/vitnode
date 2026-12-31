import type { ContentResourceOptions } from "./content-resource";

import { UserError } from "../errors";

export interface ContentFeatures {
  approval?: boolean;
  comments?: boolean;
  ownership?: boolean;
  pages?: string;
  publicApi?: boolean;
  publication?: boolean;
  publicWrite?: boolean;
  reactions?: boolean;
  search?: string;
  sort?: string;
  tests?: boolean;
}

/** Expand shorthand before resolving permissions, routes and generated tests. */
export const withPagePreset = (
  options: ContentResourceOptions,
): ContentResourceOptions => {
  const preset = options.pages?.trim();
  if (preset !== "crud" && preset !== "feed") return options;
  const feed = preset === "feed";
  if (feed && (options.comments === false || options.reactions === false)) {
    throw new UserError("The feed preset needs comments and reactions.");
  }
  if (
    options.ownership === false ||
    options.publicWrite === false ||
    options.publicApi === false ||
    options.publication === false
  ) {
    throw new UserError(
      `The ${preset} preset needs publication, public reads and owner writes.`,
    );
  }

  return {
    ...options,
    ...(feed && {
      comments: true,
      feed: true,
      ownership: true,
      reactions: true,
    }),
    pages: "list,details,create,edit,mine",
    tests: options.tests ?? true,
  };
};

const selection = (
  flag: string,
  input: string | undefined,
  allowed: string[],
): string[] => {
  if (input === undefined) return [];

  const names = input.split(",").map(value => value.trim());
  const seen = new Set<string>();
  for (const name of names) {
    if (!allowed.includes(name)) {
      throw new UserError(`--${flag} cannot include "${name}".`, {
        hint: `Choose from ${allowed.join(", ")}.`,
      });
    }
    if (seen.has(name)) {
      throw new UserError(`--${flag} lists "${name}" twice.`);
    }
    seen.add(name);
  }

  return names;
};

/** Resolve dependencies once, before the CLI or a project plan stages files. */
export const resolveContentFeatures = (
  name: string,
  options: ContentResourceOptions,
) => {
  const { fields } = options;
  const pages = selection("pages", options.pages, [
    "list",
    "details",
    "create",
    "edit",
    "mine",
  ]);
  const both = (options.publicWrite ?? false) || (options.approval ?? false);
  const create = both || pages.includes("create");
  const update = both || pages.includes("edit");
  if (pages.includes("mine") && !create) {
    throw new UserError(
      "The mine page needs member creation. Include create or enable --public-write.",
    );
  }
  const write = create || update;
  const owner = write || (options.ownership ?? false);
  const publicApi =
    write ||
    pages.length > 0 ||
    (options.publicApi ?? false) ||
    (options.comments ?? false) ||
    (options.reactions ?? false);
  const publication = publicApi || Boolean(options.publication);
  if (
    !publicApi &&
    (options.search !== undefined || options.sort !== undefined)
  ) {
    throw new UserError(
      "Public search and sorting need --public-api or public pages.",
    );
  }
  const maxLength = options.comments || options.approval ? 55 : 64;
  if (publicApi && (name === "admin" || name.length > maxLength)) {
    throw new UserError(
      `Use a public path other than "admin" with at most ${maxLength} characters.`,
    );
  }

  const reserved = [
    ...(owner ? ["author"] : []),
    ...(options.approval ? ["section"] : []),
    ...(publication ? ["publishedAt", "status"] : []),
    ...(write ? ["version", "hiddenAt", "hiddenBy"] : []),
    ...(publicApi ? ["people"] : []),
  ];
  for (const field of fields) {
    if (reserved.includes(field.name)) {
      throw new UserError(
        `"${field.name}" is reserved by the selected content features.`,
      );
    }
    if (field.type === "slug" && (field.name !== "slug" || field.optional)) {
      throw new UserError("Use slug:slug for the server-generated slug.");
    }
    if (publicApi && field.name === "slug" && field.type !== "slug") {
      throw new UserError(
        "The public API needs slug:slug. Omit it to generate it automatically.",
      );
    }
    if (create && field.type === "file[]" && !field.optional) {
      throw new UserError(
        `Members cannot fill a required file gallery. Use ${field.name}?:file[] for an optional staff-managed gallery.`,
      );
    }
  }

  const values = fields.filter(
    field => field.type !== "file[]" && field.type !== "slug",
  );
  const writable = values.map(field => field.name);
  const readable = [
    "id",
    "slug",
    ...writable,
    ...(options.approval ? ["section"] : []),
    "publishedAt",
    "createdAt",
    "updatedAt",
  ];
  const heavy = new Set(
    values.filter(field => field.type === "richText").map(field => field.name),
  );
  const preview = options.feed
    ? values.find(field => field.type === "richText")?.name
    : undefined;
  const searchable = selection("search", options.search, [
    ...values
      .filter(field => ["text", "textarea", "richText"].includes(field.type))
      .map(field => field.name),
    "slug",
  ]);
  const orderable = selection(
    "sort",
    options.sort,
    readable.filter(field => !heavy.has(field) && field !== "section"),
  );

  return {
    create,
    createFields: options.approval ? [...writable, "section"] : writable,
    listFields: readable.filter(
      field => !heavy.has(field) || field === preview,
    ),
    orderable,
    owner,
    pages,
    publicApi,
    publication,
    readable,
    searchable,
    update,
    writable,
    write,
  };
};

export type ResolvedFeatures = ReturnType<typeof resolveContentFeatures>;

export const contentSettings = (
  name: string,
  title: string,
  options: ContentResourceOptions,
  features: ResolvedFeatures,
): string => {
  if (!features.publicApi)
    return features.publication ? "  publication: true,\n" : "";

  const lines = [
    "  publication: true,",
    "  publicApi: {",
    `    path: ${JSON.stringify(name)},`,
    `    fields: ${JSON.stringify(features.readable)},`,
    `    listFields: ${JSON.stringify(features.listFields)},`,
    `    searchableFields: ${JSON.stringify(features.searchable)},`,
    `    orderableFields: ${JSON.stringify(features.orderable)},`,
  ];
  if (options.ownership) lines.push('    people: ["author"],');
  lines.push("  },");
  if (options.feed) lines.push("  reports: true,");
  if (options.reactions) lines.push("  reactions: true,");
  if (features.write) {
    lines.push(
      "  editorial: true,",
      "  visibility: true,",
      "  publicWrite: {",
      '    ownership: { field: "author" },',
    );
    if (features.create) {
      const status = options.approval ? "draft" : "published";
      lines.push(
        `    create: { fields: ${JSON.stringify(features.createFields)}, status: "${status}" },`,
      );
    }
    if (features.update) {
      lines.push(
        `    update: { fields: ${JSON.stringify(features.writable)}, own: true },`,
      );
    }
    lines.push("  },");
  }
  if (features.searchable.length > 0) {
    lines.push(
      "  search: {",
      `    titleField: ${JSON.stringify(title)},`,
      `    contentFields: ${JSON.stringify(features.searchable)},`,
      `    pathTemplate: "/${name}/{slug}",`,
    );
    if (options.ownership) lines.push('    authorField: "author",');
    lines.push("  },");
  }

  return `${lines.join("\n")}\n`;
};
