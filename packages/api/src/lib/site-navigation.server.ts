import type { Context } from "hono";

import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";

import { core_site_navigation } from "@/database/site";
import { manifest } from "@/manifest";

import type { DomainCache } from "./cache";
import type {
  PublicSiteNavigation,
  SiteNavigationDocument,
  SiteNavigationIssue,
  SiteNavigationItemRef,
} from "./site-navigation";

import { auditDiff } from "./audit/diff";
import { writeAuditLog } from "./audit/write";
import { defineCacheEntry } from "./cache-entry";
import { invalidatePageCacheTags } from "./page-cache";
import {
  SITE_NAVIGATION_PAGE_CACHE_TAG,
  siteNavigationItemKey,
  zodPublicSiteNavigation,
  zodStoredSiteNavigationDocument,
} from "./site-navigation";
import { notifySiteNavigationChanged } from "./site-navigation-signal";

type Database = Omit<Context["var"]["db"], "$client">;

/** The navigation row as the server reads it. */
export interface StoredSiteNavigation {
  /** The published menus, or `null` while the configured ones apply. */
  document: null | SiteNavigationDocument;
  /** `0` before the first save. */
  revision: number;
  updatedAt: null | string;
  updatedById: null | number;
}

const NOTHING_SAVED: StoredSiteNavigation = {
  document: null,
  revision: 0,
  updatedAt: null,
  updatedById: null,
};

let reportedUnreadable = false;

/** A stored document, or `null` (inherit) when it no longer reads. */
const documentOfRow = (value: unknown): null | SiteNavigationDocument => {
  if (value === null || value === undefined) return null;
  const parsed = zodStoredSiteNavigationDocument.safeParse(value);
  if (parsed.success) return parsed.data;
  if (!reportedUnreadable) {
    reportedUnreadable = true;
    // oxlint-disable-next-line no-console
    console.error(
      "[VitNode] The saved navigation does not read, so the configured menus are shown. Save it again in AdminCP → System → Navigation.",
    );
  }

  return null;
};

/** Reads the row straight from Postgres. Server-only. */
export const readSiteNavigationRow = async (
  db: Database,
  { lock = false }: { lock?: boolean } = {},
): Promise<StoredSiteNavigation> => {
  const query = db
    .select()
    .from(core_site_navigation)
    .where(eq(core_site_navigation.id, 1))
    .limit(1);
  const [row] = lock ? await query.for("update") : await query;
  if (!row) return NOTHING_SAVED;

  return {
    document: documentOfRow(row.document),
    revision: row.revision,
    updatedAt: row.updatedAt.toISOString(),
    updatedById: row.updatedById,
  };
};

const publicSiteNavigationOf = (
  stored: Pick<StoredSiteNavigation, "document" | "revision">,
): PublicSiteNavigation =>
  stored.document === null
    ? { mode: "inherit", revision: stored.revision }
    : {
        header: stored.document.header,
        mobileBottomBar: stored.document.mobileBottomBar,
        mode: "override",
        revision: stored.revision,
      };

/**
 * The newest revision a save has committed, written by the save after its
 * transaction and initialised by readers only when missing (`SET NX`), so a
 * reader that loaded an older row can never move it back.
 */
export const siteNavigationRevisionPointer = defineCacheEntry({
  pluginId: manifest.id,
  name: "site.navigation.revision",
  version: 1,
  schema: z.number().int(),
  ttlSeconds: 24 * 60 * 60,
});

/**
 * The public projection of one committed revision, keyed by that revision.
 * A reader can only store the revision it read, so a slow reader racing a
 * save fills its own (older) key and never the one the pointer names.
 */
export const siteNavigationSnapshotCache = defineCacheEntry({
  pluginId: manifest.id,
  name: "site.navigation.snapshot",
  version: 1,
  key: (revision: number) => [revision],
  schema: z.object({ navigationJson: z.string() }),
  ttlSeconds: 60 * 60,
});

