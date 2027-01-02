import fs from "node:fs";
import { stripTypeScriptTypes } from "node:module";

// Install the exact modules under review without importing app code on the runner.
for (const [pkg, path] of [
  ["api", "lib/relational-helpers"],
  ["api", "lib/related-fields"],
  ["api", "lib/table-commands"],
  ["api", "lib/table-relations"],
  ["api", "lib/table-definition"],
  ["api", "lib/relational-schema"],
  ["api", "lib/relational-query"],
  ["api", "lib/record-contract"],
  ["api", "lib/query-actions"],
  ["api", "lib/query-model"],
  ["api", "lib/record-bindings"],
  ["api", "lib/record-store"],
  ["core", "hooks/use-relation-page"],
  ["core", "hooks/use-records"],
  ["core", "hooks/use-table-page"],
]) {
  const root = `node_modules/@vitnode/${pkg}/`;
  const name = path.split("/").pop();
  const source = fs.readFileSync(`/tmp/${name}.ts`, "utf8");
  const code = stripTypeScriptTypes(source).replace(
    /from "(\.\/[a-z-]+)"/g,
    'from "$1.js"',
  );
  fs.writeFileSync(root + path + ".js", code);
  const manifest = JSON.parse(fs.readFileSync(root + "package.json", "utf8"));
  manifest.exports["./" + path] = "./" + path + ".js";
  fs.writeFileSync(root + "package.json", JSON.stringify(manifest));
}
