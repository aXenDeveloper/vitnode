// Run with Bun after the production build. Walk static imports only. A
// dynamic editor import is expected, an eager one makes every reader pay.
import { readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { gzipSync } from "node:zlib";

const assets = resolve(process.argv[2] ?? "apps/web/.output/public/assets");
const files = readdirSync(assets);
const parser = new Bun.Transpiler({ loader: "js" });
const seen = new Set();
let gzip = 0;

// Add the topic after measuring the shared entry, counting common chunks once.
function includeEntry(name) {
  const matches = files.filter(
    path => path.startsWith(name + "-") && path.endsWith(".js"),
  );
  if (matches.length !== 1)
    throw new Error(
      `Expected one ${name} entry in ${assets}, found ${matches.length}`,
    );
  const pending = [join(assets, matches[0])];
  for (const file of pending) {
    if (seen.has(file)) continue;
    seen.add(file);
    const bytes = readFileSync(file);
    gzip += gzipSync(bytes, { level: 6 }).byteLength;
    for (const entry of parser.scanImports(bytes)) {
      if (entry.kind === "import-statement" && entry.path.startsWith("."))
        pending.push(resolve(dirname(file), entry.path));
    }
  }
}

includeEntry("index");
console.log(
  `Shared entry graph: ${seen.size} static modules, ${gzip} bytes gzip`,
);
if (seen.size > 195 || gzip > 465000)
  throw new Error(
    "Shared entry budget exceeded. Check imports used by every page.",
  );

includeEntry("topic-page");
const editors = [...seen]
  .map(file => basename(file))
  .filter(file => /^(?:tiptap|prosemirror)-/.test(file));
console.log(
  `Topic entry graph: ${seen.size} static modules, ${gzip} bytes gzip, editor chunks: ${editors.join(", ") || "none"}`,
);
if (seen.size > 330 || gzip > 720000 || editors.length)
  throw new Error(
    "Topic browsing budget exceeded. Check eager imports and chunk grouping.",
  );
