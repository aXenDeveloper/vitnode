import { z } from "@hono/zod-openapi";
import { and, asc, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import {
  core_role_package_purchases,
  core_role_packages,
} from "@/database/role-automation";
import { PaymentError } from "@/lib/payments/errors";
import {
  isRoleStoreEnabled,
  loadBuyerState,
  rolePackageBlock,
  RoleStoreError,
  startRoleCheckout,
} from "@/lib/role-store";
import {
  ROLE_GRANT_SLOTS,
  ROLE_PURCHASE_STATUSES,
} from "@/lib/shared/role-automation";
import { loadRoleRefs } from "@/modules/admin/role-store/lib/role-refs";
import { errorSchema, json } from "@/modules/moderation/moderation.schema";

const zodRole = z.object({
  color: z.string().nullable(),
  id: z.number(),
  name: z.array(z.object({ languageCode: z.string(), name: z.string() })),
});

export const roleStoreRoute = buildRoute({
  route: {
    method: "get",
    path: "/store",
    description:
      "The role store: packages and whether the current member can buy each. `available` is false while no payment provider is configured",
    responses: {
      200: json(
        z.object({
          available: z.boolean(),
          packages: z.array(
            z.object({
              amount: z.number(),
              block: z
                .enum([
                  "already_has_role",
                  "extend_disabled",
                  "not_allowed",
                  "primary_grant_active",
                  "sign_in",
                ])
                .nullable(),
              currency: z.string(),
              description: z.string().nullable(),
              durationDays: z.number(),
              /** The member holds this role for a while already; buying adds time. */
              extends: z.boolean(),
              id: z.number(),
              role: zodRole,
              slot: z.enum(ROLE_GRANT_SLOTS),
            }),
          ),
        }),
        "Role store",
      ),
    },
  },
  handler: async c => {
    if (!isRoleStoreEnabled(c)) {
      return c.json({ available: false, packages: [] }, 200);
    }
    const rows = await c
      .get("db")
      .select()
      .from(core_role_packages)
      .where(eq(core_role_packages.enabled, true))
      .orderBy(asc(core_role_packages.position), asc(core_role_packages.id));
    const user = c.get("user");
    const buyer = user ? await loadBuyerState(c, user.id) : null;
    const roleRef = await loadRoleRefs(
      c,
      rows.map(row => row.roleId),
    );

    return c.json(
      {
        available: true,
        packages: rows.map(row => ({
          amount: row.amount,
          block: buyer ? rolePackageBlock({ pkg: row, ...buyer }) : "sign_in",
          currency: row.currency,
          description: row.description,
          durationDays: row.durationDays,
          extends:
            buyer?.runningGrants.some(grant => grant.roleId === row.roleId) ??
            false,
          id: row.id,
          role: roleRef(row.roleId),
          slot: row.slot,
        })),
      },
      200,
    );
  },
});

export const roleCheckoutRoute = buildRoute({
  route: {
    method: "post",
    path: "/store/{id}/checkout",
    description:
      "Start (or resume) paying for a role store package. The price comes from the server; send the browser to `redirectUrl`",
    request: {
      params: z.object({
        id: z.coerce.number().int().positive().openapi({ example: 1 }),
      }),
    },
    responses: {
      200: json(
        z.object({ purchaseId: z.string(), redirectUrl: z.string() }),
        "Checkout started",
      ),
      400: json(errorSchema, "The provider refused the amount or currency"),
      401: { description: "Not signed in" },
      403: json(errorSchema, "Your roles may not buy this package"),
      404: json(errorSchema, "Package not found"),
      409: json(
        errorSchema,
        "Payments are off, the role is already held, or a payment is in progress",
      ),
      502: json(errorSchema, "The provider refused the checkout"),
      503: json(errorSchema, "The provider is unavailable; try again"),
    },
  },
  handler: async c => {
    const user = c.get("user");
    if (!user) throw new HTTPException(401, { message: "Unauthorized" });
    const { id } = c.req.valid("param");

    try {
      return c.json(
        await startRoleCheckout(c, { packageId: id, userId: user.id }),
        200,
      );
    } catch (error) {
      if (error instanceof RoleStoreError) {
        return c.json({ error: error.code }, error.status);
      }
      if (error instanceof PaymentError) {
        switch (error.status) {
          case 400:
          case 404:
          case 409:
          case 502:
          case 503:
            return c.json({ error: error.code }, error.status);
        }
      }
      throw error;
    }
  },
});

export const rolePurchaseStatusRoute = buildRoute({
  route: {
    method: "get",
    path: "/store/purchases/{id}",
    description:
      "One of the current member's purchases, for the page the provider returns to",
    request: {
      params: z.object({ id: z.uuid() }),
    },
    responses: {
      200: json(
        z.object({
          fulfilled: z.boolean(),
          status: z.enum(ROLE_PURCHASE_STATUSES),
        }),
        "Purchase status",
      ),
      401: { description: "Not signed in" },
      404: json(errorSchema, "Purchase not found"),
    },
  },
  handler: async c => {
    const user = c.get("user");
    if (!user) throw new HTTPException(401, { message: "Unauthorized" });
    const { id } = c.req.valid("param");
    const [row] = await c
      .get("db")
      .select({
        fulfilledAt: core_role_package_purchases.fulfilledAt,
        status: core_role_package_purchases.status,
      })
      .from(core_role_package_purchases)
      .where(
        and(
          eq(core_role_package_purchases.id, id),
          eq(core_role_package_purchases.userId, user.id),
        ),
      )
      .limit(1);
    if (!row) return c.json({ error: "not_found" }, 404);

    return c.json(
      { fulfilled: row.fulfilledAt !== null, status: row.status },
      200,
    );
  },
});
