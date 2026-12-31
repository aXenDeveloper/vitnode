import satisfies from "semver/functions/satisfies.js";
import maxSatisfying from "semver/ranges/max-satisfying.js";
import validRange from "semver/ranges/valid.js";

/**
 * - `range`: a SemVer range, including an empty one or `*`.
 * - `tag`: a dist-tag such as `canary`, which can point elsewhere tomorrow.
 * - `unsupported`: `workspace:`, `catalog:`, a file, a Git address, an alias.
 */
export type SelectorKind = "range" | "tag" | "unsupported";

export const selectorKindOf = (range: string): SelectorKind => {
  if (/^[a-z+]+:|[/\\]/i.test(range)) return "unsupported";
  if (validRange(range) !== null) return "range";

  return /^[a-z][a-z0-9._-]*$/i.test(range) ? "tag" : "unsupported";
};

const ANCHORED = /^([~^]?)v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

/** `^`, `~` or nothing in front of one full version, `null` for any other range. */
export const operatorOf = (range: string): null | string =>
  ANCHORED.exec(range.trim())?.[1] ?? null;

/**
 * The range that installs exactly `target` and keeps the style of `range`.
 *
 * `^` and `~` stay when the newest published version they allow is the target.
 * An empty range, a tag or `*` promises no version at all, so it takes the
 * `style` the project uses elsewhere. The last resort is the exact version.
 */
export const rangeFor = (
  range: string,
  target: string,
  published: readonly string[],
  style = "",
): string => {
  const operator = operatorOf(range) ?? style;
  if (operator === "") return target;
  const next = `${operator}${target}`;

  return maxSatisfying([...published, target], next) === target ? next : target;
};

/**
 * Whether a package declaring `range` accepts `version`. Prereleases count: a
 * canary build of core is what canary plugins ask for.
 */
export const accepts = (range: string, version: string): boolean =>
  satisfies(version, range, { includePrerelease: true });
