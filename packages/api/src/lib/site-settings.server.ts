import type { Context } from "hono";

import { eq, inArray } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";

import type { StoredSiteSettingsOverrides } from "@/database/site";

import { core_files } from "@/database/files";
import { core_site_settings } from "@/database/site";
import { manifest } from "@/manifest";

import type { DomainCache } from "./cache";
import type {
  PublicSiteImage,
  PublicSiteSettings,
  SiteIdentity,
  SiteSettingsImageKind,
  SiteSettingsSavedOverrides,
} from "./site-settings";

import { parseImageDimensions } from "./api/upload";
import { auditDiff } from "./audit/diff";
import { writeAuditLog } from "./audit/write";
import { defineCacheEntry } from "./cache-entry";
import { invalidatePageCacheTags } from "./page-cache";
import {
  resolveSiteIdentity,
  SITE_APP_ICON_SOURCE,
  SITE_SETTINGS_IMAGE_MIME_TYPES,
  SITE_SETTINGS_PAGE_CACHE_TAG,
  zodPublicSiteSettings,
  zodStoredSiteSettingsOverrides,
} from "./site-settings";
import { notifySiteSettingsChanged } from "./site-settings-signal";
import { storageUrlOf } from "./storage-url";

type Database = Omit<Context["var"]["db"], "$client">;

/** The settings row as the server reads it. */
export interface StoredSiteSettings {
  overrides: SiteSettingsSavedOverrides;
  /** `0` before the first save. */
  revision: number;
  updatedAt: null | string;
  updatedById: null | number;
}

const NOTHING_SAVED: StoredSiteSettings = {
  overrides: {},
  revision: 0,
  updatedAt: null,
  updatedById: null,
};

type SettingsRow = typeof core_site_settings.$inferSelect;

/** The stored row's columns as one overrides object. */
export const overridesOfRow = (
  row: SettingsRow,
): SiteSettingsSavedOverrides => {
  const parsed = zodStoredSiteSettingsOverrides
    .omit({
      appIcon: true,
      favicon: true,
      logo: true,
      logoDark: true,
      socialImage: true,
    })
    .safeParse(row.overrides);
  const { socialImageMode, ...text } = row.overrides;
  const overrides: SiteSettingsSavedOverrides = parsed.success
    ? parsed.data
    : {};
  if (!parsed.success) {
    // Keep what still reads, key by key, rather than dropping every override.
    for (const [key, value] of Object.entries(text)) {
      const field = zodStoredSiteSettingsOverrides.shape[
        key as keyof typeof zodStoredSiteSettingsOverrides.shape
      ] as undefined | z.ZodType;
      if (field?.safeParse(value).success) {
        (overrides as Record<string, unknown>)[key] = value;
      }
    }
  }

  if (row.logoFileId !== null) overrides.logo = { fileId: row.logoFileId };
  if (row.logoDarkFileId !== null) {
    overrides.logoDark = { fileId: row.logoDarkFileId };
  }
  if (row.faviconFileId !== null) {
    overrides.favicon = { fileId: row.faviconFileId };
  }
  if (socialImageMode === "image" && row.socialImageFileId !== null) {
    overrides.socialImage = { fileId: row.socialImageFileId, mode: "image" };
  } else if (socialImageMode === "generated" || socialImageMode === "none") {
    overrides.socialImage = { mode: socialImageMode };
  }
  if (row.appIcon192FileId !== null && row.appIcon512FileId !== null) {
    overrides.appIcon = {
      icon192FileId: row.appIcon192FileId,
      icon512FileId: row.appIcon512FileId,
    };
  }

  return overrides;
};

/** One overrides object as the row's columns. */
const rowOfOverrides = ({
  appIcon,
  favicon,
  logo,
  logoDark,
  socialImage,
  ...text
}: SiteSettingsSavedOverrides) => ({
  appIcon192FileId: appIcon?.icon192FileId ?? null,
  appIcon512FileId: appIcon?.icon512FileId ?? null,
  faviconFileId: favicon?.fileId ?? null,
  logoDarkFileId: logoDark?.fileId ?? null,
  logoFileId: logo?.fileId ?? null,
  overrides: {
    ...text,
    ...(socialImage ? { socialImageMode: socialImage.mode } : {}),
  } satisfies StoredSiteSettingsOverrides,
  socialImageFileId: socialImage?.mode === "image" ? socialImage.fileId : null,
});

