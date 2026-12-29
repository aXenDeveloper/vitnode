import type { Edition } from "../schemas";

/** Direct downloads are unambiguous only for one edition's current release. */
export const catalogAction = (editions: Edition[], signedIn: boolean) => {
  const [edition] = editions;
  if (!edition || editions.length !== 1) return { kind: "details" } as const;
  const [latest] = edition.releases;
  if (latest?.canDownload)
    return { kind: "download", release: latest } as const;
  if (
    latest &&
    edition.free &&
    !edition.grants.some(g => g.source === "free")
  ) {
    if (!signedIn) return { kind: "login" } as const;
    return { kind: "claim", edition, release: latest } as const;
  }
  if (edition.forSale) return { kind: "buy", edition } as const;
  return { kind: "details" } as const;
};
