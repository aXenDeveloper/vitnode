import type { Context } from "hono";

import { and, asc, desc, eq, inArray, isNull, lt } from "drizzle-orm";
import { randomUUID } from "node:crypto";

import type { RolePurchaseStatus } from "@/lib/shared/role-automation";
import type { EnvVitNode } from "@/middlewares/global.middleware";

import { core_payments } from "@/database/payments";
import {
  core_role_package_purchases,
  core_role_packages,
} from "@/database/role-automation";
import { core_users, core_users_role_grants } from "@/database/users";
import { rolePackagePurchasedEvent } from "@/events/roles";
import { PaymentError } from "@/lib/payments/errors";
import { ROLE_PURCHASE_REFERENCE_PREFIX } from "@/lib/shared/role-automation";
import { manifest } from "@/manifest";
import {
  isStaffRole,
  RoleGrantError,
  RoleGrantsModel,
} from "@/models/role-grants";

import { holdsRoleIds } from "./role-store-holds";

const PENDING_RECONCILE_MS = 5 * 60 * 1000;

/** The configured payment providers: the role store is on while there is one. */
export const roleStoreProviders = (c: Context) =>
  (c as Context<EnvVitNode>).get("payments").providers();

export const isRoleStoreEnabled = (c: Context): boolean =>
  roleStoreProviders(c).length > 0;

export const rolePurchaseReference = (purchaseId: string): string =>
  `${ROLE_PURCHASE_REFERENCE_PREFIX}${purchaseId}`;

export const rolePurchaseIdOf = (reference: string): null | string =>
  reference.startsWith(ROLE_PURCHASE_REFERENCE_PREFIX)
    ? reference.slice(ROLE_PURCHASE_REFERENCE_PREFIX.length)
    : null;

/** Why a member cannot buy a package right now. */
export type RolePackageBlock =
  | "already_has_role"
  | "extend_disabled"
  | "not_allowed"
  | "primary_grant_active"
  | "sign_in";

type PackageRow = typeof core_role_packages.$inferSelect;

/**
 * Decides whether a member may buy a package: allowed roles, extending, and
 * no clash with a permanent role or another temporary primary role. Pure.
 */
export const rolePackageBlock = ({
  heldRoleIds,
  pkg,
  runningGrants,
  primaryRoleId,
}: {
  heldRoleIds: number[];
  pkg: Pick<PackageRow, "allowExtend" | "buyerRoleIds" | "roleId" | "slot">;
  primaryRoleId: number;
  /** The member's running grants: role and slot. */
  runningGrants: { roleId: number; slot: "primary" | "secondary" }[];
}): null | RolePackageBlock => {
  if (
    pkg.buyerRoleIds.length > 0 &&
    !pkg.buyerRoleIds.some(id => heldRoleIds.includes(id))
  ) {
    return "not_allowed";
  }
  const running = runningGrants.find(grant => grant.roleId === pkg.roleId);
  if (running) return pkg.allowExtend ? null : "extend_disabled";
  if (heldRoleIds.includes(pkg.roleId) || primaryRoleId === pkg.roleId) {
    return "already_has_role";
  }
  if (
    pkg.slot === "primary" &&
    runningGrants.some(grant => grant.slot === "primary")
  ) {
    return "primary_grant_active";
  }

  return null;
};

/** A member's roles and running grants, for {@link rolePackageBlock}. */
export const loadBuyerState = async (c: Context, userId: number) => {
  const db = (c as Context<EnvVitNode>).get("db");
  const [[user], heldRoleIds, runningGrants] = await Promise.all([
    db
      .select({ roleId: core_users.roleId })
      .from(core_users)
      .where(eq(core_users.id, userId))
      .limit(1),
    holdsRoleIds(c, userId),
    db
      .select({
        roleId: core_users_role_grants.roleId,
        slot: core_users_role_grants.slot,
      })
      .from(core_users_role_grants)
      .where(
        and(
          eq(core_users_role_grants.userId, userId),
          isNull(core_users_role_grants.endedAt),
        ),
      ),
  ]);

  return {
    heldRoleIds,
    primaryRoleId: user?.roleId ?? 0,
    runningGrants,
  };
};

