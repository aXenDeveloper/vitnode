import type { grants } from "../database/downloads";

type License = typeof grants.$inferSelect;
type Standing = Pick<License, "revokedAt" | "refundPending">;
type Periods = Pick<License, "useUntil" | "updatesUntil" | "downloadUntil">;
export interface Durations {
  useDays: number | null;
  updateDays: number | null;
  downloadDays: number | null;
}

const later = (now: Date, end?: Date | null) => (end && end > now ? end : now);
const through = (from: Date, days: number | null) =>
  days === null ? null : new Date(from.getTime() + days * 86400000);

/** Each term renews independently. An expired period starts again today. */
export const periods = (now: Date, days: Durations, previous?: Periods) => {
  const useFrom = later(now, previous?.useUntil);
  const downloadFrom = later(now, previous?.downloadUntil);
  return {
    useFrom,
    downloadFrom,
    useUntil: through(useFrom, days.useDays),
    downloadUntil: through(downloadFrom, days.downloadDays),
    updatesUntil: through(later(now, previous?.updatesUntil), days.updateDays),
  };
};

export const canActivate = (
  grant: Standing & Pick<License, "useFrom" | "useUntil">,
  now: Date,
) =>
  !grant.revokedAt &&
  !grant.refundPending &&
  grant.useFrom <= now &&
  (grant.useUntil === null || now < grant.useUntil);

/** The release cutoff and the right to fetch an eligible package expire separately. */
export const canDownload = (
  grant: Standing &
    Pick<License, "downloadFrom" | "downloadUntil" | "updatesUntil">,
  publishedAt: Date,
  now: Date,
) =>
  !grant.revokedAt &&
  !grant.refundPending &&
  grant.downloadFrom <= now &&
  (grant.downloadUntil === null || now < grant.downloadUntil) &&
  (grant.updatesUntil === null || publishedAt < grant.updatesUntil);

export const isPackage = async (file: File) => {
  const header = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  const startsWith = (...bytes: number[]) =>
    bytes.every((byte, i) => header[i] === byte);
  if (!file.name || file.name.length > 255 || /[\\/]/.test(file.name))
    return false;
  if (file.type === "application/pdf" && /\.pdf$/i.test(file.name))
    return startsWith(37, 80, 68, 70, 45);
  return (
    (file.type === "application/zip" ||
      file.type === "application/x-zip-compressed") &&
    /\.zip$/i.test(file.name) &&
    (startsWith(80, 75, 3, 4) || startsWith(80, 75, 5, 6))
  );
};
