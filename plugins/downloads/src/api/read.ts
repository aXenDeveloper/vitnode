import { core_files } from "@vitnode/api/database/files";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";

import type { Grant, Resource } from "../schemas";
import type { CommerceOffers, Ctx, Db } from "./common";

import {
  activations,
  editions,
  grants,
  releases,
  resources,
} from "../database/downloads";
import { member } from "./common";
import { canActivate, canDownload } from "./policy";

const sourceOf = (editionId: number) =>
  "downloads:edition:" + String(editionId);

const readGrants = async (
  db: Db,
  editionIds: number[],
  userId: number | undefined,
  admin: boolean,
) => {
  if (!editionIds.length || (!admin && !userId)) return [];
  return db
    .select()
    .from(grants)
    .where(
      and(
        inArray(grants.editionId, editionIds),
        admin ? undefined : eq(grants.userId, userId ?? 0),
      ),
    )
    .orderBy(desc(grants.id));
};

const presentGrants = async (
  db: Db,
  records: (typeof grants.$inferSelect)[],
  now: Date,
): Promise<Grant[]> => {
  if (!records.length) return [];
  const installations = await db
    .select({
      id: activations.id,
      grantId: activations.grantId,
      label: activations.label,
    })
    .from(activations)
    .where(
      and(
        inArray(
          activations.grantId,
          records.map(g => g.id),
        ),
        isNull(activations.deactivatedAt),
      ),
    )
    .orderBy(asc(activations.id));
  const grouped = Map.groupBy(installations, row => row.grantId);
  return records.map(g => ({
    id: g.id,
    editionId: g.editionId,
    userId: g.userId,
    activationLimit: g.activationLimit,
    source: g.source.split(":")[0] ?? "manual",
    active: canActivate(g, now),
    revoked: !!g.revokedAt,
    refundPending: g.refundPending,
    useFrom: g.useFrom.toISOString(),
    downloadFrom: g.downloadFrom.toISOString(),
    useUntil: g.useUntil?.toISOString() ?? null,
    updatesUntil: g.updatesUntil?.toISOString() ?? null,
    downloadUntil: g.downloadUntil?.toISOString() ?? null,
    activations: (grouped.get(g.id) ?? []).map(({ id, label }) => ({
      id,
      label,
    })),
  }));
};

/** Fetch related rows by edition in batches. No private object keys or other members' grants leave this boundary. */
export const readResources = async (
  c: Ctx,
  view: "admin" | "catalog" | "library",
  commerce?: CommerceOffers,
  resourceId?: number,
) => {
  c.header("Cache-Control", "private, no-store");
  const admin = view === "admin";
  const userId = view === "library" ? member(c) : c.get("user")?.id;
  const db = c.get("db");
  const library =
    view === "library"
      ? db
          .select({ editionId: grants.editionId })
          .from(grants)
          .where(eq(grants.userId, userId ?? 0))
      : undefined;
  const rows = await db
    .select({
      id: resources.id,
      name: resources.name,
      description: resources.description,
      published: resources.published,
    })
    .from(resources)
    .where(
      and(
        view === "catalog" ? eq(resources.published, true) : undefined,
        resourceId ? eq(resources.id, resourceId) : undefined,
        library
          ? inArray(
              resources.id,
              db
                .select({ id: editions.resourceId })
                .from(editions)
                .where(inArray(editions.id, library)),
            )
          : undefined,
      ),
    )
    .orderBy(desc(resources.id));
  const variants = rows.length
    ? await db
        .select()
        .from(editions)
        .where(
          and(
            inArray(
              editions.resourceId,
              rows.map(row => row.id),
            ),
            library ? inArray(editions.id, library) : undefined,
          ),
        )
        .orderBy(asc(editions.id))
    : [];
  const ids = variants.map(e => e.id);
  const sources = variants.filter(e => !e.free).map(e => sourceOf(e.id));
  const [rights, versions, offers] = await Promise.all([
    readGrants(db, ids, userId, admin),
    ids.length
      ? db
          .select({
            id: releases.id,
            version: releases.version,
            changelog: releases.changelog,
            editionId: releases.editionId,
            withdrawnAt: releases.withdrawnAt,
            publishedAt: releases.publishedAt,
            filename: core_files.name,
            size: core_files.size,
          })
          .from(releases)
          .innerJoin(core_files, eq(releases.fileId, core_files.id))
          .where(
            and(
              inArray(releases.editionId, ids),
              eq(core_files.visibility, "private"),
              admin ? undefined : isNull(releases.withdrawnAt),
            ),
          )
          .orderBy(desc(releases.publishedAt), desc(releases.id))
      : [],
    // A sales outage must not prevent existing owners from using their licenses.
    commerce && sources.length ? commerce(c, sources).catch(() => []) : [],
  ]);
  const now = new Date();
  const licenses = await presentGrants(db, rights, now);
  const available = new Set(offers);
  const rightsByEdition = Map.groupBy(rights, g => g.editionId);
  const grantsByEdition = Map.groupBy(licenses, g => g.editionId);
  const versionsByEdition = Map.groupBy(versions, r => r.editionId);
  const editionsByResource = Map.groupBy(variants, e => e.resourceId);
  const items: Resource[] = rows.map(row => ({
    ...row,
    editions: (editionsByResource.get(row.id) ?? []).map(e => ({
      id: e.id,
      name: e.name,
      free: e.free,
      forSale:
        row.published &&
        versionsByEdition.has(e.id) &&
        available.has(sourceOf(e.id)),
      grants: admin ? [] : (grantsByEdition.get(e.id) ?? []),
      releases: (versionsByEdition.get(e.id) ?? []).map(r => ({
        id: r.id,
        version: r.version,
        changelog: r.changelog,
        publishedAt: r.publishedAt.toISOString(),
        withdrawn: !!r.withdrawnAt,
        canDownload:
          !admin &&
          !r.withdrawnAt &&
          !!rightsByEdition
            .get(e.id)
            ?.some(g => canDownload(g, r.publishedAt, now)),
        filename: r.filename,
        size: r.size,
      })),
    })),
  }));
  return { items, grants: licenses, commerce: !!commerce, signedIn: !!userId };
};
