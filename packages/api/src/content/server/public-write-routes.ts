import type { Context, MiddlewareHandler } from "hono";

import { HTTPException } from "hono/http-exception";
import { ZodError } from "zod";

import type { ContentPublicWriteRejection } from "../conflicts";
import type { ContentId } from "../ids";
import type { ContentMemberScheduleRequest } from "../member-schedules";
import type { AnyContentTypeDefinition } from "../types";
import type { ContentModel } from "./model";

import { buildRoute } from "../../lib/route";
import { json } from "../../modules/openapi";
import { contentTypeName } from "../admin/labels";
import {
  zodContentConflict,
  zodContentPublicWriteRejection,
} from "../conflicts";
import {
  CONTENT_PUBLIC_WRITE_CODES,
  CONTENT_PUBLIC_WRITE_ISSUE_CODES,
} from "../const";
import { assertRelationTargetIsPublic } from "../define-public-write";
import {
  ContentPublicWriteDenied,
  ContentPublicWriteInputError,
} from "../errors";
import { CONTENT_MEMBER_SCHEDULE_CODES } from "../member-schedules";
import {
  CONTENT_TAG_ASSIGNMENT_CODES,
  ContentTagAssignmentError,
} from "../tags/server/associations";
import { ContentFilteredError } from "./filters";
import { rethrowAsHttpError } from "./http-errors";
import { ContentMemberScheduleError } from "./member-schedules";
import { resolveContentPublicWriteActor } from "./public-write-authorization";
import { createContentPublicWriteService } from "./public-write-service";
import { contentIdentifier, readJson } from "./route-helpers";

const STATUS_OF: Record<ContentPublicWriteDenied["reason"], 401 | 403 | 404> = {
  forbidden: 403,
  notFound: 404,
  unauthenticated: 401,
};

const CODE_OF: Record<
  ContentPublicWriteDenied["reason"],
  ContentPublicWriteRejection["code"]
> = {
  forbidden: CONTENT_PUBLIC_WRITE_CODES.forbidden,
  notFound: CONTENT_PUBLIC_WRITE_CODES.notFound,
  unauthenticated: CONTENT_PUBLIC_WRITE_CODES.unauthenticated,
};

const TAG_ISSUE_OF: Record<
  ContentTagAssignmentError["code"],
  ContentPublicWriteRejection["issues"][number]["code"]
> = {
  [CONTENT_TAG_ASSIGNMENT_CODES.limit]:
    CONTENT_PUBLIC_WRITE_ISSUE_CODES.tooManyTags,
  [CONTENT_TAG_ASSIGNMENT_CODES.restricted]:
    CONTENT_PUBLIC_WRITE_ISSUE_CODES.accessDenied,
  [CONTENT_TAG_ASSIGNMENT_CODES.unavailable]:
    CONTENT_PUBLIC_WRITE_ISSUE_CODES.unavailable,
};

const reject = (
  status: 400 | 401 | 403 | 404 | 422 | 503,
  body: ContentPublicWriteRejection,
): HTTPException =>
  new HTTPException(status, { res: Response.json(body, { status }) });

const issuesOf = (error: ZodError): ContentPublicWriteRejection["issues"] =>
  error.issues.flatMap((issue): ContentPublicWriteRejection["issues"] => {
    const [envelope, field] = issue.path;

    if (
      issue.code === "unrecognized_keys" &&
      envelope === "values" &&
      field === undefined
    ) {
      return issue.keys.map(key => ({
        code: CONTENT_PUBLIC_WRITE_ISSUE_CODES.notWritable,
        field: key,
        message: "This field cannot be written.",
      }));
    }

    return [
      {
        code: issue.code,
        field:
          envelope === "values" && typeof field === "string" ? field : null,
        message: issue.message,
      },
    ];
  });