export type RoleStoreErrorCode =
  | "package_not_found"
  | "payments_not_configured"
  | "staff_role"
  | RolePackageBlock;

/** Thrown by {@link startRoleCheckout}; `code` is safe to send to the browser. */
export class RoleStoreError extends Error {
  constructor(code: RoleStoreErrorCode, status: 400 | 403 | 404 | 409) {
    super(code);
    this.name = "RoleStoreError";
    this.code = code;
    this.status = status;
  }

  readonly code: RoleStoreErrorCode;
  readonly status: 400 | 403 | 404 | 409;
}

/**
 * Starts (or resumes) a hosted checkout for a package. The price, role and
 * duration are copied into a purchase row first, so later edits to the package
 * never change what this member pays for.
 *
 * @throws {RoleStoreError | PaymentError}
 */
export const startRoleCheckout = async (
  c: Context,
  { packageId, userId }: { packageId: number; userId: number },
): Promise<{ purchaseId: string; redirectUrl: string }> => {
  const ctx = c as Context<EnvVitNode>;
  const providers = roleStoreProviders(c);
  if (providers.length === 0) {
    throw new RoleStoreError("payments_not_configured", 409);
  }
  const db = ctx.get("db");
  const [pkg] = await db
    .select()
    .from(core_role_packages)
    .where(
      and(
        eq(core_role_packages.id, packageId),
        eq(core_role_packages.enabled, true),
      ),
    )
    .limit(1);
  if (!pkg) throw new RoleStoreError("package_not_found", 404);
  if (await isStaffRole(db, pkg.roleId)) {
    throw new RoleStoreError("staff_role", 409);
  }

  const block = rolePackageBlock({ pkg, ...(await loadBuyerState(c, userId)) });
  if (block)
    throw new RoleStoreError(block, block === "not_allowed" ? 403 : 409);

  const providerId =
    providers.find(provider => provider.id === pkg.providerId)?.id ??
    providers[0]?.id;
  if (!providerId) throw new RoleStoreError("payments_not_configured", 409);

  // One open purchase per member and package: reuse it, so a second click
  // resumes the same checkout instead of opening another one.
  const [open] = await db
    .select({ id: core_role_package_purchases.id })
    .from(core_role_package_purchases)
    .where(
      and(
        eq(core_role_package_purchases.userId, userId),
        eq(core_role_package_purchases.packageId, pkg.id),
        eq(core_role_package_purchases.status, "pending"),
        eq(core_role_package_purchases.amount, pkg.amount),
        eq(core_role_package_purchases.durationDays, pkg.durationDays),
      ),
    )
    .orderBy(desc(core_role_package_purchases.createdAt))
    .limit(1);

  const purchaseId = open?.id ?? randomUUID();
  if (!open) {
    await db.insert(core_role_package_purchases).values({
      amount: pkg.amount,
      currency: pkg.currency,
      durationDays: pkg.durationDays,
      id: purchaseId,
      packageId: pkg.id,
      providerId,
      roleId: pkg.roleId,
      slot: pkg.slot,
      userId,
    });
  }

  const checkout = await ctx.get("payments").createCheckout({
    amount: pkg.amount,
    cancelPath: "/settings/memberships",
    currency: pkg.currency,
    description: (pkg.description ?? `Role for ${pkg.durationDays} days`).slice(
      0,
      255,
    ),
    providerId,
    reference: rolePurchaseReference(purchaseId),
    successPath: `/settings/memberships?purchase=${purchaseId}`,
    userId,
  });
  await db
    .update(core_role_package_purchases)
    .set({ paymentId: checkout.paymentId })
    .where(eq(core_role_package_purchases.id, purchaseId));

  return { purchaseId, redirectUrl: checkout.redirectUrl };
};

/**
 * Grants (or extends) the role of a paid purchase, exactly once. Safe to call
 * from the payment event and the reconcile job at the same time.
 */
