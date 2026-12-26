import type { ConnectedAccount } from "@vitnode/api/lib/payments/provider";

import { z } from "@hono/zod-openapi";
import { CONFIG } from "@vitnode/api/lib/config";
import { eq, inArray } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { connectAccounts } from "../database/connect";
import { buildRoute } from "./builders";
import {
  body,
  type Ctx,
  type Db,
  member,
  ok,
  sellerAccess,
  write,
} from "./common";
import { idString } from "./seller-policy";

const status = z.object({
  configured: z.boolean(),
  linked: z.boolean(),
  ready: z.boolean(),
  chargesEnabled: z.boolean(),
  detailsSubmitted: z.boolean(),
  payoutsEnabled: z.boolean(),
});

const accountFor = async (db: Db, sellerId: number) => {
  const [row] = await db
    .select()
    .from(connectAccounts)
    .where(eq(connectAccounts.sellerId, sellerId));
  return row;
};

const providerFor = (c: Ctx, id?: string) =>
  c
    .get("core")
    .payments.providers.find(
      p =>
        p.sandbox &&
        p.type === "stripe" &&
        p.connect &&
        (id === undefined || id === p.id),
    );

const active = (account: Omit<ConnectedAccount, "accountId">) =>
  account.detailsSubmitted &&
  account.chargesEnabled &&
  account.payoutsEnabled &&
  account.transfersActive;

/** Offers use this local snapshot. The adapter verifies the account again before charging. */
export const readConnect = async (db: Db, sellerId: number) => {
  const row = await accountFor(db, sellerId);
  return row?.accountId && active(row)
    ? { providerId: row.providerId, accountId: row.accountId }
    : null;
};

const verifiedOwner = async (db: Db, userId: number, sellerId: number) => {
  const seller = await sellerAccess(db, userId, sellerId, "owner");
  if (seller.status !== "verified") throw new HTTPException(403);
};

export const connectRoutes = [
  buildRoute({
    route: {
      method: "get",
      path: "/connect",
      request: { query: z.object({ sellerId: idString }) },
      responses: ok(status),
    },
    handler: async c => {
      const db = c.get("db");
      const sellerId = Number(c.req.valid("query").sellerId);
      await sellerAccess(db, member(c), sellerId, "finance");
      const row = await accountFor(db, sellerId);
      const configured = !!providerFor(c, row?.providerId);
      return c.json(
        {
          configured,
          linked: !!row?.accountId,
          ready: configured && !!row?.accountId && active(row),
          chargesEnabled: row?.chargesEnabled ?? false,
          detailsSubmitted: row?.detailsSubmitted ?? false,
          payoutsEnabled: row?.payoutsEnabled ?? false,
        },
        200,
      );
    },
  }),
  buildRoute({
    route: {
      method: "post",
      path: "/connect",
      request: {
        body: body(
          z
            .object({
              sellerId: z.int().min(1).max(2147483647),
              action: z.enum(["link", "refresh"]),
            })
            .strict(),
        ),
      },
      responses: ok(z.object({ url: z.string().nullable() })),
    },
    handler: async c => {
      const { sellerId, action } = c.req.valid("json");
      const userId = member(c);
      // Persist a stable creation key before calling Stripe, without holding the seller lock over the network.
      const row = await c.get("db").transaction(async tx => {
        await verifiedOwner(tx, userId, sellerId);
        const existing = await accountFor(tx, sellerId);
        if (existing) return existing;
        const provider = providerFor(c);
        if (!provider || action !== "link") throw new HTTPException(409);
        const [created] = await tx
          .insert(connectAccounts)
          .values({ sellerId, providerId: provider.id })
          .returning();
        if (!created) throw new HTTPException(409);
        return created;
      });
      const adapter = providerFor(c, row.providerId)?.connect;
      if (!adapter || (!row.accountId && action === "refresh"))
        throw new HTTPException(409);
      const account = await (
        row.accountId
          ? adapter.retrieve(row.accountId)
          : adapter.create(row.creationKey)
      ).catch(() => null);
      if (!account || (row.accountId && row.accountId !== account.accountId))
        throw new HTTPException(502);
      await write(c, "seller.connect", async tx => {
        await verifiedOwner(tx, userId, sellerId);
        const current = await accountFor(tx, sellerId);
        if (
          !current ||
          current.creationKey !== row.creationKey ||
          (current.accountId && current.accountId !== account.accountId)
        )
          throw new HTTPException(409);
        await tx
          .update(connectAccounts)
          .set({ ...account, checkedAt: new Date() })
          .where(eq(connectAccounts.sellerId, sellerId));
        return sellerId;
      });
      c.header("Cache-Control", "private, no-store");
      if (action === "refresh" || active(account))
        return c.json({ url: null }, 200);
      const page = new URL("marketplace/dashboard", CONFIG.web);
      page.searchParams.set("seller", String(sellerId));
      page.searchParams.set("tab", "finance");
      const url = await adapter
        .onboarding({
          accountId: account.accountId,
          returnUrl: page.href,
          refreshUrl: page.href,
        })
        .catch(() => null);
      if (!url || !url.startsWith("https://connect.stripe.com/"))
        throw new HTTPException(502);
      return c.json({ url }, 200);
    },
  }),
] as const;

/** Resolve seller readiness once per list. Never offer an ordinary Stripe checkout as a fallback. */
export const readySellers = async (c: Ctx, ids: number[]) => {
  const result = new Set<number>();
  const providers = c.get("core").payments.providers.filter(p => p.sandbox);
  const fake = providers.some(p => p.type === "fake");
  const distinct = [...new Set(ids)];
  for (let i = 0; i < distinct.length; i += 250) {
    const chunk = distinct.slice(i, i + 250);
    const rows = await c
      .get("db")
      .select()
      .from(connectAccounts)
      .where(inArray(connectAccounts.sellerId, chunk));
    const accounts = new Map(rows.map(a => [a.sellerId, a]));
    for (const id of chunk) {
      const row = accounts.get(id);
      if (
        row?.accountId && active(row)
          ? providers.some(p => p.id === row.providerId && !!p.connect)
          : fake
      )
        result.add(id);
    }
  }
  return result;
};
