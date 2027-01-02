import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import type { SetupHome } from "../../../src/setup/file";

import { isSingleEmoji } from "../../../src/lib/emoji-icon";

/** The file a site's home page and logo read, from the web app's folder. */
const HOME_FILE = "src/home.ts";
const ICON_FILE = "public/icon.svg";
const DEFAULT_BRAND = "oklch(0.54 0.17 262)";

/** The paths of a Phosphor icon, as `@vitnode/core` ships them. */
export type LoadIcon = (
  name: string,
) => Promise<undefined | { node: readonly string[] }>;

/**
 * The folder of the site that shows the home page: the project itself, or the
 * web app beside an API on its own. `null` when neither has a `src/home.ts`.
 */
export const findHomeRoot = (root: string): null | string =>
  [root, join(root, "..", "web")].find(dir =>
    existsSync(join(dir, HOME_FILE)),
  ) ?? null;

/** JSON as it is written in TypeScript: names without quotes. */
const toSource = (value: unknown): string =>
  JSON.stringify(value, null, 2)
    .replaceAll(/^(\s*)"([A-Za-z_$][\w$]*)":/gm, "$1$2:")
    // A trailing comma after every last line, as formatters want it.
    .replaceAll(/([^,{[\n])(?=\n\s*[}\]])/g, "$1,");

const MARK = /\(written by setup: ([0-9a-f]{12})\)/;

/** What the file says, whatever a formatter made of its quotes and spaces. */
const contentHash = (source: string): string =>
  createHash("sha256")
    .update(
      source.slice(source.indexOf("export ")).replaceAll(/[\s,;'"`]/g, ""),
    )
    .digest("hex")
    .slice(0, 12);

const homeSource = (home: SetupHome): string => {
  const content = `export const home: HomeContent = ${toSource(home)};\n`;

  return [
    'import type { HomeContent } from "@vitnode/core/tanstack/home";',
    "",
    "/**",
    " * What the home page and the logo show. `vitnode setup` writes it from `home:`",
    " * in site.yaml, until it is changed here.",
    ` * (written by setup: ${contentHash(content)})`,
    " */",
    content,
  ].join("\n");
};

/** Whether nobody has changed the file since it was created or written here. */
const isUntouchedHome = (source: string): boolean =>
  /HomeContent = \{\s*\};?\s*$/.test(source) ||
  MARK.exec(source)?.[1] === contentHash(source);

/** The browser icon of a new app and the ones drawn here carry it. */
const ICON_MARK = "data-vitnode";

const escapeXml = (text: string): string =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");

/** The site's icon on its brand color, as the browser tab shows it. */
const iconSource = async (
  icon: string,
  { brand, loadIcon }: { brand: string; loadIcon: LoadIcon },
): Promise<null | string> => {
  const open = `<svg xmlns="http://www.w3.org/2000/svg" ${ICON_MARK}="" viewBox="0 0 256 256"><style>rect{fill:${escapeXml(brand)}}g{fill:#fff;fill:oklch(from ${escapeXml(brand)} clamp(.2,(.58 - l)*1000,.985) 0 h)}</style><rect width="256" height="256" rx="56"/>`;
  if (isSingleEmoji(icon)) {
    return `${open}<text x="128" y="134" font-size="160" text-anchor="middle" dominant-baseline="central">${icon}</text></svg>\n`;
  }
  const { node } = (await loadIcon(icon)) ?? {};
  if (!node) return null;
  const paths = node
    .map((d, index) =>
      index < node.length - 1
        ? `<path opacity=".2" d="${d}"/>`
        : `<path d="${d}"/>`,
    )
    .join("");

  return `${open}<g transform="translate(36 36) scale(.72)">${paths}</g></svg>\n`;
};

const brandOf = (root: string): string => {
  const file = join(root, "src/styles.css");
  const styles = existsSync(file) ? readFileSync(file, "utf8") : "";

  return /--brand:\s*([^;]+);/.exec(styles)?.[1]?.trim() ?? DEFAULT_BRAND;
};

/** The content of a file, or `null` when there is none. */
const contentOf = (file: string): null | string =>
  existsSync(file) ? readFileSync(file, "utf8") : null;

/**
 * Writes `home:` of the setup file to the app's sources: `src/home.ts`, and the
 * browser icon when the site has an icon. A file somebody changed by hand stays
 * as it is, and comes back in `kept`.
 */
export const writeHome = async ({
  home,
  loadIcon,
  root,
}: {
  home: SetupHome;
  loadIcon: LoadIcon;
  /** From {@link findHomeRoot}. */
  root: string;
}): Promise<{ kept: string[]; written: string[] }> => {
  const source = homeSource(home);
  const current = contentOf(join(root, HOME_FILE));
  const isSame =
    current !== null && contentHash(current) === contentHash(source);
  if (current !== null && !isSame && !isUntouchedHome(current)) {
    return { kept: [HOME_FILE], written: [] };
  }
  const written: string[] = [];
  const write = (name: string, content: string) => {
    const file = join(root, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
    written.push(name);
  };
  if (!isSame) write(HOME_FILE, source);

  const icon =
    home.icon === undefined
      ? null
      : await iconSource(home.icon, { brand: brandOf(root), loadIcon });
  const currentIcon = contentOf(join(root, ICON_FILE));
  if (
    icon !== null &&
    icon !== currentIcon &&
    (currentIcon === null || currentIcon.includes(ICON_MARK))
  ) {
    write(ICON_FILE, icon);
  }

  return { kept: [], written };
};