/** Reads the row straight from Postgres. Server-only. */
export const readSiteSettingsRow = async (
  db: Database,
  { lock = false }: { lock?: boolean } = {},
): Promise<StoredSiteSettings> => {
  const query = db
    .select()
    .from(core_site_settings)
    .where(eq(core_site_settings.id, 1))
    .limit(1);
  const [row] = lock ? await query.for("update") : await query;
  if (!row) return NOTHING_SAVED;

  return {
    overrides: overridesOfRow(row),
    revision: row.revision,
    updatedAt: row.updatedAt.toISOString(),
    updatedById: row.updatedById,
  };
};

/** Every file id the overrides reference. */
export const siteSettingsFileIds = (overrides: SiteSettingsSavedOverrides) =>
  [
    overrides.logo?.fileId,
    overrides.logoDark?.fileId,
    overrides.favicon?.fileId,
    overrides.socialImage?.mode === "image"
      ? overrides.socialImage.fileId
      : undefined,
    overrides.appIcon?.icon192FileId,
    overrides.appIcon?.icon512FileId,
  ].filter((id): id is number => id !== undefined);

/** A `core_files` row, as far as publishing it is concerned. */
export interface SiteSettingsFileRow {
  id: number;
  key: string;
  metadata: Record<string, unknown>;
  mimeType: null | string;
  name: string;
  size: number;
  visibility: "private" | "public";
}

/** The `core_files` rows of `ids`, by id. Server-only. */
export const readSiteSettingsFiles = async (
  db: Database,
  ids: readonly number[],
): Promise<Map<number, SiteSettingsFileRow>> => {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({
      id: core_files.id,
      key: core_files.key,
      metadata: core_files.metadata,
      mimeType: core_files.mimeType,
      name: core_files.name,
      size: core_files.size,
      visibility: core_files.visibility,
    })
    .from(core_files)
    .where(inArray(core_files.id, [...new Set(ids)]));

  return new Map(rows.map(row => [row.id, row]));
};

/** The size a file's metadata records, from storage processing or an icon upload. */
export const siteImageDimensions = (
  metadata: Record<string, unknown>,
): null | { height: number; width: number } => {
  const processed = parseImageDimensions(metadata);
  if (processed) return processed;
  const { height, width } = metadata;

  return typeof width === "number" && typeof height === "number"
    ? { height, width }
    : null;
};

/** Whether a stored file may be published in one image slot. */
export const isEligibleSiteImage = (
  file: SiteSettingsFileRow | undefined,
  kind: "appIcon192" | "appIcon512" | SiteSettingsImageKind,
): file is SiteSettingsFileRow => {
  if (file?.visibility !== "public" || !file.mimeType) return false;
  if (kind === "appIcon192" || kind === "appIcon512") {
    const size = kind === "appIcon192" ? 192 : 512;
    const dimensions = siteImageDimensions(file.metadata);

    return (
      file.mimeType === "image/png" &&
      file.metadata.source === SITE_APP_ICON_SOURCE &&
      dimensions?.width === size &&
      dimensions.height === size
    );
  }

  return SITE_SETTINGS_IMAGE_MIME_TYPES[kind].includes(file.mimeType);
};

/** Kinds whose URL failure was already logged, so a broken adapter logs once. */
const reportedUrlFailures = new Set<string>();

const publicImage = (
  c: Context,
  file: SiteSettingsFileRow | undefined,
  kind: "appIcon192" | "appIcon512" | SiteSettingsImageKind,
): PublicSiteImage | undefined => {
  if (!isEligibleSiteImage(file, kind)) return undefined;
  let url: null | string;
  try {
    url = storageUrlOf(c, file.key);
  } catch (error) {
    // A misconfigured storage adapter costs the images, not the site name
    // and colors: the slot inherits the config like a deleted file would.
    if (!reportedUrlFailures.has(kind)) {
      reportedUrlFailures.add(kind);
      // oxlint-disable-next-line no-console
      console.error(
        `[VitNode] The ${kind} image of the General settings has no public URL, so it is left out.`,
        error,
      );
    }

    return undefined;
  }
  if (!url) return undefined;
  const dimensions = siteImageDimensions(file.metadata);

  return {
    height: dimensions?.height ?? null,
    mimeType: file.mimeType,
    url,
    width: dimensions?.width ?? null,
  };
};

