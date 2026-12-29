import type { Marketplace } from "@vitnode/commerce/api/orders";

import { commerce_products as products } from "@vitnode/commerce/database/catalog";
import { commerce_orders as orders } from "@vitnode/commerce/database/orders";
import { and, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { Db } from "./api/common";

import { commission } from "./api/commission";
import { readConnect, readySellers } from "./api/connect";
import { commissions, splits } from "./database/finance";
import { listings, sellers } from "./database/sellers";

export const rates = async (db: Db, sellerId: number) => {
  const rows = await db
    .select()
    .from(commissions)
    .where(
      or(isNull(commissions.sellerId), eq(commissions.sellerId, sellerId)),
    );
  return {
    defaultBps: rows.find(r => r.sellerId === null)?.bps ?? 1000,
    overrideBps: rows.find(r => r.sellerId === sellerId)?.bps ?? null,
  };
};

/** Pass as the second argument of commerceApiPlugin. Missing seller routes fail closed. */
export const marketplaceCommerce: Marketplace = {
  ready: readySellers,
  names: async (db, ids) => {
    const names = new Map<number, string>();
    if (!ids.length) return names;
    const rows = await db
      .select({ id: sellers.id, name: sellers.name })
      .from(sellers)
      .where(
        and(
          isNotNull(sellers.ownerId),
          eq(sellers.status, "verified"),
          inArray(sellers.id, [...new Set(ids)]),
        ),
      );
    for (const row of rows) names.set(row.id, row.name);
    return names;
  },
  reserve: async (c, tx, orderId, sellerId, item) => {
    const [listing] = await tx
      .select({ id: listings.id })
      .from(listings)
      .innerJoin(sellers, eq(sellers.id, listings.sellerId))
      .where(
        and(
          eq(listings.productId, item.productId),
          eq(listings.sellerId, sellerId),
          eq(listings.status, "approved"),
          eq(listings.source, item.source),
          eq(listings.amount, item.amount),
          eq(listings.days, item.days),
          isNotNull(sellers.ownerId),
          eq(sellers.status, "verified"),
        ),
      )
      .for("share");
    if (!listing) throw new HTTPException(409);
    const rate = await rates(tx, sellerId);
    const bps = rate.overrideBps ?? rate.defaultBps;
    const fee = commission(item.amount, bps);
    const providers = c.get("core").payments.providers.filter(p => p.sandbox);
    const account = item.amount ? await readConnect(tx, sellerId) : null;
    const provider = item.amount
      ? providers.find(p =>
          account
            ? p.id === account.providerId && !!p.connect
            : p.type === "fake",
        )
      : null;
    if (item.amount && !provider) throw new HTTPException(409);
    await tx.insert(splits).values({
      orderId,
      sellerId,
      bps,
      fee,
      providerId: provider?.id,
      accountId: account?.accountId,
    });
  },
  destination: async (db, orderId) => {
    const [row] = await db
      .select({ split: splits, item: orders.item, revision: products.revision })
      .from(splits)
      .innerJoin(orders, eq(orders.id, splits.orderId))
      .innerJoin(sellers, eq(sellers.id, splits.sellerId))
      .innerJoin(
        listings,
        and(
          eq(listings.sellerId, splits.sellerId),
          eq(listings.status, "approved"),
        ),
      )
      .innerJoin(
        products,
        and(
          eq(products.id, listings.productId),
          eq(products.marketplaceSellerId, splits.sellerId),
        ),
      )
      .where(
        and(
          eq(splits.orderId, orderId),
          isNotNull(sellers.ownerId),
          eq(sellers.status, "verified"),
          eq(products.status, "active"),
          sql`${products.id} = (${orders.item}->>'productId')::integer`,
        ),
      );
    if (!row?.split.providerId || row.item.revision !== row.revision)
      return null;
    const { fee, providerId, accountId, sellerId } = row.split;
    if (accountId) {
      const current = await readConnect(db, sellerId);
      if (current?.accountId !== accountId || current.providerId !== providerId)
        return null;
    }
    return { accountId, providerId, fee };
  },
};
