import type { SQLWrapper } from "drizzle-orm";
import type { z } from "zod";

import { core_files } from "@vitnode/api/database/files";
import { and, eq, gt, isNull, lte, sql } from "drizzle-orm";

import type { Ctx, Db } from "./common";

import {
  activations,
  downloads,
  editions,
  grants,
  releases,
  resources,
} from "../database/downloads";
import {
  editionId,
  eligibleForRefund,
  grantSource,
  purchasedGrant,
  sale,
  type SaleOperation,
  terms,
} from "./commerce-policy";
import { changed } from "./common";
import { issueGrant, revokeGrant } from "./grants";

const available = async (db: Db, source: string) => {
  const id = editionId(source);
  if (!id) return false;
  const [row] = await db
    .select({ id: editions.id })
    .from(editions)
    .innerJoin(resources, eq(resources.id, editions.resourceId))
    .innerJoin(releases, eq(releases.editionId, editions.id))
    .innerJoin(core_files, eq(core_files.id, releases.fileId))
    .where(
      and(
        eq(core_files.visibility, "private"),
        lte(releases.publishedAt, new Date()),
        eq(editions.id, id),
        eq(editions.free, false),
        eq(resources.published, true),
        isNull(releases.withdrawnAt),
      ),
    )
    .limit(1);
  return !!row;
};

const owned = ({ key, userId, item }: SaleOperation) =>
  and(
    eq(grants.source, grantSource(key)),
    eq(grants.userId, userId),
    eq(grants.editionId, editionId(item.source)),
  );

const memberRefunds = (policy: z.infer<typeof terms>) => ({
  cancel: async (tx: Db, op: SaleOperation) => {
    await tx
      .update(grants)
      .set({ refundPending: false })
      .where(
        and(
          owned(op),
          eq(grants.refundPending, true),
          isNull(grants.revokedAt),
        ),
      );
  },
  reserve: async (tx: Db, op: SaleOperation) => {
    // Writers lock this same row before they authorize a download or activation.
    const [grant] = await tx
      .select()
      .from(grants)
      .where(
        and(
          owned(op),
          isNull(grants.revokedAt),
          eq(grants.refundPending, false),
        ),
      )
      .for("update");
    if (!grant?.renewalKey) return false;
    const later = await tx
      .select({ id: grants.id })
      .from(grants)
      .where(
        and(
          eq(grants.userId, op.userId),
          eq(grants.editionId, grant.editionId),
          eq(grants.renewalKey, grant.renewalKey),
          gt(grants.id, grant.id),
          isNull(grants.revokedAt),
        ),
      )
      .limit(1);
    const used = await tx
      .select({ id: activations.id })
      .from(activations)
      .where(eq(activations.grantId, grant.id))
      .limit(1);
    const files = await tx
      .select({ id: downloads.id })
      .from(downloads)
      .where(eq(downloads.grantId, grant.id))
      .limit(policy.maxDownloads + 1);
    if (
      !eligibleForRefund(
        policy,
        {
          createdAt: grant.createdAt,
          downloadCount: files.length,
          activated: used.length > 0,
          renewed: later.length > 0,
        },
        new Date(),
      )
    )
      return false;
    await tx
      .update(grants)
      .set({ refundPending: true })
      .where(eq(grants.id, grant.id));
    return true;
  },
});

/**
 * Add this handler to commerceApiPlugin's array only when hosting both plugins.
 * Each variant renews its own license periods using the term in the order.
 * Full self-service refunds are opt-in. The window starts at fulfillment and
 * the maximum download count is inclusive. Activations require staff review.
 *
 * @example
 * commerceApiPlugin([downloadsCommerceHandler({ refundDays:14, maxDownloads:0 })])
 */
export const downloadsCommerceHandler = (
  options: z.input<typeof terms> = {},
) => {
  const policy = terms.parse(options);
  return {
    owner: "downloads",
    accessPath: "/downloads/library",
    type: "edition",
    version: 1,
    name: "license",
    schema: sale,
    available,
    publicListing: (source: SQLWrapper) => sql`exists (
      select 1 from ${editions}
      join ${resources} on ${resources.id} = ${editions.resourceId}
      join ${releases} on ${releases.editionId} = ${editions.id}
      join ${core_files} on ${core_files.id} = ${releases.fileId}
      where ${source} = 'downloads:edition:' || ${editions.id}::text
        and ${resources.published}
        and ${core_files.visibility} = 'private'
        and not ${editions.free}
        and ${releases.withdrawnAt} is null
        and ${releases.publishedAt} <= now()
    )`,
    check: async (db: Db, _userId: number, item: z.infer<typeof sale>) =>
      available(db, item.source),
    execute: async (c: Ctx, op: SaleOperation) => {
      const grant = purchasedGrant(op, policy.activationLimit);
      const result = await c
        .get("db")
        .transaction(async tx => issueGrant(tx, grant));
      if (result.modified) await changed(c, "grant.created", result.id);
      return "#" + String(result.id);
    },
    reverse: async (c: Ctx, op: SaleOperation) => {
      const result = await c.get("db").transaction(async tx => {
        const [row] = await tx
          .select({ source: grants.source })
          .from(grants)
          .where(owned(op));
        return row ? revokeGrant(tx, row.source) : null;
      });
      if (result?.modified) await changed(c, "grant.revoked", result.id);
      return result !== null;
    },
    ...(policy.refundDays ? { autoRefund: memberRefunds(policy) } : {}),
  };
};
