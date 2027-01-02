import { readFileSync, writeFileSync } from "node:fs";

/** One row looks like the next: `/bikes/3` is `/bikes/*`. */
const kindOf = (path: string): string =>
  path.split("?")[0].replaceAll(/\/\d+(?=\/|$)/gu, "/*");

/** The pages earlier checks of this app had in their picture. */
export const readShownPages = (
  file: string,
): { has: (path: string) => boolean; kinds: readonly string[] } => {
  let kinds: string[] = [];
  try {
    const stored: unknown = JSON.parse(readFileSync(file, "utf8"));
    if (Array.isArray(stored)) kinds = stored.map(String);
  } catch {
    // The first check.
  }

  return { has: path => kinds.includes(kindOf(path)), kinds };
};

export const writeShownPages = (
  file: string,
  before: readonly string[],
  paths: readonly string[],
): void => {
  const kinds = new Set([...before, ...paths.map(kindOf)]);
  writeFileSync(file, JSON.stringify([...kinds].toSorted()));
};
