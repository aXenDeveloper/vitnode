import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { parse } from "yaml";
import { z } from "zod";

import type { DocsFile, DocsFolder, DocsOptions } from "./options";

import { resolveDocsOptions } from "./options";

const frontmatter = z.object({
  title: z.string().min(1),
  description: z.string().optional(),
  icon: z.string().optional(),
  locale: z.string().optional(),
});
const metadata = z.object({
  title: z.string().optional(),
  icon: z.string().optional(),
  pages: z.array(z.string()).optional(),
  root: z.union([z.boolean(), z.string()]).optional(),
});

const route = (parts: string[]) =>
  parts.filter(part => !/^\(.+\)$/.test(part)).join("/");

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function scanDocs(appRoot: string, input: DocsOptions = {}) {
  const options = resolveDocsOptions(input);
  const root = resolve(appRoot, options.dir);
  const dir = relative(appRoot, root).replaceAll("\\", "/");
  if (!dir || dir.startsWith("..") || /^[A-Za-z]:/.test(dir)) {
    throw new Error("[Docs] The content directory must be inside the web app.");
  }

  const files: DocsFile[] = [];
  const folders = new Map<string, DocsFolder>();
  const seen = new Map<string, string>();
  const version = createHash("sha256").update(options.baseUrl);
  const visit = (parts: string[]) => {
    const path = route(parts);
    if (!folders.has(path)) folders.set(path, { path });
    const children = readdirSync(join(root, ...parts), { withFileTypes: true });
    for (const entry of children.sort((a, b) => compare(a.name, b.name))) {
      if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
      const child = [...parts, entry.name];
      if (entry.isDirectory()) {
        visit(child);
        continue;
      }
      if (!entry.isFile() || !/^(?:meta\.json|.+\.mdx?)$/.test(entry.name))
        continue;

      const file = child.join("/");
      const raw = readFileSync(join(root, file), "utf8").replace(/\r\n/g, "\n");
      version.update(file).update("\0").update(raw).update("\0");
      if (entry.name === "meta.json") {
        folders.set(path, { path, ...metadata.parse(JSON.parse(raw)) });
        continue;
      }
      const header = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(raw);
      if (!header) throw new Error(`[Docs] Missing frontmatter in ${file}.`);
      const data = frontmatter.parse(parse(header[1]));
      const stem = entry.name.replace(/\.mdx?$/, "");
      const slug =
        data.locale && stem.endsWith("." + data.locale)
          ? stem.slice(0, -data.locale.length - 1)
          : stem;
      const url = slug === "index" ? path : route([...parts, slug]);
      if (
        /^(?:llms(?:-full)?\.txt|search|search-data\.json|page-tree\.json)$/i.test(
          url,
        ) ||
        /[?#%\\]|\.md$/i.test(url)
      ) {
        throw new Error(`[Docs] Reserved or invalid URL for ${file}.`);
      }
      const key = `${data.locale ?? ""}:${url.normalize("NFC").toLowerCase()}`;
      if (seen.has(key)) {
        throw new Error(
          `[Docs] Duplicate URL /${url}: ${seen.get(key)} and ${file}.`,
        );
      }
      seen.set(key, file);
      files.push({ ...data, path: url, file });
    }
  };

  if (options.source !== "admin") {
    if (existsSync(root)) visit([]);
    else if (options.source === "files" || input.dir !== undefined) {
      throw new Error(`[Docs] Content directory not found: ${dir}.`);
    }
  }

  const tree = [...folders.values()];
  const manifest = {
    paths: [...new Set(files.map(page => page.path))],
    folders: tree.map(folder => folder.path),
    closedFolders: tree
      .filter(
        ({ pages }) =>
          pages && !pages.includes("...") && !pages.includes("z...a"),
      )
      .map(folder => folder.path),
    version: version.digest("hex"),
  };

  return { manifest, files, folders: tree, dir, root };
}
