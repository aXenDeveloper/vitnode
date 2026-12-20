import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";

import type { RouteValidationHook } from "../../../lib/route";
import type { ContentPermission } from "../../registry";
import type {
  AnyContentContainerDefinition,
  ContentContainerCreateInput,
  ContentContainerMoveInput,
  ContentContainerRecord,
  ContentContainerUpdateInput,
} from "../types";
import type { ContentContainerUsageCheck } from "./service";

import { checkStaffPermission } from "../../../lib/check-staff-permission";
import { buildRoute } from "../../../lib/route";
import { storageUrlOf } from "../../../lib/storage-url";
import { StorageImageUnprocessableError } from "../../../models/storage";
import { buildContentAccessAdminRoutes } from "../../access/server/admin-routes";
import { CONTENT_PERMISSIONS } from "../../const";
import { contentDefinitionOf } from "../../server/model";
import { assertContentHardDeleteAllowed } from "../../server/trash/admin-routes";
import {
  CONTENT_CONTAINER_ERROR_CODES,
  CONTENT_CONTAINER_ICON_UPLOAD_ERROR_CODES,
} from "../const";
import { ContentContainerError } from "../errors";
import {
  CONTENT_CONTAINER_ICON_MIME_TYPES,
  serializeContentContainerIcon,
} from "../icon";
import {
  zodContentContainerPolicyOverrides,
  zodEffectiveContentContainerPolicy,
} from "../policies";
import { contentContainerAdminStaffPermission } from "../registry";
import {
  contentContainerIconFieldNames,
  contentContainerIconFileMetadata,
  contentContainerIconFolder,
} from "./icons";
import {
  contentContainerInputRefusal,
  contentContainerReferencingModels,
  createContentContainerService,
} from "./service";

/** The error body the container admin routes answer with. */
export const zodContentContainerError = z.object({
  code: z.enum(CONTENT_CONTAINER_ERROR_CODES),
  message: z.string(),
});

const containerError = (error: unknown): never => {
  if (error instanceof ContentContainerError) {
    throw new HTTPException(error.status, {
      res: Response.json(
        { code: error.code, message: error.detail },
        { status: error.status },
      ),
    });
  }

  throw error;
};

const validationHook: RouteValidationHook = (result, c) => {
  if (result.success) return undefined;

  return c.json(contentContainerInputRefusal(result.error), 400);
};

const zodPolicySource = z.union([
  z.object({ containerId: z.number(), kind: z.literal("container") }),
  z.object({ kind: z.enum(["contentType", "default", "fallback"]) }),
]);

export const zodContentContainerPolicyReport = z.object({
  contentTypes: z.array(
    z.object({
      contentTypeId: z.string(),
      effective: zodEffectiveContentContainerPolicy,
      inherited: zodEffectiveContentContainerPolicy,
      pluginId: z.string(),
      sources: z.record(z.string(), zodPolicySource),
    }),
  ),
  id: z.number(),
  overrides: zodContentContainerPolicyOverrides,
});

const zodContentContainerUsage = z.object({
  contentTypeId: z.string(),
  count: z.number().int().nonnegative(),
  pluginId: z.string(),
});

const zodContainerDeleteBody = z.object({
  content: z
    .discriminatedUnion("action", [
      z.object({ action: z.literal("delete") }),
      z.object({
        action: z.literal("move"),
        targetId: z.number().int().positive(),
      }),
    ])
    .optional(),
});

const idParams = z.object({
  id: z.coerce.number().int().positive(),
});

const errorResponse = (description: string) => ({
  content: { "application/json": { schema: zodContentContainerError } },
  description,
});

/**
 * The AdminCP routes of one content container type, mounted by
 * `buildContentAdminModule`; plugins do not call this directly.
 */
export const buildContentContainerAdminRoutes = <
  TDefinition extends AnyContentContainerDefinition,
  P extends string,