const perRequest = new WeakMap<Context, Promise<PublicSiteNavigation>>();

const loadFromDatabase = async (c: Context): Promise<PublicSiteNavigation> =>
  publicSiteNavigationOf(await readSiteNavigationRow(c.get("db")));

const readSnapshot = async (
  cache: DomainCache,
  revision: number,
): Promise<PublicSiteNavigation | undefined> => {
  const hit = await cache.entry(siteNavigationSnapshotCache, revision).get();
  if (!hit) return undefined;
  const parsed = zodPublicSiteNavigation.safeParse(
    JSON.parse(hit.navigationJson),
  );

  return parsed.success && parsed.data.revision === revision
    ? parsed.data
    : undefined;
};

const loadThroughCache = async (c: Context): Promise<PublicSiteNavigation> => {
  const cache = c.get("cache");
  if (!cache) return await loadFromDatabase(c);

  const pointer = await cache.entry(siteNavigationRevisionPointer).get();
  if (pointer !== undefined) {
    const hit = await readSnapshot(cache, pointer);
    if (hit) return hit;
  }

  const navigation = await loadFromDatabase(c);
  await cache
    .entry(siteNavigationSnapshotCache, navigation.revision)
    .set({ navigationJson: JSON.stringify(navigation) })
    .catch(() => undefined);
  if (pointer === undefined) {
    await cache
      .entry(siteNavigationRevisionPointer)
      .setIfMissing(navigation.revision)
      .catch(() => undefined);
  }

  return navigation;
};

/**
 * The published menus in public form, read at most once per request and
 * shared across requests through the cache: a warm read makes no Postgres
 * query. A cache failure falls back to Postgres, the source of truth.
 * Server-only.
 */
export const loadPublicSiteNavigation = async (
  c: Context,
): Promise<PublicSiteNavigation> => {
  const remembered = perRequest.get(c);
  if (remembered) return await remembered;

  const loading = loadThroughCache(c).catch(
    async () => await loadFromDatabase(c),
  );
  perRequest.set(c, loading);

  return await loading;
};

/**
 * JSON with object keys sorted at every level: the same content serializes
 * the same whether it was parsed from Postgres, the cache or a request.
 */
const stableJson = (value: unknown): string =>
  JSON.stringify(value, (_key, item: unknown) =>
    item !== null && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(
          Object.entries(item).toSorted(([a], [b]) => (a < b ? -1 : 1)),
        )
      : item,
  );

/** The ETag of a public projection: its revision and its exact content. */
export const siteNavigationEtag = (
  navigation: PublicSiteNavigation,
): string => {
  const json = stableJson(navigation);
  // FNV-1a over the JSON: cheap, and different for any different content.
  let hash = 0x811c9dc5;
  for (let index = 0; index < json.length; index += 1) {
    hash ^= json.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }

  return `"nav-${String(navigation.revision)}-${navigation.mode}-${hash.toString(36)}"`;
};

/** Why a save was refused. */
export type SiteNavigationSaveError =
  | { issues: SiteNavigationIssue[]; reason: "invalid" }
  | { reason: "conflict"; revision: number };

export type SiteNavigationSaveResult =
  | { before: StoredSiteNavigation; revision: number; status: "saved" }
  | { error: SiteNavigationSaveError; status: "refused" }
  | { revision: number; status: "unchanged" };

/** Row labels in the default language, for a readable audit entry. */
const auditView = (document: null | SiteNavigationDocument) => {
  const label = (item: {
    href: string;
    item?: SiteNavigationItemRef;
    label: { value: string }[];
  }) =>
    `${item.label[0]?.value ?? ""} → ${item.item ? siteNavigationItemKey(item.item) : item.href}`;

  return {
    mode: document === null ? "inherit" : "override",
    header:
      document?.header.map(item => ({
        link: label(item),
        ...(item.items?.length ? { items: item.items.map(label) } : {}),
      })) ?? null,
    mobileBottomBar: document?.mobileBottomBar.map(label) ?? null,
    /** Everything else that changes the menus: ids, icons, translations. */
    document: stableJson(document),
  };
};

