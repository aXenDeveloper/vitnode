import { parseDocument } from "yaml";

import type { ContentResourceOptions } from "./content-resource";
import type { GenerateContext } from "./generators";

import { UserError } from "../errors";
import { parseContentFields, planContentResource } from "./content-resource";
import { assertSegment, camelCase } from "./names";
import { parseWorkflow, planWorkflow } from "./workflow";

const switches = [
  "approval",
  "comments",
  "ownership",
  "publicApi",
  "publication",
  "publicWrite",
  "reactions",
  "tests",
] as const;
const fieldName = /^[a-z][a-zA-Z0-9]*$/;
const blocked = new Set(["constructor", "prototype", "toString", "valueOf"]);

function mapping(value: unknown, path: string, keys?: readonly string[]) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.getPrototypeOf(value) !== Object.prototype
  ) {
    throw new UserError(`${path} must be a mapping.`);
  }

  for (const key of Object.keys(value)) {
    if (
      key === "__proto__" ||
      blocked.has(key) ||
      (keys && !keys.includes(key))
    ) {
      throw new UserError(`Unknown or reserved key: ${path}.${key}.`);
    }
  }

  return value as Record<string, unknown>;
}

function list(value: unknown, path: string, allowed: readonly string[]) {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || !value.length) {
    throw new UserError(`${path} must be a non-empty list.`);
  }

  const items = new Set<string>();
  for (const item of value) {
    if (
      typeof item !== "string" ||
      !allowed.includes(item) ||
      items.has(item)
    ) {
      throw new UserError(
        `${path} needs distinct values from: ${allowed.join(", ")}.`,
      );
    }
    items.add(item);
  }

  return [...items].join(",");
}

function parseEntity(name: string, input: unknown) {
  const path = `entities.${name}`;
  assertSegment(name, "entity name");
  const entity = mapping(input, path, [
    "fields",
    "features",
    "pages",
    "singular",
  ]);
  const features = mapping(
    entity.features === undefined ? {} : entity.features,
    `${path}.features`,
    [...switches, "search", "sort"],
  );
  const flags: Partial<Record<(typeof switches)[number], boolean>> = {};
  for (const key of switches) {
    const value = features[key];
    if (value === undefined) continue;
    if (typeof value !== "boolean") {
      throw new UserError(`${path}.features.${key} must be true or false.`);
    }
    flags[key] = value;
  }

  const columns = mapping(entity.fields, `${path}.fields`);
  const declarations = Object.entries(columns).map(([key, type]) => {
    const field = key.endsWith("?") ? key.slice(0, -1) : key;
    if (
      !fieldName.test(field) ||
      blocked.has(field) ||
      typeof type !== "string" ||
      !/^[a-zA-Z]+(?:\[\])?$/.test(type)
    ) {
      throw new UserError(`Invalid field declaration: ${path}.fields.${key}.`);
    }
    // A file list can be filled by staff, never by a member write.
    return `${type === "file[]" ? field + "?" : key}:${type}`;
  });
  const fields = parseContentFields(declarations.join(","));
  const names = fields.map(field => field.name);
  const title = fields.find(f => f.type === "text" && !f.optional);
  const search =
    features.search === true
      ? title?.name
      : features.search === false
        ? undefined
        : list(features.search, `${path}.features.search`, names);
  const sort = list(features.sort, `${path}.features.sort`, names);
  const pages = list(entity.pages, `${path}.pages`, [
    "list",
    "details",
    "create",
    "edit",
    "mine",
    "crud",
    "feed",
  ]);
  if (pages?.includes(",") && /crud|feed/.test(pages)) {
    throw new UserError("Use crud or feed alone under pages.");
  }
  if (
    pages === "feed" &&
    (flags.comments === false || flags.reactions === false)
  ) {
    throw new UserError("A feed requires comments and reactions.");
  }
  const writes = pages?.split(",").some(p => !["list", "details"].includes(p));
  if (
    (flags.publicWrite === false && (writes || flags.approval)) ||
    (flags.ownership === false &&
      (writes || flags.approval || flags.publicWrite))
  ) {
    throw new UserError(
      `${path} disables a required member write or ownership.`,
    );
  }
  const needsPublic = [
    pages,
    search,
    sort,
    flags.approval,
    flags.publicWrite,
    flags.reactions,
    flags.comments,
  ].some(Boolean);
  if (
    (flags.publicApi === false && needsPublic) ||
    (flags.publication === false && (needsPublic || flags.publicApi))
  ) {
    throw new UserError(
      `${path} disables a required public API or publication.`,
    );
  }

  const singular = entity.singular;
  if (
    singular !== undefined &&
    (typeof singular !== "string" ||
      !singular.trim() ||
      /[{}\r\n]/.test(singular))
  ) {
    throw new UserError(`${path}.singular must be a plain label.`);
  }

  const options = {
    ...flags,
    fields,
    idStrategy: "serial" as const,
    pages,
    search,
    singular,
    sort,
  };

  return { name, options };
}