const toHttpError = (
  error: unknown,
  {
    action,
    contentTypeId,
    itemId,
  }: {
    action: "create" | "update";
    contentTypeId: string;
    itemId?: ContentId;
  },
): never => {
  if (error instanceof HTTPException) throw error;

  if (error instanceof ContentPublicWriteDenied) {
    throw reject(STATUS_OF[error.reason], {
      code: CODE_OF[error.reason],
      contentTypeId,
      issues: error.issue
        ? [{ code: error.issue, field: null, message: error.message }]
        : [],
    });
  }

  // A member's publish request: the code says exactly what to fix, on the
  // `schedule` field rather than on a value.
  if (error instanceof ContentMemberScheduleError) {
    const status =
      error.code === CONTENT_MEMBER_SCHEDULE_CODES.notAllowed
        ? 403
        : error.code === CONTENT_MEMBER_SCHEDULE_CODES.runnerUnavailable
          ? 503
          : 400;
    throw reject(status, {
      code:
        status === 403
          ? CONTENT_PUBLIC_WRITE_CODES.forbidden
          : status === 503
            ? CONTENT_PUBLIC_WRITE_CODES.unavailable
            : CONTENT_PUBLIC_WRITE_CODES.invalidInput,
      contentTypeId,
      issues: [{ code: error.code, field: "schedule", message: error.message }],
    });
  }

  if (error instanceof ContentFilteredError) {
    throw reject(422, {
      code: CONTENT_PUBLIC_WRITE_CODES.filtered,
      contentTypeId,
      issues: error.issues,
    });
  }

  if (error instanceof ZodError) {
    throw reject(400, {
      code: CONTENT_PUBLIC_WRITE_CODES.invalidInput,
      contentTypeId,
      issues: issuesOf(error),
    });
  }

  if (error instanceof ContentTagAssignmentError) {
    throw reject(400, {
      code: CONTENT_PUBLIC_WRITE_CODES.invalidInput,
      contentTypeId,
      issues: [
        {
          code: TAG_ISSUE_OF[error.code],
          field: error.field,
          message: error.max === null ? error.detail : String(error.max),
        },
      ],
    });
  }

  if (error instanceof ContentPublicWriteInputError) {
    throw reject(400, {
      code: CONTENT_PUBLIC_WRITE_CODES.invalidInput,
      contentTypeId,
      issues: [
        {
          code: error.code,
          field: error.field,
          message: error.detail,
        },
      ],
    });
  }

  return rethrowAsHttpError(error, {
    action,
    contentTypeId,
    itemId,
    structured: true,
  });
};

/**
 * Answers an error thrown by `ContentPublicWriteService` the way the generated
 * public-write routes do: `401`/`403`/`404` for a refusal, `400` for invalid
 * input, `409` for a conflict and `422` for the content filters, each with a
 * `ContentPublicWriteRejection` body. For a plugin's own write route built on
 * the service. Always throws. Server-only.
 *
 * @throws An `HTTPException` carrying the response; anything it does not
 * recognise is rethrown as it was.
 */
export const throwContentPublicWriteError = (
  error: unknown,
  context: {
    action: "create" | "update";
    contentTypeId: string;
    itemId?: ContentId;
  },
): never => toHttpError(error, context);

const guard =
  (
    definition: AnyContentTypeDefinition,
    schema?: { safeParse: (value: unknown) => { error?: ZodError } },
  ): MiddlewareHandler =>
  async (c, next) => {
    if (!resolveContentPublicWriteActor(c)) {
      toHttpError(
        new ContentPublicWriteDenied({
          contentTypeId: definition.id,
          reason: "unauthenticated",
        }),
        { action: "create", contentTypeId: definition.id },
      );
    }

    if (schema) {
      let body: unknown;
      try {
        body = await c.req.json();
      } catch {
        throw reject(400, {
          code: CONTENT_PUBLIC_WRITE_CODES.invalidInput,
          contentTypeId: definition.id,
          issues: [
            {
              code: CONTENT_PUBLIC_WRITE_ISSUE_CODES.invalidJson,
              field: null,
              message: "The body must be JSON.",
            },
          ],
        });
      }

      const { error } = schema.safeParse(body);
      if (error) {
        toHttpError(error, {
          action: "create",
          contentTypeId: definition.id,
        });
      }
    }

    await next();
  };

const rejection = (description: string) =>
  json(zodContentPublicWriteRejection, description);

/**
 * Every public-write route of one content type (create, the "may I edit"
 * check, and update), whatever `publicWrite` enables. Use
 * {@link contentPublicWriteRoutes} for only the enabled ones.
 */
export const buildContentPublicWriteRoutes = <
  TDefinition extends AnyContentTypeDefinition,
  P extends string,