export const fulfillRolePurchase = async (
  c: Context,
  purchaseId: string,
): Promise<boolean> => {
  const ctx = c as Context<EnvVitNode>;
  const db = ctx.get("db");

  const claimed = await db.transaction(async tx => {
    const [purchase] = await tx
      .select()
      .from(core_role_package_purchases)
      .where(eq(core_role_package_purchases.id, purchaseId))
      .for("update", { skipLocked: true })
      .limit(1);
    if (!purchase || purchase.fulfilledAt || !purchase.roleId) return null;
    await tx
      .update(core_role_package_purchases)
      .set({ fulfilledAt: new Date(), status: "paid" })
      .where(eq(core_role_package_purchases.id, purchaseId));

    return { ...purchase, roleId: purchase.roleId };
  });
  if (!claimed) return false;

  try {
    const result = await new RoleGrantsModel(c).grant({
      days: claimed.durationDays,
      // A paid purchase wins over another temporary primary role.
      replacePrimary: true,
      roleId: claimed.roleId,
      slot: claimed.slot,
      source: "purchase",
      sourceRef: claimed.id,
      userId: claimed.userId,
    });
    await db
      .update(core_role_package_purchases)
      .set({ grantId: result.grantId })
      .where(eq(core_role_package_purchases.id, purchaseId));
    await ctx.get("events").emit(rolePackagePurchasedEvent, {
      grantId: result.grantId,
      packageId: claimed.packageId,
      purchaseId,
      userId: claimed.userId,
    });

    return true;
  } catch (error) {
    // Paid, but the role could not be given (it is already held for good,
    // or was deleted): staff see it in the purchases list without a grant.
    await ctx
      .get("log")
      .error(
        `[role-store] Purchase ${purchaseId} is paid but its role was not granted: ${
          error instanceof RoleGrantError || error instanceof Error
            ? error.message
            : String(error)
        }`,
      );

    return false;
  }
};

const STATUS_OF_PAYMENT: Partial<Record<string, RolePurchaseStatus>> = {
  expired: "expired",
  failed: "failed",
  succeeded: "paid",
};

/** Records a final payment status on its purchase, and fulfils it when paid. */
export const applyRolePaymentStatus = async (
  c: Context,
  { paymentStatus, purchaseId }: { paymentStatus: string; purchaseId: string },
): Promise<void> => {
  const status = STATUS_OF_PAYMENT[paymentStatus];
  if (!status) return;
  if (status === "paid") {
    await fulfillRolePurchase(c, purchaseId);

    return;
  }
  await (c as Context<EnvVitNode>)
    .get("db")
    .update(core_role_package_purchases)
    .set({ status })
    .where(
      and(
        eq(core_role_package_purchases.id, purchaseId),
        eq(core_role_package_purchases.status, "pending"),
      ),
    );
};

/**
 * Catches up on payment events that were missed: reads the stored payment of
 * every purchase still pending after a few minutes. Payment events are not
 * retried, so the stored payment is the source of truth.
 */
export const reconcileRolePurchases = async (
  c: Context,
  { limit = 100 }: { limit?: number } = {},
): Promise<void> => {
  const db = (c as Context<EnvVitNode>).get("db");
  const pending = await db
    .select({ id: core_role_package_purchases.id })
    .from(core_role_package_purchases)
    .where(
      and(
        eq(core_role_package_purchases.status, "pending"),
        lt(
          core_role_package_purchases.createdAt,
          new Date(Date.now() - PENDING_RECONCILE_MS),
        ),
      ),
    )
    .orderBy(asc(core_role_package_purchases.createdAt))
    .limit(limit);
  if (pending.length === 0) return;

  const references = pending.map(row => rolePurchaseReference(row.id));
  const payments = await db
    .select({
      createdAt: core_payments.createdAt,
      reference: core_payments.reference,
      status: core_payments.status,
    })
    .from(core_payments)
    .where(
      and(
        eq(core_payments.pluginId, manifest.id),
        inArray(core_payments.reference, references),
      ),
    )
    .orderBy(desc(core_payments.createdAt));

  // A succeeded attempt wins; otherwise the newest attempt decides.
  const statusOf = new Map<string, string>();
  for (const payment of payments) {
    const current = statusOf.get(payment.reference);
    if (!current || payment.status === "succeeded") {
      statusOf.set(payment.reference, payment.status);
    }
  }
  for (const { id } of pending) {
    const paymentStatus = statusOf.get(rolePurchaseReference(id));
    if (paymentStatus)
      await applyRolePaymentStatus(c, { paymentStatus, purchaseId: id });
  }
};

export { PaymentError };
