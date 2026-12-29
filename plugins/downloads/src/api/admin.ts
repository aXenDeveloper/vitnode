import { z } from "@hono/zod-openapi";
import { core_users } from "@vitnode/api/database/users";
import { and, eq, isNull } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { CommerceOffers, Ctx, Db } from "./common";

import { editions, grants, releases, resources } from "../database/downloads";
import {
  editionInput,
  grantInput,
  grantView,
  id,
  maxUploadBytes,
  releaseFields,
  resourceInput,
  resourceView,
} from "../schemas";
import { staffPermissions } from "../staff-permissions";
import { buildRoute } from "./builders";
import { asAdmin, body, ok, written } from "./common";
import { issueGrant, revokeGrant } from "./grants";
import { isPackage } from "./policy";
import { readResources } from "./read";

const adminStaffPermission = staffPermissions.admin.resources.canManage;
const releaseInput = releaseFields.extend({
  file: z.instanceof(File).openapi({ type: "string", format: "binary" }),
});

const requireEdition = async (db: Db, editionId: number) => {
  const [edition] = await db
    .select({ id: editions.id })
    .from(editions)
    .where(eq(editions.id, editionId));
  if (!edition) throw new HTTPException(404);
};

const publish = async (c: Ctx, input: z.infer<typeof releaseInput>) => {
  const { file, version, changelog } = input;
  const editionId = Number(input.editionId);
  if (!c.get("admin")) throw new HTTPException(403);
  if (file.size > maxUploadBytes || !(await isPackage(file)))
    throw new HTTPException(400);
  await requireEdition(c.get("db"), editionId);
  const storage = c.get("storage");
  const stored = await storage.upload({
    file,
    folder: "downloads",
    visibility: "private",
    keepFormat: true,
    maxBytes: maxUploadBytes,
    allowedMimeTypes: [
      "application/pdf",
      "application/zip",
      "application/x-zip-compressed",
    ],
    // No uploader ownership. The only member route is the grant-checked download.
    userId: null,
    metadata: { editionId, version },
  });
  try {
    return await asAdmin(c, "release.published", async tx => {
      const [row] = await tx
        .insert(releases)
        .values({ editionId, fileId: stored.id, version, changelog })
        .onConflictDoNothing()
        .returning();
      if (!row) throw new HTTPException(409);
      return row.id;
    });
  } catch (error) {
    // A committed release's FK prevents deleting a referenced object.
    await storage.deleteFile(stored.id).catch(() => undefined);
    throw error;
  }
};

export const adminRoutes = (commerce?: CommerceOffers) =>
  [
    buildRoute({
      adminStaffPermission,
      route: {
        method: "get",
        path: "/",
        responses: ok(
          z.object({
            items: z.array(resourceView),
            grants: z.array(grantView),
            commerce: z.boolean(),
          }),
        ),
      },
      handler: async c => {
        const {
          items,
          grants: licenses,
          commerce: enabled,
        } = await readResources(c, "admin", commerce);
        return c.json({ items, grants: licenses, commerce: enabled }, 200);
      },
    }),
    buildRoute({
      adminStaffPermission,
      route: {
        method: "post",
        path: "/resource",
        request: { body: body(resourceInput) },
        responses: written,
      },
      handler: async c => {
        const { id: resourceId, ...values } = c.req.valid("json");
        return c.json(
          await asAdmin(
            c,
            resourceId ? "resource.updated" : "resource.created",
            async (tx, createdBy) => {
              const [row] = resourceId
                ? await tx
                    .update(resources)
                    .set(values)
                    .where(eq(resources.id, resourceId))
                    .returning()
                : await tx
                    .insert(resources)
                    .values({ ...values, createdBy })
                    .returning();
              if (!row) throw new HTTPException(404);
              return row.id;
            },
          ),
          200,
        );
      },
    }),
    buildRoute({
      adminStaffPermission,
      route: {
        method: "post",
        path: "/edition",
        request: { body: body(editionInput) },
        responses: written,
      },
      handler: async c =>
        c.json(
          await asAdmin(c, "edition.created", async tx => {
            const data = c.req.valid("json");
            const [resource] = await tx
              .select({ id: resources.id })
              .from(resources)
              .where(eq(resources.id, data.resourceId));
            if (!resource) throw new HTTPException(404);
            const [row] = await tx
              .insert(editions)
              .values(data)
              .onConflictDoNothing()
              .returning();
            if (!row) throw new HTTPException(409);
            return row.id;
          }),
          200,
        ),
    }),
    buildRoute({
      adminStaffPermission,
      route: {
        method: "post",
        path: "/release",
        request: {
          body: {
            required: true,
            content: { "multipart/form-data": { schema: releaseInput } },
          },
        },
        responses: written,
      },
      handler: async c => c.json(await publish(c, c.req.valid("form")), 200),
    }),
    buildRoute({
      adminStaffPermission,
      route: {
        method: "post",
        path: "/withdraw",
        request: { body: body(z.object({ releaseId: id })) },
        responses: written,
      },
      handler: async c =>
        c.json(
          await asAdmin(c, "release.withdrawn", async tx => {
            const [row] = await tx
              .update(releases)
              .set({ withdrawnAt: new Date() })
              .where(
                and(
                  eq(releases.id, c.req.valid("json").releaseId),
                  isNull(releases.withdrawnAt),
                ),
              )
              .returning();
            if (!row) throw new HTTPException(404);
            return row.id;
          }),
          200,
        ),
    }),
    buildRoute({
      adminStaffPermission,
      route: {
        method: "post",
        path: "/grant",
        request: { body: body(grantInput) },
        responses: written,
      },
      handler: async c =>
        c.json(
          await asAdmin(c, "grant.created", async tx => {
            const {
              editionId,
              userId,
              activationLimit,
              days,
              downloadDays,
              updateDays,
            } = c.req.valid("json");
            await requireEdition(tx, editionId);
            const [user] = await tx
              .select({ id: core_users.id })
              .from(core_users)
              .where(eq(core_users.id, userId))
              .for("key share");
            if (!user) throw new HTTPException(404);
            const grant = await issueGrant(tx, {
              editionId,
              userId,
              activationLimit,
              source: "manual:" + crypto.randomUUID(),
              useDays: days,
              downloadDays: downloadDays ?? days,
              updateDays: updateDays ?? days,
            });
            return grant.id;
          }),
          200,
        ),
    }),
    buildRoute({
      adminStaffPermission,
      route: {
        method: "post",
        path: "/revoke",
        request: { body: body(z.object({ grantId: id })) },
        responses: written,
      },
      handler: async c =>
        c.json(
          await asAdmin(c, "grant.revoked", async tx => {
            const [row] = await tx
              .select({ source: grants.source })
              .from(grants)
              .where(eq(grants.id, c.req.valid("json").grantId));
            if (!row) throw new HTTPException(404);
            if (!row.source.startsWith("manual:")) throw new HTTPException(409);
            const grant = await revokeGrant(tx, row.source);
            if (!grant) throw new HTTPException(409);
            return grant.id;
          }),
          200,
        ),
    }),
  ] as const;