/**
 * The public projection of the stored overrides: image ids become public
 * URLs, and an image that is no longer eligible (deleted, made private, no
 * storage adapter, or one that cannot build a URL) is left out, so its slot
 * inherits. Server-only.
 */
export const projectPublicSiteSettings = async (
  c: Context,
  db: Database,
  stored: StoredSiteSettings,
): Promise<PublicSiteSettings> => {
  const { overrides } = stored;
  const files = await readSiteSettingsFiles(db, siteSettingsFileIds(overrides));
  const image = (
    id: number | undefined,
    kind: "appIcon192" | "appIcon512" | SiteSettingsImageKind,
  ) => (id === undefined ? undefined : publicImage(c, files.get(id), kind));

  const logo = image(overrides.logo?.fileId, "logo");
  const logoDark = image(overrides.logoDark?.fileId, "logoDark");
  const favicon = image(overrides.favicon?.fileId, "favicon");
  const icon192 = image(overrides.appIcon?.icon192FileId, "appIcon192");
  const icon512 = image(overrides.appIcon?.icon512FileId, "appIcon512");
  let socialImage: PublicSiteSettings["socialImage"];
  if (overrides.socialImage?.mode === "image") {
    const chosen = image(overrides.socialImage.fileId, "socialImage");
    if (chosen) socialImage = { image: chosen, mode: "image" };
  } else if (overrides.socialImage) {
    socialImage = { mode: overrides.socialImage.mode };
  }

  return {
    version: String(stored.revision),
    ...(overrides.siteName === undefined
      ? {}
      : { siteName: overrides.siteName }),
    ...(overrides.shortName === undefined
      ? {}
      : { shortName: overrides.shortName }),
    ...(overrides.homeTitle === undefined
      ? {}
      : { homeTitle: overrides.homeTitle }),
    ...(overrides.description === undefined
      ? {}
      : { description: overrides.description }),
    ...(overrides.twitterSite === undefined
      ? {}
      : { twitterSite: overrides.twitterSite }),
    ...(logo ? { logo } : {}),
    ...(logoDark ? { logoDark } : {}),
    ...(favicon ? { favicon } : {}),
    ...(socialImage ? { socialImage } : {}),
    ...(overrides.themeColor ? { themeColor: overrides.themeColor } : {}),
    ...(overrides.backgroundColor
      ? { backgroundColor: overrides.backgroundColor }
      : {}),
    ...(icon192 && icon512 ? { appIcon: { icon192, icon512 } } : {}),
  };
};

/**
 * The public snapshot, shared by every instance through the domain cache
 * (Redis, or each process's bounded memory store - at most 15 seconds there).
 * The state with nothing saved is cached too.
 */
export const siteSettingsCache = defineCacheEntry({
  pluginId: manifest.id,
  name: "site.settings",
  version: 1,
  schema: z.object({
    revision: z.number().int(),
    settingsJson: z.string(),
  }),
  ttlSeconds: 60,
});

/**
 * The newest revision a save has committed. A read that loaded an older row
 * from Postgres - one that started before the save - does not store it, so a
 * delayed read cannot bring back settings that were already replaced.
 */
export const siteSettingsRevisionStamp = defineCacheEntry({
  pluginId: manifest.id,
  name: "site.settings.revision",
  version: 1,
  schema: z.number().int(),
  ttlSeconds: 24 * 60 * 60,
});

const cacheOf = (c: Context): DomainCache | undefined => c.get("cache");

const perRequest = new WeakMap<Context, Promise<PublicSiteSettings>>();

const loadFromDatabase = async (c: Context): Promise<PublicSiteSettings> => {
  const db = c.get("db");

  return await projectPublicSiteSettings(c, db, await readSiteSettingsRow(db));
};