>(
  model: ContentModel<TDefinition>,
  { pluginId }: { pluginId: P },
) => {
  const { definition, schemas } = model;
  const name = contentTypeName(definition.id);
  const editorial = definition.editorial.enabled;
  const writeSchemas = schemas.publicWrite;

  for (const field of new Set([
    ...definition.publicWrite.create.fields,
    ...definition.publicWrite.update.fields,
  ])) {
    assertRelationTargetIsPublic(
      definition.id,
      "publicWrite",
      field,
      definition.fields[field],
      { deferred: false },
    );
  }

  const service = (c: Context) =>
    createContentPublicWriteService({ c, model, pluginId });

  const conflict = json(
    zodContentConflict,
    editorial
      ? "A unique value is taken, or the record moved since `expectedVersion`"
      : "A unique value is taken",
  );

  const create = buildRoute({
    pluginId,
    route: {
      method: "post",
      path: "/",
      description: `Create a ${name} as the signed-in user`,
      withCaptcha: definition.publicWrite.create.captcha,
      middleware: [guard(definition, writeSchemas.createBody)],
      request: {
        body: {
          content: {
            "application/json": { schema: writeSchemas.createBody },
          },
        },
      },
      responses: {
        201: json(writeSchemas.record, `${name} created`),
        400: rejection(
          "Invalid input, or a relation target that is not available",
        ),
        401: rejection("Not signed in"),
        403: rejection(
          "Not allowed to post here, or to schedule (`issues[].field` is `schedule`)",
        ),
        409: conflict,
        422: rejection(
          "Refused by the word filter or the new-member link rules",
        ),
        503: rejection(
          "A schedule was asked for, but the scheduler is not running",
        ),
      },
    },
    handler: async c => {
      try {
        const { schedule, values } = (await readJson(
          c,
          writeSchemas.createBody,
        )) as {
          schedule?: ContentMemberScheduleRequest;
          values: Parameters<ReturnType<typeof service>["create"]>[0];
        };
        const record = await service(c).create(values, { schedule });

        return c.json(record, 201);
      } catch (error) {
        return toHttpError(error, {
          action: "create",
          contentTypeId: definition.id,
        });
      }
    },
  });

  const editable = buildRoute({
    pluginId,
    route: {
      method: "get",
      path: "/{id}/edit",
      description: `Read one ${name} for editing, drafts included`,
      middleware: [guard(definition)],
      request: { params: schemas.params },
      responses: {
        200: json(
          writeSchemas.record,
          `${name} as its owner or a moderator edits it`,
        ),
        401: rejection("Not signed in"),
        403: rejection("Not the owner, and not a moderator"),
        404: rejection(`${name} not found, or not visible to you`),
      },
    },
    handler: async c => {
      const id = contentIdentifier(c, definition);

      try {
        const record = await service(c).findEditable(id);

        return c.json(record, 200, { "Cache-Control": "private, no-store" });
      } catch (error) {
        return toHttpError(error, {
          action: "update",
          contentTypeId: definition.id,
          itemId: id,
        });
      }
    },
  });

  const update = buildRoute({
    pluginId,
    route: {
      method: "patch",
      path: "/{id}",
      description: `Edit a ${name} you own, or any ${name} as a moderator`,
      middleware: [guard(definition, writeSchemas.updateBody)],
      request: {
        params: schemas.params,
        body: {
          content: {
            "application/json": { schema: writeSchemas.updateBody },
          },
        },
      },
      responses: {
        200: json(writeSchemas.record, `${name} updated`),
        400: rejection(
          "Invalid input, or a relation target that is not available",
        ),
        401: rejection("Not signed in"),
        403: rejection("Not the owner, and not a moderator"),
        404: rejection(`${name} not found, or not visible to you`),
        409: conflict,
        422: rejection(
          "Refused by the word filter or the new-member link rules",
        ),
      },
    },
    handler: async c => {
      const id = contentIdentifier(c, definition);

      try {
        const body = await readJson(c, writeSchemas.updateBody);
        const record = await service(c).update(id, body);

        return c.json(record, 200);
      } catch (error) {
        return toHttpError(error, {
          action: "update",
          contentTypeId: definition.id,
          itemId: id,
        });
      }
    },
  });

  return { create, editable, update };
};

type PublicWriteRoutes<
  TDefinition extends AnyContentTypeDefinition,
  P extends string,
> = ReturnType<typeof buildContentPublicWriteRoutes<TDefinition, P>>;

/** The public-write routes a definition's `publicWrite` enables, as a type. */
export type ContentPublicWriteRoutesOf<
  TDefinition extends AnyContentTypeDefinition,
  P extends string,
> =
  | (TDefinition extends { publicWrite: { create: { enabled: true } } }
      ? PublicWriteRoutes<TDefinition, P>["create"]
      : never)
  | (TDefinition extends { publicWrite: { update: { enabled: true } } }
      ? | PublicWriteRoutes<TDefinition, P>["editable"]
        | PublicWriteRoutes<TDefinition, P>["update"]
      : never);

/**
 * The public-write routes `publicWrite` enables: `create` when
 * `publicWrite.create` is enabled, `editable` and `update` when
 * `publicWrite.update` is. Empty without `publicWrite`. Mounted by the public routes.
 */
export const contentPublicWriteRoutes = <
  TDefinition extends AnyContentTypeDefinition,
  P extends string,
>(
  model: ContentModel<TDefinition>,
  { pluginId }: { pluginId: P },
): ContentPublicWriteRoutesOf<TDefinition, P>[] => {
  const { publicWrite } = model.definition;
  if (!publicWrite.enabled) return [];

  const routes = buildContentPublicWriteRoutes(model, { pluginId });

  return [
    ...(publicWrite.create.enabled ? [routes.create] : []),
    ...(publicWrite.update.enabled ? [routes.editable, routes.update] : []),
  ] as ContentPublicWriteRoutesOf<TDefinition, P>[];
};
