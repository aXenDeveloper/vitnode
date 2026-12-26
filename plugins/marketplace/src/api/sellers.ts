import { z } from "@hono/zod-openapi";
import { core_users } from "@vitnode/api/database/users";
import { lockStore } from "@vitnode/commerce/api/catalog";
import { readStore } from "@vitnode/commerce/api/settings";
import { commerce_products as products } from "@vitnode/commerce/database/catalog";
import { and, asc, desc, eq, isNotNull, or, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { listings, members, sellers } from "../database/sellers";
import { staffPermissions } from "../staff-permissions";
import { buildRoute } from "./builders";
import {
  type Ctx,
  type Db,
  body,
  member,
  ok,
  sellerAccess,
  write,
  written,
} from "./common";
import { readySellers } from "./connect";
import { setSellerVisibility } from "./offers";
import {
  dashboardView,
  directoryView,
  idString,
  memberInput,
  reviewView,
  sellerInput,
  verifyInput,
} from "./seller-policy";

const directory = async (c: Ctx) => {
  const db = c.get("db");
  const [profiles, offers, store] = await Promise.all([
    db
      .select({
        id: sellers.id,
        name: sellers.name,
        description: sellers.description,
      })
      .from(sellers)
      .where(and(isNotNull(sellers.ownerId), eq(sellers.status, "verified")))
      .orderBy(asc(sellers.name)),
    db
      .select({
        id: listings.id,
        name: listings.name,
        description: listings.description,
        sellerId: listings.sellerId,
        source: listings.source,
        amount: listings.amount,
        days: listings.days,
        category: listings.category,
        currency: listings.currency,
      })
      .from(listings)
      .innerJoin(sellers, eq(sellers.id, listings.sellerId))
      .innerJoin(
        products,
        and(
          eq(products.id, listings.productId),
          eq(products.marketplaceSellerId, listings.sellerId),
          eq(products.source, listings.source),
        ),
      )
      .where(
        and(
          isNotNull(sellers.ownerId),
          eq(sellers.status, "verified"),
          eq(listings.status, "approved"),
          eq(products.status, "active"),
        ),
      )
      .orderBy(desc(listings.id)),
    readStore(db),
  ]);
  const ready = await readySellers(
    c,
    offers.filter(o => o.amount > 0).map(o => o.sellerId),
  );
  return directoryView.parse({
    sellers: profiles,
    listings: store?.enabled
      ? offers.map(o =>
          o.amount && !ready.has(o.sellerId) ? { ...o, source: null } : o,
        )
      : [],
    currency: store?.currency ?? "PLN",
    signedIn: !!c.get("user"),
  });
};

const team = async (db: Db, sellerId: number) =>
  db
    .select({
      userId: members.userId,
      name: core_users.name,
      role: members.role,
    })
    .from(members)
    .innerJoin(core_users, eq(core_users.id, members.userId))
    .where(eq(members.sellerId, sellerId))
    .orderBy(asc(core_users.name));

const dashboard = async (
  c: Ctx,
  requested: string | undefined,
  downloads: boolean,
) => {
  const userId = member(c);
  const db = c.get("db");
  const [rows, store] = await Promise.all([
    db
      .select({ seller: sellers, role: members.role })
      .from(sellers)
      .leftJoin(
        members,
        and(eq(members.sellerId, sellers.id), eq(members.userId, userId)),
      )
      .where(
        and(
          isNotNull(sellers.ownerId),
          or(eq(sellers.ownerId, userId), eq(members.userId, userId)),
        ),
      )
      .orderBy(asc(sellers.id)),
    readStore(db),
  ]);
  const profiles = rows.map(({ seller, role }) => ({
    ...seller,
    role: seller.ownerId === userId ? "owner" : role,
  }));
  const selected = requested
    ? Number(requested)
    : (profiles.find(s => s.role === "owner")?.id ?? profiles[0]?.id ?? null);
  const active = profiles.find(s => s.id === selected);
  if (requested && !active) throw new HTTPException(403);
  const [items, users] = active
    ? await Promise.all([
        db
          .select()
          .from(listings)
          .where(eq(listings.sellerId, active.id))
          .orderBy(desc(listings.id)),
        active.role === "owner" ? team(db, active.id) : [],
      ])
    : [[], []];
  return dashboardView.parse({
    sellers: profiles,
    listings: items,
    members: users,
    selected,
    downloads,
    configured: !!store,
    currency: store?.currency ?? "PLN",
  });
};

const submit = async (c: Ctx, data: z.infer<typeof sellerInput>) => {
  const ownerId = member(c);
  const { name, description, id, revision } = data;
  return write(c, "seller.submitted", async tx => {
    if (id) {
      const store = await lockStore(tx);
      const existing = await sellerAccess(tx, ownerId, id, "owner");
      if (existing.status === "suspended") throw new HTTPException(403);
      if (existing.revision !== revision) throw new HTTPException(409);
      await setSellerVisibility(tx, store, id, false);
      await tx
        .update(sellers)
        .set({
          name,
          description,
          status: "pending",
          note: "",
          revision: existing.revision + 1,
        })
        .where(eq(sellers.id, id));
      return id;
    }
    const [seller] = await tx
      .insert(sellers)
      .values({ ownerId, name, description })
      .onConflictDoNothing()
      .returning();
    if (!seller) throw new HTTPException(409);
    return seller.id;
  });
};

const setMember = async (
  c: Ctx,
  { sellerId, userId, role }: z.infer<typeof memberInput>,
) => {
  const ownerId = member(c);
  return write(
    c,
    role === "remove" ? "team.removed" : "team.assigned",
    async tx => {
      const seller = await sellerAccess(tx, ownerId, sellerId, "owner");
      if (userId === seller.ownerId) throw new HTTPException(409);
      if (role === "remove") {
        const [removed] = await tx
          .delete(members)
          .where(
            and(eq(members.sellerId, sellerId), eq(members.userId, userId)),
          )
          .returning();
        if (!removed) throw new HTTPException(404);
      } else {
        if (seller.status !== "verified") throw new HTTPException(403);
        const [user] = await tx
          .select({ id: core_users.id })
          .from(core_users)
          .where(eq(core_users.id, userId))
          .for("key share");
        if (!user) throw new HTTPException(404);
        await tx
          .insert(members)
          .values({ sellerId, userId, role })
          .onConflictDoUpdate({
            target: [members.sellerId, members.userId],
            set: { role },
          });
      }
      return sellerId;
    },
  );
};

export const sellerRoutes = (downloads: boolean) =>
  [
    buildRoute({
      route: { method: "get", path: "/", responses: ok(directoryView) },
      handler: async c => {
        c.header("Cache-Control", "private, no-store");
        return c.json(await directory(c), 200);
      },
    }),
    buildRoute({
      route: {
        method: "get",
        path: "/mine",
        request: { query: z.object({ seller: idString.optional() }) },
        responses: ok(dashboardView),
      },
      handler: async c => {
        c.header("Cache-Control", "private, no-store");
        return c.json(
          await dashboard(c, c.req.valid("query").seller, downloads),
          200,
        );
      },
    }),
    buildRoute({
      route: {
        method: "post",
        path: "/seller",
        request: { body: body(sellerInput) },
        responses: written,
      },
      handler: async c => c.json(await submit(c, c.req.valid("json")), 200),
    }),
    buildRoute({
      route: {
        method: "post",
        path: "/member",
        request: { body: body(memberInput) },
        responses: written,
      },
      handler: async c => c.json(await setMember(c, c.req.valid("json")), 200),
    }),
  ] as const;

const adminStaffPermission = staffPermissions.admin.marketplace.canManage;
export const verificationRoutes = (downloads: boolean) =>
  [
    buildRoute({
      adminStaffPermission,
      route: { method: "get", path: "/review", responses: ok(reviewView) },
      handler: async c => {
        c.header("Cache-Control", "private, no-store");
        const db = c.get("db");
        const [profiles, items, store] = await Promise.all([
          db
            .select()
            .from(sellers)
            .where(isNotNull(sellers.ownerId))
            .orderBy(desc(sellers.id)),
          db.select().from(listings).orderBy(desc(listings.id)),
          readStore(db),
        ]);
        const ownerIds = new Set(profiles.map(profile => profile.id));
        return c.json(
          reviewView.parse({
            sellers: profiles.map(s => ({ ...s, role: "owner" })),
            listings: items.filter(item => ownerIds.has(item.sellerId)),
            currency: store?.currency ?? "PLN",
            downloads,
            configured: !!store,
          }),
          200,
        );
      },
    }),
    buildRoute({
      adminStaffPermission,
      route: {
        method: "post",
        path: "/verify",
        request: { body: body(verifyInput) },
        responses: written,
      },
      handler: async c => {
        const { id, status, note, revision } = c.req.valid("json");
        return c.json(
          await write(c, "seller." + status, async tx => {
            const store = await lockStore(tx);
            const [row] = await tx
              .update(sellers)
              .set({ status, note, revision: sql`${sellers.revision}+1` })
              .where(
                and(
                  eq(sellers.id, id),
                  isNotNull(sellers.ownerId),
                  eq(sellers.revision, revision),
                ),
              )
              .returning();
            if (!row) throw new HTTPException(409);
            await setSellerVisibility(tx, store, id, status === "verified");
            return id;
          }),
          200,
        );
      },
    }),
  ] as const;