>(
  definition: TDefinition,
  { pluginId, usage }: { pluginId: P; usage?: ContentContainerUsageCheck },
) => {
  const staffPermission = (permission: ContentPermission) =>
    contentContainerAdminStaffPermission(pluginId, definition, permission);
  const schemas = definition.schemas as unknown as {
    create: z.ZodType<ContentContainerCreateInput<TDefinition>>;
    move: z.ZodType<ContentContainerMoveInput>;
    record: z.ZodType<ContentContainerRecord<TDefinition>>;
    update: z.ZodType<ContentContainerUpdateInput<TDefinition>>;
  };
  const service = (c: Context) =>
    createContentContainerService(c, { definition, pluginId, usage });

  const list = buildRoute({
    pluginId,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.view),
    route: {
      method: "get",
      path: "/",
      description: `List every container of ${definition.id}, in tree order (Admin only)`,
      responses: {
        200: {
          content: {
            "application/json": {
              schema: z.object({ items: z.array(schemas.record) }),
            },
          },
          description: "Every container, each parent followed by its subtree",
        },
        403: { description: "Access Denied" },
      },
    },
    handler: async c => c.json({ items: await service(c).list() }, 200),
  });

  const create = buildRoute({
    pluginId,
    hook: validationHook,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.create),
    route: {
      method: "post",
      path: "/",
      description: `Create a container in ${definition.id} (Admin only)`,
      request: {
        body: {
          required: true,
          content: { "application/json": { schema: schemas.create } },
        },
      },
      responses: {
        201: {
          content: { "application/json": { schema: schemas.record } },
          description: "Container created",
        },
        400: errorResponse("The tree rules or the definition refuse it"),
        403: { description: "Access Denied" },
        409: errorResponse("The slug is taken, or the collection is full"),
      },
    },
    handler: async c => {
      try {
        return c.json(await service(c).create(c.req.valid("json")), 201);
      } catch (error) {
        return containerError(error);
      }
    },
  });

  const update = buildRoute({
    pluginId,
    hook: validationHook,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.edit),
    route: {
      method: "patch",
      path: "/{id}",
      description: `Update a container's name, slug or values in ${definition.id} (Admin only)`,
      request: {
        params: idParams,
        body: {
          required: true,
          content: { "application/json": { schema: schemas.update } },
        },
      },
      responses: {
        200: {
          content: { "application/json": { schema: schemas.record } },
          description: "Container updated",
        },
        400: errorResponse("The values do not match the definition"),
        403: { description: "Access Denied" },
        404: errorResponse("No such container in this collection"),
        409: errorResponse("The slug is taken"),
      },
    },
    handler: async c => {
      try {
        const { id } = c.req.valid("param");

        return c.json(await service(c).update(id, c.req.valid("json")), 200);
      } catch (error) {
        return containerError(error);
      }
    },
  });

  const move = buildRoute({
    pluginId,
    hook: validationHook,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.edit),
    route: {
      method: "post",
      path: "/{id}/move",
      description: `Move a container to another parent, another position among its siblings, or both, in ${definition.id} (Admin only)`,
      request: {
        params: idParams,
        body: {
          required: true,
          content: { "application/json": { schema: schemas.move } },
        },
      },
      responses: {
        200: {
          content: { "application/json": { schema: schemas.record } },
          description: "Container moved",
        },
        400: errorResponse(
          "A cycle, a missing parent, a position out of range or too deep",
        ),
        403: { description: "Access Denied" },
        404: errorResponse("No such container in this collection"),
      },
    },
    handler: async c => {
      try {
        const { id } = c.req.valid("param");

        return c.json(await service(c).move(id, c.req.valid("json")), 200);
      } catch (error) {
        return containerError(error);
      }
    },
  });

  const usageRoute = buildRoute({
    pluginId,
    hook: validationHook,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.view),
    route: {
      method: "get",
      path: "/{id}/usage",
      description: `Count the records filed directly in a container of ${definition.id}, per content type (Admin only)`,
      request: { params: idParams },
      responses: {
        200: {
          content: {
            "application/json": {
              schema: z.object({ items: z.array(zodContentContainerUsage) }),
            },
          },
          description: "Only content types with at least one record",
        },
        403: { description: "Access Denied" },
        404: errorResponse("No such container in this collection"),
      },
    },
    handler: async c => {
      try {
        const { id } = c.req.valid("param");

        return c.json({ items: await service(c).usage(id) }, 200);
      } catch (error) {
        return containerError(error);
      }
    },
  });

  const remove = buildRoute({
    pluginId,
    hook: validationHook,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.delete),
    route: {
      method: "delete",
      path: "/{id}",
      description: `Delete a container without children from ${definition.id}. One that holds content needs \`content\`: move it to another container (needs edit permission on each content type) or delete it with the container (needs delete permission) (Admin only)`,
      request: {
        params: idParams,
        body: {
          required: false,
          content: { "application/json": { schema: zodContainerDeleteBody } },
        },
      },
      responses: {
        204: { description: "Container deleted" },
        400: errorResponse("The move target is not another container here"),
        403: { description: "Access Denied" },
        404: errorResponse("No such container in this collection"),
        409: errorResponse("The container still has children or content"),
      },
    },
    handler: async c => {
      const { id } = c.req.valid("param");
      // Optional, so a plain `DELETE` with no body still deletes an empty
      // container.
      const body = zodContainerDeleteBody.safeParse(
        await c.req.json().catch(() => ({})),
      );
      if (!body.success) {
        return c.json(contentContainerInputRefusal(body.error), 400);
      }
      const { content } = body.data;

      if (content) {
        const permission =
          content.action === "move"
            ? CONTENT_PERMISSIONS.edit
            : CONTENT_PERMISSIONS.delete;
        const allowed = await Promise.all(
          contentContainerReferencingModels(c, definition.id).map(
            async entry =>
              await checkStaffPermission(c, {
                module: contentDefinitionOf(entry.model).permissionModule,
                permission,
                plugin: entry.pluginId,
                type: "admin",
              }),
          ),
        );
        if (!allowed.every(Boolean)) {
          throw new HTTPException(403, { message: "Access Denied" });
        }
        // Deleting a Recycle Bin type's records for good is a purge.
        if (content.action === "delete") {
          for (const entry of contentContainerReferencingModels(
            c,
            definition.id,
          )) {
            await assertContentHardDeleteAllowed(
              c,
              contentDefinitionOf(entry.model),
              entry.pluginId,
            );
          }
        }
      }

      try {
        await service(c).delete(id, { content });

        return c.body(null, 204);
      } catch (error) {
        return containerError(error);
      }
    },
  });

  const iconFields = contentContainerIconFieldNames(definition);
  const uploadForm = z.object({
    file: z.instanceof(File).openapi({ format: "binary", type: "string" }),
  });
  const zodIconUpload = z.object({ url: z.string(), value: z.string() });
  const iconMimeTypes: ReadonlySet<string> = new Set(
    CONTENT_CONTAINER_ICON_MIME_TYPES,
  );
  const zodUploadRefusal = z.object({
    code: z.enum(CONTENT_CONTAINER_ICON_UPLOAD_ERROR_CODES),
    message: z.string(),
  });

  const uploadIcon = buildRoute({
    pluginId,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.view),
    route: {
      method: "post",
      path: "/uploads/{field}",
      description: `Upload an image for one icon field of ${definition.id} (Admin only)`,
      request: {
        params: z.object({ field: z.string() }),
        body: {
          required: true,
          content: { "multipart/form-data": { schema: uploadForm } },
        },
      },
      responses: {
        200: {
          content: { "application/json": { schema: zodIconUpload } },
          description: "Image stored; `value` is what the icon field saves",
        },
        400: {
          content: { "application/json": { schema: zodUploadRefusal } },
          description: "Not an icon field, or the image breaks its rules",
        },
        403: {
          content: { "application/json": { schema: zodUploadRefusal } },
          description: "Not allowed to create or edit containers",
        },
        500: {
          content: { "application/json": { schema: zodUploadRefusal } },
          description: "The install cannot store files",
        },
      },
    },
    handler: async c => {
      const field = c.req.param("field");
      const fieldValue = definition.fields[field];
      if (fieldValue?.kind !== "icon") {
        return c.json(
          {
            code: "notIconField" as const,
            message: `"${field}" is not an icon field of this collection.`,
          },
          400,
        );
      }

      const allowed = await Promise.all(
        [CONTENT_PERMISSIONS.create, CONTENT_PERMISSIONS.edit].map(
          async permission =>
            await checkStaffPermission(c, {
              module: definition.admin.permissionModule,
              permission,
              plugin: pluginId,
              type: "admin",
            }),
        ),
      );
      if (!allowed.some(Boolean)) {
        return c.json(
          {
            code: "forbidden" as const,
            message: "You do not have permission to upload icons here.",
          },
          403,
        );
      }

      const { file } = uploadForm.parse(await c.req.parseBody());
      if (!iconMimeTypes.has(file.type)) {
        return c.json(
          {
            code: "wrongType" as const,
            message: `"${file.type || "unknown"}" is not an accepted icon image type.`,
          },
          400,
        );
      }
      if (file.size > fieldValue.maxBytes) {
        return c.json(
          {
            code: "tooLarge" as const,
            message: `The icon image is larger than ${String(fieldValue.maxBytes)} bytes.`,
          },
          400,
        );
      }

      try {
        const stored = await c.get("storage").upload({
          allowedMimeTypes: [...CONTENT_CONTAINER_ICON_MIME_TYPES],
          file,
          folder: contentContainerIconFolder({ definition, pluginId }),
          maxBytes: fieldValue.maxBytes,
          metadata: contentContainerIconFileMetadata(definition, field),
          visibility: "public",
        });

        const url = storageUrlOf(c, stored.key) ?? stored.url;

        return c.json(
          {
            url,
            value: serializeContentContainerIcon({ type: "image", value: url }),
          },
          200,
        );
      } catch (error) {
        if (!(error instanceof HTTPException)) throw error;

        if (error.status !== 400) {
          return c.json(
            { code: "storageUnavailable" as const, message: error.message },
            500,
          );
        }

        return c.json(
          {
            code:
              error instanceof StorageImageUnprocessableError
                ? ("unprocessable" as const)
                : ("invalidFile" as const),
            message: error.message,
          },
          400,
        );
      }
    },
  });

  const uploads = iconFields.length > 0 ? [uploadIcon] : [];

  const access = definition.access.enabled
    ? buildContentAccessAdminRoutes({
        familyId: definition.id,
        permissions: {
          edit: staffPermission(CONTENT_PERMISSIONS.edit),
          view: staffPermission(CONTENT_PERMISSIONS.view),
        },
        pluginId,
      })
    : [];

  if (!definition.policies.enabled) {
    return [
      list,
      create,
      update,
      move,
      usageRoute,
      remove,
      ...uploads,
      ...access,
    ];
  }

  const policies = buildRoute({
    pluginId,
    hook: validationHook,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.view),
    route: {
      method: "get",
      path: "/{id}/policies",
      description: `Read a container's publishing policies in ${definition.id}: its own overrides and what applies to each content type (Admin only)`,
      request: { params: idParams },
      responses: {
        200: {
          content: {
            "application/json": { schema: zodContentContainerPolicyReport },
          },
          description: "Overrides and effective policies",
        },
        403: { description: "Access Denied" },
        404: errorResponse("No such container in this collection"),
      },
    },
    handler: async c => {
      try {
        const { id } = c.req.valid("param");

        return c.json(await service(c).policies(id), 200);
      } catch (error) {
        return containerError(error);
      }
    },
  });

  const updatePolicies = buildRoute({
    pluginId,
    hook: validationHook,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.edit),
    route: {
      method: "put",
      path: "/{id}/policies",
      description: `Replace a container's publishing policy overrides in ${definition.id}. A key left out inherits from the parent container and the definition (Admin only)`,
      request: {
        params: idParams,
        body: {
          required: true,
          content: {
            "application/json": {
              schema: z.object({
                overrides: zodContentContainerPolicyOverrides,
              }),
            },
          },
        },
      },
      responses: {
        200: {
          content: {
            "application/json": { schema: zodContentContainerPolicyReport },
          },
          description: "Overrides saved",
        },
        400: errorResponse("An unknown content type or an invalid value"),
        403: { description: "Access Denied" },
        404: errorResponse("No such container in this collection"),
      },
    },
    handler: async c => {
      try {
        const { id } = c.req.valid("param");
        const { overrides } = c.req.valid("json");

        return c.json(await service(c).updatePolicies(id, overrides), 200);
      } catch (error) {
        return containerError(error);
      }
    },
  });

  return [
    list,
    create,
    update,
    move,
    usageRoute,
    remove,
    policies,
    updatePolicies,
    ...uploads,
    ...access,
  ];
};