/**
 * Replaces both menus in one transaction, against the revision the form was
 * loaded at: a stale revision is refused (`conflict`), concurrent first saves
 * included, and a submission equal to what is stored writes nothing
 * (`unchanged`). `document: null` restores the configured menus; it is a new
 * revision like any save. The audit record (`settings.updated`, target
 * `site_navigation`) is written in the same transaction. Pass a normalized
 * and validated document. Call {@link afterSiteNavigationSaved} once it has
 * committed. Server-only.
 */
export const saveSiteNavigation = async (
  c: Context,
  tx: Database,
  {
    document,
    revision,
    userId,
  }: {
    document: null | SiteNavigationDocument;
    revision: number;
    userId: number;
  },
): Promise<SiteNavigationSaveResult> => {
  const before = await readSiteNavigationRow(tx, { lock: true });
  if (before.revision !== revision) {
    return {
      error: { reason: "conflict", revision: before.revision },
      status: "refused",
    };
  }
  if (stableJson(before.document) === stableJson(document)) {
    return { revision, status: "unchanged" };
  }

  const next = revision + 1;
  const values = { document, revision: next, updatedById: userId };
  if (revision === 0) {
    // Two first saves can both see no row: only one insert wins, and the
    // other is a stale write like any other.
    const [inserted] = await tx
      .insert(core_site_navigation)
      .values({ id: 1, ...values })
      .onConflictDoNothing({ target: core_site_navigation.id })
      .returning({ revision: core_site_navigation.revision });
    if (!inserted) {
      const current = await readSiteNavigationRow(tx, { lock: true });

      return {
        error: { reason: "conflict", revision: current.revision },
        status: "refused",
      };
    }
  } else {
    await tx
      .update(core_site_navigation)
      .set(values)
      .where(eq(core_site_navigation.id, 1));
  }

  await writeAuditLog(
    c,
    {
      action: "settings.updated",
      changes: auditDiff({
        after: auditView(document),
        before: auditView(before.document),
        include: ["mode", "header", "mobileBottomBar", "document"],
      }),
      target: {
        id: "site_navigation",
        label: "Navigation",
        type: "settings",
      },
    },
    tx,
  );

  return { before, revision: next, status: "saved" };
};

/** Tells a separate web app (`content.revalidateOrigins`) to drop its copies. */
export type SiteNavigationRevalidationDispatch = (
  c: Context,
) => Promise<unknown>;

/**
 * Expires every copy of the published menus after a save has committed: the
 * per-request memo, the revision pointer (moved to the new revision, so
 * readers go straight to the new snapshot), the previous snapshot, the
 * in-process copies (see `onSiteNavigationChanged`), and every cached page
 * that rendered the menus - here, and on separate web origins.
 * Server-only.
 */
export const afterSiteNavigationSaved = async (
  c: Context,
  { previous, revision }: { previous: number; revision: number },
  dispatch?: SiteNavigationRevalidationDispatch,
): Promise<void> => {
  perRequest.delete(c);
  const cache = c.get("cache");
  await cache
    ?.entry(siteNavigationRevisionPointer)
    .set(revision)
    .catch(() => undefined);
  await cache?.entry(siteNavigationSnapshotCache, previous).delete();
  notifySiteNavigationChanged();
  await invalidatePageCacheTags([SITE_NAVIGATION_PAGE_CACHE_TAG], {
    mode: "hard",
  });
  await dispatch?.(c);
};

/** Throws the HTTP answer of a refused save. */
export const throwSiteNavigationSaveError = (
  error: SiteNavigationSaveError,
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
      { code: "INVALID_NAVIGATION", issues: error.issues },
      { status: 400 },
    ),
  });
};
