import { z } from "@hono/zod-openapi";
import { count, eq, inArray, max } from "drizzle-orm";

import { buildRoute } from "@/builders";
import {
  core_profile_field_categories as categories,
  core_profile_fields as fields,
} from "@/database/profile-fields";
import {
  profileFieldCategoryCreatedEvent,
  profileFieldCategoryDeletedEvent,
  profileFieldCategoryReorderedEvent,
  profileFieldCategoryUpdatedEvent,
} from "@/events/profile-fields";
import { auditDiff } from "@/lib/audit/diff";
import { multiLangAuditLabel } from "@/lib/audit/labels";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import {
  PROFILE_FIELD_LIMITS,
  profileFieldCategoryInputSchema,
} from "@/lib/profile-fields/contract";
import { invalidateProfileFieldPages } from "@/lib/profile-fields/service.server";

import { hasExactIds, positionById, reorderRequest } from "../../reorder";
import {
  errorSchema,
  idParams,
  json,
  LOCK_PROFILE_FIELDS,
} from "../lib/definition-input";

const manage = coreStaffPermissions.admin.profile_fields.canManage;
const body = {
  required: true,
  content: { "application/json": { schema: profileFieldCategoryInputSchema } },
} as const;
const saved = json(z.object({ id: z.number().int() }), "Category saved");
const forbidden = { description: "Access denied" };
const missing = json(errorSchema, "Category not found");
const type = "profile_field_category";

export const createProfileFieldCategoryRoute = buildRoute({
  adminStaffPermission: manage,
  route: {
    method: "post",
    path: "/categories",
    description: "Add an empty profile field category at the end of the list.",
    request: { body },
    responses: {
      201: saved,
      403: forbidden,
      409: json(errorSchema, "Category limit reached"),
    },
  },
  handler: async c => {
    const { label } = c.req.valid("json");
    const id = await c.get("db").transaction(async tx => {
      await tx.execute(LOCK_PROFILE_FIELDS);
      const [{ total, last }] = await tx
        .select({ total: count(), last: max(categories.position) })
        .from(categories);
      if (total >= PROFILE_FIELD_LIMITS.maxCategories) return null;
      const [created] = await tx
        .insert(categories)
        .values({ label, position: (last ?? -1) + 1 })
        .returning({ id: categories.id });
      await writeAuditLog(
        c,
        {
          action: "profile_field_category.created",
          target: { type, id: created.id, label: multiLangAuditLabel(label) },
        },
        tx,
      );
      return created.id;
    });
    if (id === null) return c.json({ error: "limit_reached" }, 409);
    await c
      .get("events")
      .emit(profileFieldCategoryCreatedEvent, { categoryId: id });
    return c.json({ id }, 201);
  },
});

export const updateProfileFieldCategoryRoute = buildRoute({
  adminStaffPermission: manage,
  route: {
    method: "patch",
    path: "/categories/{id}",
    description:
      "Rename or translate a profile field category and its heading on every profile.",
    request: { body, params: idParams },
    responses: { 200: saved, 403: forbidden, 404: missing },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const { label } = c.req.valid("json");
    const updated = await c.get("db").transaction(async tx => {
      await tx.execute(LOCK_PROFILE_FIELDS);
      const [previous] = await tx
        .select({ label: categories.label })
        .from(categories)
        .where(eq(categories.id, id));
      if (!previous) return false;
      await tx.update(categories).set({ label }).where(eq(categories.id, id));
      await writeAuditLog(
        c,
        {
          action: "profile_field_category.updated",
          changes: auditDiff({ before: previous, after: { label } }),
          target: { type, id, label: multiLangAuditLabel(label) },
        },
        tx,
      );
      return true;
    });
    if (!updated) return c.json({ error: "not_found" }, 404);
    await invalidateProfileFieldPages();
    await c
      .get("events")
      .emit(profileFieldCategoryUpdatedEvent, { categoryId: id });
    return c.json({ id }, 200);
  },
});

export const reorderProfileFieldCategoriesRoute = buildRoute({
  adminStaffPermission: manage,
  route: {
    method: "put",
    path: "/categories/reorder",
    description: "Order all profile field categories, including empty ones.",
    request: reorderRequest,
    responses: {
      200: { description: "Order saved" },
      400: json(errorSchema, "Category list changed"),
      403: forbidden,
    },
  },
  handler: async c => {
    const { ids } = c.req.valid("json");
    const reordered = await c.get("db").transaction(async tx => {
      await tx.execute(LOCK_PROFILE_FIELDS);
      const current = await tx.select({ id: categories.id }).from(categories);
      if (!hasExactIds(current, ids)) return false;
      await tx
        .update(categories)
        .set({ position: positionById(categories.id, ids) })
        .where(inArray(categories.id, ids));
      await writeAuditLog(
        c,
        {
          action: "profile_field_category.reordered",
          metadata: { order: ids },
          target: { type },
        },
        tx,
      );
      return true;
    });
    if (!reordered) return c.json({ error: "mismatch" }, 400);
    await invalidateProfileFieldPages();
    await c
      .get("events")
      .emit(profileFieldCategoryReorderedEvent, { categoryIds: ids });
    return c.body(null, 200);
  },
});

export const deleteProfileFieldCategoryRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.profile_fields.canDelete,
  route: {
    method: "delete",
    path: "/categories/{id}",
    description:
      "Remove an empty category. Archived fields also prevent deletion.",
    request: { params: idParams },
    responses: {
      200: { description: "Category deleted" },
      403: forbidden,
      404: missing,
      409: json(errorSchema, "Category still contains fields"),
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const result = await c.get("db").transaction(async tx => {
      await tx.execute(LOCK_PROFILE_FIELDS);
      const [child] = await tx
        .select({ id: fields.id })
        .from(fields)
        .where(eq(fields.categoryId, id))
        .limit(1);
      if (child) return "not_empty";
      const [removed] = await tx
        .delete(categories)
        .where(eq(categories.id, id))
        .returning({ label: categories.label });
      if (!removed) return "not_found";
      await writeAuditLog(
        c,
        {
          action: "profile_field_category.deleted",
          target: { type, id, label: multiLangAuditLabel(removed.label) },
        },
        tx,
      );
      return "deleted";
    });
    if (result === "not_found") return c.json({ error: result }, 404);
    if (result === "not_empty") return c.json({ error: result }, 409);
    await c
      .get("events")
      .emit(profileFieldCategoryDeletedEvent, { categoryId: id });
    return c.body(null, 200);
  },
});