const loadThroughCache = async (c: Context): Promise<PublicSiteSettings> => {
  const cache = cacheOf(c);
  if (!cache) return await loadFromDatabase(c);

  const entry = cache.entry(siteSettingsCache);
  const hit = await entry.get();
  if (hit) return zodPublicSiteSettings.parse(JSON.parse(hit.settingsJson));

  const settings = await loadFromDatabase(c);
  const revision = Number(settings.version);
  const newest = await cache.entry(siteSettingsRevisionStamp).get();
  if (newest === undefined || newest <= revision) {
    await entry
      .set({ revision, settingsJson: JSON.stringify(settings) })
      .catch(() => undefined);
  }

  return settings;
};

/**
 * The saved overrides in public form, read at most once per request and
 * shared across requests through the cache: a warm hit makes no Postgres
 * query. A cache failure falls back to Postgres, the source of truth.
 * Server-only.
 */
export const loadPublicSiteSettings = async (
  c: Context,
): Promise<PublicSiteSettings> => {
  const remembered = perRequest.get(c);
  if (remembered) return await remembered;

  const loading = loadThroughCache(c).catch(
    async () => await loadFromDatabase(c),
  );
  perRequest.set(c, loading);

  return await loading;
};

/**
 * The API's effective identity: the saved overrides over the API config's
 * `metadata`, with translated text read in `locale` (else the default
 * language). What the generated site card uses. Server-only.
 */
export const loadApiSiteIdentity = async (
  c: Context,
  locale?: string,
): Promise<SiteIdentity> =>
  resolveSiteIdentity(
    c.get("core").metadata,
    await loadPublicSiteSettings(c).catch(() => null),
    { defaultLocale: c.get("i18n").defaultLocale, locale },
  );

/** Why a save was refused. */
export type SiteSettingsSaveError =
  | { field: string; reason: "invalid_image" }
  | { reason: "conflict"; revision: number };

export type SiteSettingsSaveResult =
  | { before: StoredSiteSettings; revision: number; status: "saved" }
  | { error: SiteSettingsSaveError; status: "refused" }
  | { revision: number; status: "unchanged" };

const IMAGE_FIELDS: {
  field: string;
  id: (overrides: SiteSettingsSavedOverrides) => number | undefined;
  kind: "appIcon192" | "appIcon512" | SiteSettingsImageKind;
}[] = [
  { field: "logo", id: o => o.logo?.fileId, kind: "logo" },
  { field: "logoDark", id: o => o.logoDark?.fileId, kind: "logoDark" },
  { field: "favicon", id: o => o.favicon?.fileId, kind: "favicon" },
  {
    field: "socialImage",
    id: o =>
      o.socialImage?.mode === "image" ? o.socialImage.fileId : undefined,
    kind: "socialImage",
  },
  { field: "appIcon", id: o => o.appIcon?.icon192FileId, kind: "appIcon192" },
  { field: "appIcon", id: o => o.appIcon?.icon512FileId, kind: "appIcon512" },
];

/** A canonical JSON of the overrides, for the no-op check and the audit. */
const canonical = (overrides: SiteSettingsSavedOverrides): string =>
  JSON.stringify(
    Object.fromEntries(
      Object.entries(overrides)
        .filter(([, value]) => value !== undefined)
        .sort(([a], [b]) => a.localeCompare(b)),
    ),
  );

/** The overrides as the audit log records them: one entry per setting. */
const auditView = (overrides: SiteSettingsSavedOverrides) => ({
  appIcon: overrides.appIcon ?? null,
  backgroundColor: overrides.backgroundColor ?? null,
  description: overrides.description ?? null,
  favicon: overrides.favicon?.fileId ?? null,
  homeTitle: overrides.homeTitle ?? null,
  logo: overrides.logo?.fileId ?? null,
  logoDark: overrides.logoDark?.fileId ?? null,
  shortName: overrides.shortName ?? null,
  siteName: overrides.siteName ?? null,
  socialImage: overrides.socialImage ?? null,
  themeColor: overrides.themeColor ?? null,
  twitterSite: overrides.twitterSite ?? null,
  /** Which settings are overridden, so a reset to config is recorded. */
  overridden: Object.keys(overrides)
    .filter(
      key => overrides[key as keyof SiteSettingsSavedOverrides] !== undefined,
    )
    .sort()
    .join(","),
});

