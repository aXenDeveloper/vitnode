import { readFileSync, writeFileSync } from "node:fs";

const MAX_AGE_MS = 10 * 60_000;

interface StoredLinks {
  checkedAt: number;
  key: string;
  paths: string[];
}

/**
 * Links that led somewhere a moment ago, so that checking a page again does
 * not follow the whole menu again. `key` names the server and the account.
 */
export const readGoodLinks = (
  file: string,
  key: string,
  now = Date.now(),
): { checkedAt: number; paths: ReadonlySet<string> } => {
  try {
    const stored = JSON.parse(readFileSync(file, "utf8")) as StoredLinks;
    const age = now - stored.checkedAt;
    if (stored.key === key && age >= 0 && age < MAX_AGE_MS) {
      return { checkedAt: stored.checkedAt, paths: new Set(stored.paths) };
    }
  } catch {
    // Nothing stored yet.
  }

  return { checkedAt: now, paths: new Set() };
};

export const writeGoodLinks = (file: string, links: StoredLinks): void => {
  writeFileSync(file, JSON.stringify(links), { mode: 0o600 });
};
