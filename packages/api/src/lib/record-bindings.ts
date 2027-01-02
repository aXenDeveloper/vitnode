import type { SchemaOptions } from "./relational-schema";
import type { TableDefinition } from "./table-definition";

import { relationalSchema } from "./relational-schema";
import { tableSchema } from "./table-definition";

/**
 * Produce only the plumbing for one developer-authored set of fields, rules
 * and React view. No file system access or evaluation of project code.
 */
export function recordBindings(
  table: string,
  url: string,
): ReturnType<typeof documentFiles>;
export function recordBindings(
  schema: SchemaOptions,
  url: string,
): ReturnType<typeof relationalFiles>;
export function recordBindings(table: string | SchemaOptions, url: string) {
  if (!/^\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/.test(url)) {
    throw new TypeError("Expected a local route");
  }

  return typeof table === "string"
    ? documentFiles(table, url)
    : relationalFiles(table, url);
}

function relationalFiles(schema: SchemaOptions, url: string) {
  const { source, sql } = relationalSchema(schema);

  return {
    "schema.sql": sql,
    "schema.ts": source,
    "api.js": `import { relations } from "./host.js"
import rules from "./rules.js"

export default relations(rules)
`,
    "page.jsx": `"use client"

import { useRelationPage } from "@vitnode/core/hooks/use-relation-page"
import View from "./view.jsx"

export default function Page() {
  const page = useRelationPage("${url}")
  return <View {...page} />
}
`,
  };
}

function documentFiles(table: string, url: string) {
  if (!/^[a-z][a-z0-9_]{0,62}$/.test(table)) {
    throw new TypeError("Invalid table name");
  }

  return {
    "schema.sql": `create table "${table}" (
  id serial primary key,
  value jsonb not null,
  token text unique,
  version int not null default 0
);
`,
    "contract.js": `import { recordContract } from "@vitnode/api/lib/record-contract"
import fields from "./fields.js"

export default recordContract(...fields)
`,
    "api.js": `import { records } from "./host.js"
import contract from "./contract.js"
import rules from "./rules.js"

export default records(contract, { ...rules, table: "${table}" })
`,
    "page.jsx": `"use client"

import { recordView } from "@vitnode/core/hooks/use-records"
import contract from "./contract.js"
import View from "./view.jsx"

export default recordView("${url}", contract, View)
`,
  };
}

/** A developer-supplied SQL policy and server commands drive individual controls. */
export function tableBindings(
  schema: SchemaOptions | TableDefinition,
  url: string,
) {
  const defined = "commands" in schema;

  return {
    ...recordBindings(defined ? tableSchema(schema) : schema, url),
    "api.js": defined
      ? `import { definedRelations } from "@vitnode/api/lib/table-definition"
import { relations } from "./host.js"
import rules from "./rules.js"
import definition from "./schema.json" with { type: "json" }

export default relations(definedRelations(definition,rules))
`
      : `import { tableRelations } from "@vitnode/api/lib/table-relations"
import { relations } from "./host.js"
import rules from "./rules.js"

export default relations(tableRelations(rules))
`,
    "page.jsx": `"use client"

import { tableView } from "@vitnode/core/hooks/use-table-page"
import View from "./view.jsx"

export default tableView("${url}",View)
`,
  };
}
