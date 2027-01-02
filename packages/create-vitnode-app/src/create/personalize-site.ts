import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { CreateCliReturn } from "../questions.js";
import type { OfficialPluginId } from "./official-plugins.js";

import { OFFICIAL_PLUGINS } from "./official-plugins.js";

/** `golden-crumb` → `Golden Crumb`, for a site nobody named. */
export const titleOf = (appName: string): string =>
  appName
    .split(/[\s._-]+/)
    .filter(word => word !== "")
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ") || "My site";

export const defaultDescription = (title: string): string =>
  `Welcome to ${title}.`;

const initialOf = (title: string): string =>
  /[\p{L}\p{N}]/u.exec(title)?.[0].toUpperCase() ?? "•";

const escapeXml = (text: string): string =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");

/** Every template file the site's name or description appears in. */
const SITE_FILES = [
  "src/components/logo.tsx",
  "src/vitnode.api.config.ts",
  "src/vitnode.config.ts",
];

const HOME_ICONS = 'import { CompassIcon } from "@phosphor-icons/react/ssr";';
const HOME_LINKS =
  '[{ href: "/discover", icon: CompassIcon, label: "See what’s new" }]';
/** Only the forum and the blog fill the Discover page with more every day. */
const DISCOVER_LINK = `
        links={${HOME_LINKS}}`;
const DISCOVER_ITEM =
  /header: \[\n\s*\{ href: "\/discover", icon: CompassIcon, title: "app\.menu\.discover" \},\n\s*\]/;
const HOME_SECTIONS = "      <HomeSections sections={home.sections} />";

/** Adds an `import` line where the linter asks for it: sorted, above the app's own. */
const addImport = (source: string, module: string, line: string): string => {
  const imports = [...source.matchAll(/^import .* from "((?!@\/)[^"]+)";$/gm)];
  const next = imports.find(([, name = ""]) => name > module);
  const last = imports.at(-1);
  const at = next?.index ?? (last ? last.index + last[0].length + 1 : 0);

  return `${source.slice(0, at)}${line}\n${source.slice(at)}`;
};

/**
 * Puts the chosen plugins' blocks on the home page, and links to their pages in
 * its hero. Without plugins it has no links of its own.
 *
 * @throws when the template's hero or icon import changed.
 */
export const addHomeBlocks = (
  source: string,
  plugins: readonly OfficialPluginId[],
): string => {
  if (
    ![HOME_ICONS, HOME_LINKS, HOME_SECTIONS].every(part =>
      source.includes(part),
    )
  ) {
    throw new Error("Could not fill in the home page: its template changed.");
  }
  if (plugins.length === 0) {
    return source
      .replace(`${HOME_ICONS}\n`, "")
      .replace(DISCOVER_LINK, "")
      .replace(/<Hero\n\s*\{\.\.\.home\}\n\s*\/>/, "<Hero {...home} />");
  }

  const homes = plugins.map(id => OFFICIAL_PLUGINS[id].home);
  const links = homes
    .map(
      ({ action: { href, icon, text } }) =>
        `          { href: "${href}", icon: ${icon}, label: "${text}" },\n`,
    )
    .join("");
  const filled = source
    .replace(
      HOME_ICONS,
      `import { ${homes
        .map(({ action }) => action.icon)
        .sort()
        .join(", ")} } from "@phosphor-icons/react/ssr";`,
    )
    .replace(HOME_LINKS, `[\n${links}        ]`)
    .replace(
      HOME_SECTIONS,
      [HOME_SECTIONS, ...homes.map(({ jsx }) => jsx)].join("\n"),
    );

  return plugins.reduce((current, id) => {
    const { home, packageName } = OFFICIAL_PLUGINS[id];
    const module = `${packageName}/blocks`;

    return addImport(
      current,
      module,
      `import { ${home.blocks.join(", ")} } from "${module}";`,
    );
  }, filled);
};

const BRAND = /--brand: ([^;]+);/;
const HEADING_FONT = "--heading-font: inherit;";
const SERIF = 'ui-serif, Georgia, "Times New Roman", serif';

/** Puts the site's name, description, color and plugins into the templates. */
export const personalizeSite = async ({
  appDirs,
  color,
  description,
  font,
  plugins,
  theme,
  timeZone,
  title,
}: Pick<
  CreateCliReturn,
  "color" | "font" | "plugins" | "theme" | "timeZone"
> & {
  appDirs: readonly string[];
  description: string;
  title: string;
}) => {
  const edit = async (path: string, change: (source: string) => string) => {
    if (!existsSync(path)) return;
    await writeFile(path, change(await readFile(path, "utf-8")));
  };

  for (const dir of new Set(appDirs)) {
    for (const file of SITE_FILES) {
      await edit(join(dir, file), source =>
        source
          .replaceAll('"{{TITLE}}"', () => JSON.stringify(title))
          .replaceAll('"{{DESCRIPTION}}"', () => JSON.stringify(description)),
      );
    }
    await edit(join(dir, "src/routes/_main/index.tsx"), source =>
      addHomeBlocks(source, plugins),
    );
    let brand = color ?? "";
    await edit(join(dir, "src/styles.css"), source => {
      brand ||= BRAND.exec(source)?.[1] ?? "";

      return source
        .replace(BRAND, () => `--brand: ${brand};`)
        .replace(HEADING_FONT, line =>
          font === "serif" ? `--heading-font: ${SERIF};` : line,
        );
    });
    if (plugins.length === 0) {
      await edit(join(dir, "src/vitnode.config.ts"), source =>
        source
          .replace(`${HOME_ICONS}\n`, "")
          .replace(DISCOVER_ITEM, "header: []"),
      );
    }
    if (theme !== undefined) {
      await edit(join(dir, "src/vitnode.config.ts"), source =>
        source.replace('defaultTheme: "system"', `defaultTheme: "${theme}"`),
      );
    }
    if (timeZone !== undefined) {
      for (const file of [
        "src/vitnode.config.ts",
        "src/vitnode.api.config.ts",
      ]) {
        await edit(join(dir, file), source =>
          source.replace('timeZone: "UTC"', `timeZone: "${timeZone}"`),
        );
      }
    }
    await edit(join(dir, "public/icon.svg"), source =>
      source
        .replaceAll("{{BRAND}}", () => escapeXml(brand))
        .replace("{{INITIAL}}", () => escapeXml(initialOf(title))),
    );
  }
};
