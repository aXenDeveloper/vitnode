#!/usr/bin/env node
// check-breadcrumb-trails.mjs: lists places worth a look. Zero dependencies.
//   node check-breadcrumb-trails.mjs <file-or-directory> […]     exits 1 when something is found
//   node check-breadcrumb-trails.mjs --self-test
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";

const TYPES = new Set([".css", ".scss", ".pcss", ".html", ".js", ".mjs", ".jsx", ".ts", ".tsx", ".vue", ".svelte", ".astro"]);
const SKIP = new Set([".git", "node_modules", "dist", "build", ".next", "coverage"]);

const all = (re, s) => [...s.matchAll(new RegExp(re.source, [...new Set(re.flags + "g")].join("")))].map(m => m.index);
/** Innermost CSS rules as { selector, body, index }. */
const rules = s => [...s.matchAll(/([^{};]+)\{([^{}]*)\}/g)].map(m => ({ selector: m[1].trim(), body: m[2], index: m.index + m[1].search(/\S/) }));
const where = (s, test) => rules(s).filter(test).map(r => r.index);

const CHECKS = [
  {
    note: "Breadcrumbs scroll sideways, and nobody sees that they can: fold the middle",
    find: s => where(s, r => /(?:breadcrumb|crumbs?\b)/i.test(r.selector) && /overflow(?:-x)?\s*:\s*(?:auto|scroll)/.test(r.body)),
    bad: ".breadcrumb { overflow-x: auto; white-space: nowrap; }",
    good: ".breadcrumb { min-width: 0; }",
  },
  {
    note: "Separators typed as text are read out loud: draw them in CSS or hide them",
    find: s => all(/<\/a>\s*(?:<\/li>\s*<li[^>]*>\s*)?(?:<span>\s*)?(?:\/|›|»|&gt;|&rsaquo;|&raquo;)\s*(?:<\/span>\s*)?(?:<\/li>\s*<li[^>]*>\s*)?<(?:a|span)\b/i, s),
    bad: "<a href=\"/clients\">Clients</a> / <a href=\"/kyoto\">Kyoto House</a>",
    good: "<a href=\"/clients\">Clients</a></li><li><a href=\"/kyoto\">Kyoto House</a>",
  },
  {
    note: "The breadcrumb nav has no name: add aria-label",
    find: s => all(/<nav\b(?=[^>]*breadcrumb)(?![^>]*aria-label)[^>]*>/i, s),
    bad: "<nav class=\"breadcrumb\">",
    good: "<nav class=\"breadcrumb\" aria-label=\"Breadcrumb\">",
  },
];

export function inspect(source) {
  // comments are blanked, not removed, so line numbers stay right
  const s = source.replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|(?<=^|\s)\/\/[^\n]*/g, c => c.replace(/[^\n]/g, " "));
  return CHECKS.flatMap(c => c.find(s).map(i => ({ line: s.slice(0, i).split("\n").length, note: c.note, sample: s.slice(i, i + 90).split("\n")[0].trim() }))).sort((a, b) => a.line - b.line);
}

function* files(path) {
  if (statSync(path).isFile()) { if (TYPES.has(extname(path))) yield path; return; }
  for (const e of readdirSync(path, { withFileTypes: true })) if (!e.isSymbolicLink() && !SKIP.has(e.name)) yield* files(join(path, e.name));
}

const args = process.argv.slice(2);
if (args[0] === "--self-test") {
  let failed = 0;
  CHECKS.forEach((c, i) => {
    const hit = src => inspect(src).some(h => h.note === c.note);
    if (!hit(c.bad)) { failed++; console.error(`check ${i + 1} misses its bad example`); }
    if (hit(c.good)) { failed++; console.error(`check ${i + 1} flags its good example`); }
  });
  console.log(failed ? `${failed} failed` : `${CHECKS.length * 2} examples passed`);
  process.exitCode = failed ? 1 : 0;
} else if (!args.length) {
  console.error("Usage: node check-breadcrumb-trails.mjs <file-or-directory> […]"); process.exitCode = 2;
} else {
  let n = 0;
  for (const f of new Set(args.flatMap(a => [...files(a)]))) for (const h of inspect(readFileSync(f, "utf8"))) { console.log(`${f}:${h.line}  ${h.note}\n    ${h.sample}`); n++; }
  console.log(`${n} to review`); process.exitCode = n ? 1 : 0;
}