const AUDITED = [
  "appIcon",
  "backgroundColor",
  "description",
  "favicon",
  "homeTitle",
  "logo",
  "logoDark",
  "overridden",
  "shortName",
  "siteName",
  "socialImage",
  "themeColor",
  "twitterSite",
] as const;

/**
 * Replaces the overrides in one transaction, against the revision the form
 * was loaded at: a stale revision is refused (`conflict`), concurrent first
 * writes included, and a submission equal to what is stored writes nothing
 * (`unchanged`). Every referenced image must be an eligible public image.
 * The audit record is written in the same transaction. Call
 * {@link afterSiteSettingsSaved} once it has committed. Server-only.
 */
export const saveSiteSettings = async (
  c: Context,
  tx: Database,
  {
    overrides,
    revision,
    userId,
  }: {
    overrides: SiteSettingsSavedOverrides;
    revision: number;
    userId: number;
  },
): Promise<SiteSettingsSaveResult> => {
  const before = await readSiteSettingsRow(tx, { lock: true });
  if (before.revision !== revision) {
    return {
      error: { reason: "conflict", revision: before.revision },
      status: "refused",
    };
  }
  if (canonical(before.overrides) === canonical(overrides)) {
    return { revision, status: "unchanged" };
  }

  const files = await readSiteSettingsFiles(tx, siteSettingsFileIds(overrides));
  for (const { field, id, kind } of IMAGE_FIELDS) {
    const fileId = id(overrides);
    if (fileId !== undefined && !isEligibleSiteImage(files.get(fileId), kind)) {
      return { error: { field, reason: "invalid_image" }, status: "refused" };
    }
  }

  const next = revision + 1;
  const values = {
    ...rowOfOverrides(overrides),
    revision: next,
    updatedById: userId,
  };
  if (revision === 0) {
    // Two first saves can both see no row: only one insert wins, and the
    // other is a stale write like any other.
    const [inserted] = await tx
      .insert(core_site_settings)
      .values({ id: 1, ...values })
      .onConflictDoNothing({ target: core_site_settings.id })
      .returning({ revision: core_site_settings.revision });
    if (!inserted) {
      const current = await readSiteSettingsRow(tx, { lock: true });

      return {
        error: { reason: "conflict", revision: current.revision },
        status: "refused",
      };
    }
  } else {
    await tx
      .update(core_site_settings)
      .set(values)
      .where(eq(core_site_settings.id, 1));
  }

  await writeAuditLog(
    c,
    {
      action: "settings.updated",
      changes: auditDiff({
        after: auditView(overrides),
        before: auditView(before.overrides),
        include: AUDITED,
      }),
      target: {
        id: "site_general",
        label: "General settings",
        type: "settings",
      },
    },
    tx,
  );

  return { before, revision: next, status: "saved" };
};

/** Tells a separate web app (`content.revalidateOrigins`) to drop its copies. */
export type SiteSettingsRevalidationDispatch = (c: Context) => Promise<unknown>;

/**
 * Expires every copy of the public settings after a save has committed: the
 * per-request memo, the shared cache entry (after stamping the new revision,
 * so a delayed pre-save read cannot store the old one), and every cached
 * page that read them - here, and on separate web origins. Server-only.
 */
export const afterSiteSettingsSaved = async (
  c: Context,
  revision: number,
  dispatch?: SiteSettingsRevalidationDispatch,
): Promise<void> => {
  perRequest.delete(c);
  notifySiteSettingsChanged();
  const cache = cacheOf(c);
  await cache
    ?.entry(siteSettingsRevisionStamp)
    .set(revision)
    .catch(() => undefined);
  await cache?.entry(siteSettingsCache).delete();
  await invalidatePageCacheTags([SITE_SETTINGS_PAGE_CACHE_TAG], {
    mode: "hard",
  });
  await dispatch?.(c);
};

/** Throws the HTTP answer of a refused save. */
export const throwSiteSettingsSaveError = (
  error: SiteSettingsSaveError,
): never => {
  if (error.reason === "conflict") {
    throw new HTTPException(409, {
      res: Response.json(
        { code: "STALE_REVISION", revision: error.revision },
        { status: 409 },
      ),
    });
  }

  throw new HTTPException(400, {
    res: Response.json(
      { code: "INVALID_IMAGE", field: error.field },
      { status: 400 },
    ),
  });
};
