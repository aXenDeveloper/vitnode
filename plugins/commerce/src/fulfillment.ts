import { and, eq, inArray } from "drizzle-orm";

import type { Ctx } from "./api/common";
import type { Marketplace } from "./api/orders";

import { sandbox } from "./api/common";
import { commerce_products as products } from "./database/catalog";
import { commerce_store as store } from "./database/store";

export type { Handler, Operation } from "./api/registry";

/**
 * Resolve a page of already-visible source references to active storefront links.
 * The seller's plugin controls resource visibility. Commerce still validates every
 * buyer, quote and provider at order time before taking payment.
 */
export const commerceOffers = async (
  c: Ctx,
  sources: string[],
  marketplace?: Marketplace,
): Promise<string[]> => {
  if (!sources.length) return [];
  const paid = sandbox(c).length > 0;
  const rows = await c
    .get("db")
    .select({
      seller: products.marketplaceSellerId,
      source: products.source,
      variants: products.variants,
    })
    .from(products)
    .innerJoin(store, eq(products.storeId, store.id))
    .where(
      and(
        eq(store.enabled, true),
        eq(products.status, "active"),
        inArray(products.source, [...new Set(sources)]),
      ),
    );
  const ready = await marketplace?.ready(
    c,
    rows.flatMap(r => (r.seller ? [r.seller] : [])),
  );
  return rows
    .filter(
      row =>
        (row.seller === null || marketplace) &&
        row.variants.some(
          v =>
            v.amount === 0 ||
            (v.amount !== null &&
              paid &&
              (row.seller === null || ready?.has(row.seller))),
        ),
    )
    .map(row => row.source);
};
