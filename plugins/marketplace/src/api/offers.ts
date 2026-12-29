import { lockStore, recordPrices } from "@vitnode/commerce/api/catalog";
import { commerce_products as products } from "@vitnode/commerce/database/catalog";
import { and, eq, inArray, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { Db } from "./common";

import { listings } from "../database/sellers";
export type Listing = typeof listings.$inferSelect;
export type Store = Awaited<ReturnType<typeof lockStore>>;

/** Take the same first lock as the Commerce checkout and price history writers. */
export const storeForWrite = async (tx: Db) => {
  const current = await lockStore(tx);
  if (!current) throw new HTTPException(409);
  return current;
};

/** Pause the approved subset on seller suspension without touching archived listings. */
export const setSellerVisibility = async (
  tx: Db,
  store: Store | undefined,
  sellerId: number,
  visible: boolean,
) => {
  if (!store) return;
  const linked = tx
    .select({ id: listings.productId })
    .from(listings)
    .where(
      and(eq(listings.sellerId, sellerId), eq(listings.status, "approved")),
    );
  const updated = await tx
    .update(products)
    .set({
      status: visible ? "active" : "draft",
      revision: sql`${products.revision} + 1`,
    })
    .where(
      and(
        eq(products.marketplaceSellerId, sellerId),
        inArray(products.id, linked),
        eq(products.status, visible ? "draft" : "active"),
      ),
    )
    .returning();
  await recordPrices(tx, updated, store.enabled, store.channel);
};

export const archiveProduct = async (
  tx: Db,
  store: Store,
  listing: Listing,
) => {
  if (!listing.productId) return;
  const [product] = await tx
    .update(products)
    .set({ status: "archived", revision: sql`${products.revision} + 1` })
    .where(
      and(
        eq(products.id, listing.productId),
        eq(products.marketplaceSellerId, listing.sellerId),
      ),
    )
    .returning();
  if (!product) throw new HTTPException(409);
  await recordPrices(tx, [product], store.enabled, store.channel);
};

export const publishProduct = async (
  tx: Db,
  store: Store,
  listing: Listing,
  source: string,
) => {
  if (
    store.currency !== listing.currency ||
    (listing.source && listing.source !== source)
  )
    throw new HTTPException(409);
  const {
    name,
    category,
    sellerId: marketplaceSellerId,
    amount,
    days,
  } = listing;
  const data = {
    name,
    category,
    marketplaceSellerId,
    source,
    currency: store.currency,
    status: "active" as const,
    variants: [{ name: "Standard", amount, days }],
  };
  const [product] = listing.productId
    ? await tx
        .update(products)
        .set({ ...data, revision: sql`${products.revision} + 1` })
        .where(
          and(
            eq(products.id, listing.productId),
            eq(products.source, source),
            eq(products.marketplaceSellerId, marketplaceSellerId),
          ),
        )
        .returning()
    : await tx
        .insert(products)
        .values({ ...data, revision: 1 })
        .onConflictDoNothing()
        .returning();
  if (!product) throw new HTTPException(409);
  await recordPrices(tx, [product], store.enabled, store.channel);
  return product.id;
};
