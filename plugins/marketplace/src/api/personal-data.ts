import { definePersonalData } from "@vitnode/api/lib/personal-data";
import { lockStore } from "@vitnode/commerce/api/catalog";
import { eq, sql } from "drizzle-orm";

import { connectAccounts } from "../database/connect";
import { payouts } from "../database/finance";
import { members, sellers } from "../database/sellers";
import { setSellerVisibility } from "./offers";

export const marketplacePersonalData = definePersonalData({
  export: async ({ c, userId }) => {
    const db = c.get("db");
    const [profiles, teams, requests] = await Promise.all([
      db.select().from(sellers).where(eq(sellers.ownerId, userId)),
      db.select().from(members).where(eq(members.userId, userId)),
      db
        .select({
          id: payouts.id,
          sellerId: payouts.sellerId,
          currency: payouts.currency,
          amount: payouts.amount,
          status: payouts.status,
          created: payouts.createdAt,
        })
        .from(payouts)
        .where(eq(payouts.requestedBy, userId)),
    ]);
    return { profiles, teams, requests };
  },
  erase: async ({ tx, userId }) => {
    const [owned] = await tx
      .select({ id: sellers.id })
      .from(sellers)
      .where(eq(sellers.ownerId, userId));
    if (!owned) return;
    // Keep the lock order shared by checkout, moderation and product revisions.
    const store = await lockStore(tx);
    const [removed] = await tx
      .update(sellers)
      .set({
        ownerId: null,
        status: "suspended",
        name: "Deleted seller #" + String(owned.id),
        description: "",
        note: "",
        revision: sql`${sellers.revision}+1`,
      })
      .where(eq(sellers.ownerId, userId))
      .returning({ id: sellers.id });
    if (!removed) return;
    await setSellerVisibility(tx, store, removed.id, false);
    await tx.delete(members).where(eq(members.sellerId, removed.id));
    await tx
      .delete(connectAccounts)
      .where(eq(connectAccounts.sellerId, removed.id));
    // Historical splits stay intact for disputes, refunds and reconciliation.
    // Membership in other shops and payout requester links are cleared by FK actions.
  },
});