/** Parse data only. The document cannot choose a path, run code or apply migrations. */
export function parseAppSpec(source: string) {
  const doc = parseDocument(source, {
    prettyErrors: false,
    stringKeys: true,
    uniqueKeys: true,
  });
  const problem = doc.errors[0] ?? doc.warnings[0];
  if (problem) throw new UserError(`Invalid app spec: ${problem.message}`);

  let value: unknown;
  try {
    value = doc.toJS({ maxAliasCount: 0 });
  } catch (cause) {
    throw new UserError("Invalid app spec. YAML aliases are not supported.", {
      cause,
    });
  }

  const root = mapping(value, "app", [
    "name",
    "entities",
    "workflows",
    "presets",
    "version",
  ]);
  if (root.version !== undefined && root.version !== 1) {
    throw new UserError("Only app spec version 1 is supported.");
  }
  if (typeof root.name !== "string") {
    throw new UserError(
      "Set name to the target plugin name without its scope.",
    );
  }
  const name = assertSegment(root.name, "plugin name");
  const entries =
    root.entities === undefined
      ? []
      : Object.entries(mapping(root.entities, "entities"));
  const operations =
    root.workflows === undefined
      ? []
      : Object.entries(mapping(root.workflows, "workflows"));
  const presets = list(root.presets, "presets", [
    "bookings",
    "classifieds",
    "courses",
    "support",
    "feed",
  ]);
  // Expand before checking for collisions. Explicit declarations never override
  // a preset's permissions, nor does a preset replace an existing declaration.
  for (const kind of presets?.split(",") ?? []) {
    switch (kind) {
      case "classifieds":
        entries.push([
          "listings",
          {
            fields: { title: "text", price: "number", body: "richText" },
            features: { ownership: true, approval: true, search: true },
            pages: ["crud"],
          },
        ]);
        break;
      case "feed":
        entries.push([
          "posts",
          { fields: { title: "text", body: "richText" }, pages: ["feed"] },
        ]);
        break;
      case "bookings":
        operations.push(["visits", kind]);
        break;
      case "courses":
        operations.push(["library", kind]);
        break;
      case "support":
        operations.push(["desk", kind]);
        break;
    }
  }

  if (!entries.length && !operations.length)
    throw new UserError("Declare at least one entity or workflow.");

  const seen = new Set<string>();
  const entities = entries.map(([key, entity]) => {
    const identifier = camelCase(key);
    if (seen.has(identifier)) {
      throw new UserError(`Duplicate generated identifier for ${key}.`);
    }
    seen.add(identifier);

    return parseEntity(key, entity);
  });

  const workflows = operations.map(([key, value]) => {
    const identifier = camelCase(key);
    if (seen.has(identifier))
      throw new UserError(`Duplicate generated identifier for ${key}.`);
    seen.add(identifier);
    return parseWorkflow(name, key, value);
  });
  return { entities, name, workflows };
}

export function planAppSpec(
  ctx: GenerateContext,
  spec: ReturnType<typeof parseAppSpec>,
) {
  if (ctx.project.id.split("/").at(-1) !== spec.name) {
    throw new UserError(
      `Spec "${spec.name}" does not match plugin "${ctx.project.id}". Check --project.`,
    );
  }

  const resources = spec.entities.map(({ name, options }) => {
    const settings: ContentResourceOptions = options;
    const result = planContentResource(ctx, name, settings);
    // Never silently reduce a public app to AdminCP when the CLI only
    // implements the original administrative content planner.
    if (
      !("publicApi" in result) &&
      (options.pages ||
        options.search ||
        options.sort ||
        switches.some(k => options[k]))
    ) {
      throw new UserError(
        "This app spec needs a content generator with public resource support. Nothing was written.",
      );
    }

    return result;
  });

  for (const workflow of spec.workflows) planWorkflow(ctx, workflow);
  return resources;
}
