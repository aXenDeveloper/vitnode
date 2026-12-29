import { z } from "@hono/zod-openapi";
import { core_role_settings as settings } from "@vitnode/api/database/role-settings";
import { core_roles as roles } from "@vitnode/api/database/roles";
import { isStaffRoleCondition } from "@vitnode/api/models/role-grants";
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  isNull,
  or,
  sql,
} from "drizzle-orm";

import type { Handler } from "./registry";

import { commerce_products as products } from "../database/catalog";
import { manifest } from "../manifest.gen";
import {
  fold,
  pageNumber,
  pageSize,
  prices,
  publicTerms,
  sorts,
} from "../storefront";
import { buildRoute } from "./builders";
import { ok, sandbox } from "./common";
import { readStore } from "./settings";

const query = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.string().max(100).optional(),
  price: z.enum(prices).optional(),
  sort: z.enum(sorts).optional(),
  page: z
    .string()
    .regex(/^\d{1,6}$/)
    .optional(),
  id: z
    .string()
    .regex(/^[1-9]\d{0,8}$/)
    .optional(),
});

const listing = z.object({
  name: z.string(),
  enabled: z.boolean(),
  categories: z.array(z.string()),
  total: z.int(),
  items: z.array(
    z.object({
      id: z.int(),
      name: z.string(),
      category: z.string(),
      currency: z.string(),
      terms: z.array(
        z.object({
          name: z.string(),
          days: z.int(),
          amount: z.int(),
          summary: z.string(),
        }),
      ),
    }),
  ),
});

/** Anonymous discovery. Checkout still checks the individual buyer. */
export const storefrontRoute = (handlers: Handler[]) =>
  buildRoute({
    route: {
      method: "get",
      path: "/catalog",
      request: { query },
      responses: ok(listing),
    },
    handler: async c => {
      c.header("Cache-Control", "private, no-store");
      const db = c.get("db");
      const filters = c.req.valid("query");
      const store = await readStore(db);
      const name = store?.name ?? "";
      if (!store?.enabled)
        return c.json(
          { name, enabled: false, categories: [], total: 0, items: [] },
          200,
        );

      const paid = sandbox(c).length > 0;
      const availableRole = db
        .select({ id: settings.roleId })
        .from(settings)
        .innerJoin(roles, eq(roles.id, settings.roleId))
        .where(
          and(
            eq(settings.pluginId, manifest.id),
            eq(settings.key, "sales.enabled"),
            sql`${settings.value} = 'true'::jsonb`,
            eq(roles.default, false),
            eq(roles.guest, false),
            sql`not ${isStaffRoleCondition(settings.roleId)}`,
            sql`${products.source} = 'core:role:' || ${settings.roleId}::text`,
          ),
        );
      const lowest = sql<number>`(
        select min((term->>'amount')::int)
        from jsonb_array_elements(${products.variants}) as term
        where term->>'amount' is not null
          and (${paid}::boolean or (term->>'amount')::int = 0)
      )`;
      const visible = and(
        eq(products.storeId, 1),
        isNull(products.marketplaceSellerId),
        eq(products.status, "active"),
        or(
          exists(availableRole),
          ...handlers.flatMap(h =>
            h.version === 1 && h.publicListing
              ? [h.publicListing(products.source)]
              : [],
          ),
        ),
        sql`${lowest} is not null`,
      );
      const text = fold(filters.q ?? "");
      const category = filters.category;
      const where = and(
        visible,
        filters.id ? eq(products.id, Number(filters.id)) : undefined,
        category ? eq(products.category, category) : undefined,
        filters.price === "freeOnly" ? sql`${lowest} = 0` : undefined,
        filters.price === "paidOnly" ? sql`${lowest} > 0` : undefined,
        text
          ? sql`strpos(translate(lower(${products.name} || ' ' || ${products.category}),
              'ąćęłńóśźżĄĆĘŁŃÓŚŹŻ', 'acelnoszzacelnoszz'), ${text}) > 0`
          : undefined,
      );
      const order =
        filters.sort === "name"
          ? [asc(products.name)]
          : filters.sort === "price"
            ? [asc(products.currency), asc(lowest)]
            : [];
      const [rows, totals, categories] = await Promise.all([
        db
          .select()
          .from(products)
          .where(where)
          .orderBy(...order, desc(products.id))
          .limit(pageSize)
          .offset((pageNumber(filters.page) - 1) * pageSize),
        db.select({ total: count() }).from(products).where(where),
        db
          .selectDistinct({ name: products.category })
          .from(products)
          .where(visible)
          .orderBy(asc(products.category)),
      ]);
      return c.json(
        {
          name,
          enabled: true,
          categories: categories.map(row => row.name),
          total: totals[0]?.total ?? 0,
          items: rows.map(row => ({
            id: row.id,
            name: row.name,
            category: row.category,
            currency: row.currency,
            terms: publicTerms(row, paid),
          })),
        },
        200,
      );
    },
  });
