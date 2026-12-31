/**
 * Produce only the plumbing for one developer-authored set of fields, rules
 * and React view. No file system access or evaluation of project code.
 */
export function recordBindings(table: string, url: string) {
  if (!/^[a-z][a-z0-9_]{0,62}$/.test(table)) {
    throw new TypeError("Invalid table name");
  }
  if (!/^\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/.test(url)) {
    throw new TypeError("Expected a local route");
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
