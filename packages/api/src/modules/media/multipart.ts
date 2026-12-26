import { z } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";
import { randomUUID } from "node:crypto";

import type { StoragePrivateObject } from "@/models/storage";

import { buildRoute } from "@/builders";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { openSecret, sealSecret } from "@/lib/crypto/secret-box";
import { validateFile } from "@/lib/file-constraints";
import { json, jsonBody } from "@/modules/openapi";

import { mediaActor } from "./list";
import { mediaName, requireMedia } from "./rules";
import { checkDestination, storeMedia } from "./upload";

const partBytes = 5 * 1024 * 1024;
const lifetime = 900;
const id = z.number().int().positive().max(2147483647);
const start = z.object({
  action: z.literal("start"),
  name: mediaName,
  mimeType: z
    .string()
    .max(128)
    .regex(/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/),
  size: z
    .number()
    .int()
    .min(8 * 1024 * 1024)
    .max(32 * 1024 * 1024),
  folderId: id.optional(),
  replaceId: id.optional(),
  duplicate: z.literal("1").optional(),
});
const ticket = z.string().min(1).max(8192);
const request = z.discriminatedUnion("action", [
  start,
  z.object({ action: z.literal("abort"), ticket }),
  z.object({
    action: z.literal("complete"),
    ticket,
    tags: z.array(z.string().min(1).max(256)).min(2).max(7),
  }),
]);
const sealed = z.object({
  key: z.string(),
  uploadId: z.string(),
  expires: z.number(),
  input: start,
});
const response = z.union([
  z.object({ state: z.literal("unavailable") }),
  z.object({
    state: z.literal("started"),
    partBytes: z.number(),
    urls: z.array(z.string()),
    ticket,
  }),
  z.object({ state: z.literal("aborted") }),
  z.object({
    state: z.literal("stored"),
    id: z.number(),
    duplicate: z.boolean(),
  }),
]);

/** Require the exact signed length, including on stores that report no Content-Length. */
export const readStagedFile = async (
  object: StoragePrivateObject | null,
  size: number,
) => {
  if (!object) throw new HTTPException(409);
  const reader = object.body.getReader();
  try {
    if (object.size !== undefined && object.size !== size)
      throw new HTTPException(400);
    const bytes = new Uint8Array(size);
    let at = 0;
    for (;;) {
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      const { value, done } = await reader.read();
      if (done) break;
      if (at + value.length > size) throw new HTTPException(400);
      bytes.set(value, at);
      at += value.length;
    }
    if (at !== size) throw new HTTPException(400);
    return bytes;
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
};

export const mediaMultipartRoutes = (admin: boolean) =>
  [
    buildRoute({
      ...(admin
        ? { adminStaffPermission: coreStaffPermissions.admin.files.canUpload }
        : {}),
      route: {
        method: "post",
        path: "/media/multipart",
        description:
          "Stage private numbered parts, then verify the completed upload before publishing.",
        request: { body: jsonBody(request) },
        responses: {
          200: json(response, "Transfer state"),
          400: { description: "Unsupported media" },
          401: { description: "Session required" },
          403: { description: "Upload not permitted" },
          409: { description: "Expired or incomplete upload" },
        },
      },
      handler: async c => {
        const actor = await mediaActor(c, admin);
        const { policy } = actor;
        requireMedia(policy.upload);
        c.header("Cache-Control", "no-store");
        const store = c.get("core").storage?.adapter?.private;
        const provider = store?.multipart;
        const data = c.req.valid("json");
        if (!store || !provider)
          return c.json({ state: "unavailable" as const }, 200);
        const purpose = `media-multipart:${admin ? "admin" : "member"}:${actor.id}`;
        if (data.action === "start") {
          requireMedia(
            (!data.replaceId || policy.replace) &&
              data.size <= policy.maxDailyBytes &&
              (policy.maxTotalBytes === null ||
                data.size <= policy.maxTotalBytes) &&
              !validateFile(
                {
                  maxBytes: policy.maxBytes,
                  allowedMimeTypes: policy.mimeTypes.length
                    ? policy.mimeTypes
                    : undefined,
                  allowedExtensions: policy.extensions.length
                    ? policy.extensions
                    : undefined,
                },
                data,
              ),
          );
          await checkDestination(c.get("db"), actor.id, data.folderId);
          const key = `media-staging/${actor.id}/${randomUUID()}`;
          const sizes = Array.from(
            { length: Math.ceil(data.size / partBytes) },
            (_, i) => Math.min(partBytes, data.size - i * partBytes),
          );
          const { urls, uploadId } = await provider.start(key, sizes, lifetime);
          try {
            const value = JSON.stringify({
              key,
              uploadId,
              expires: Date.now() + lifetime * 1000,
              input: data,
            });
            return c.json(
              {
                state: "started" as const,
                partBytes,
                urls,
                ticket: await sealSecret(c, purpose, value),
              },
              200,
            );
          } catch (error) {
            await provider.abort(key, uploadId).catch(() => undefined);
            throw error;
          }
        }
        const payload = await openSecret(c, purpose, data.ticket).catch(
          () => null,
        );
        if (!payload) throw new HTTPException(403);
        const parsed = sealed.safeParse(JSON.parse(payload));
        if (!parsed.success || parsed.data.expires <= Date.now())
          throw new HTTPException(409);
        const { key, uploadId, input } = parsed.data;
        if (data.action === "abort") {
          await provider.abort(key, uploadId);
          return c.json({ state: "aborted" as const }, 200);
        }
        requireMedia(
          input.size <= policy.maxBytes && (!input.replaceId || policy.replace),
        );
        requireMedia(
          data.tags.length === Math.ceil(input.size / partBytes),
          400,
        );
        await provider.complete(key, uploadId, data.tags);
        try {
          const bytes = await readStagedFile(await store.read(key), input.size);
          const file = new File([bytes], input.name, { type: input.mimeType });
          const saved = await storeMedia(c, actor, {
            file,
            folderId: input.folderId,
            replaceId: input.replaceId,
            duplicate: input.duplicate,
          });
          return c.json({ state: "stored" as const, ...saved }, 200);
        } finally {
          // Hosts configure a lifecycle rule for crashes and provider outages.
          await store.delete(key).catch(() => undefined);
        }
      },
    }),
  ] as const;
