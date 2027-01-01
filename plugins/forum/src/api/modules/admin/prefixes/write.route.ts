import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { auditDiff } from "@vitnode/api/lib/audit/diff";

import type { PrefixInput } from "@/api/prefixes/library";

import { buildRoute } from "@/api/builders";
import {
  forumPrefixCreatedEvent,
  forumPrefixDeletedEvent,
  forumPrefixMergedEvent,
  forumPrefixUpdatedEvent,
} from "@/api/event-definitions";
import { json } from "@/api/modules/forum/lib/json-response";
import {
  assertForumsHaveRoom,
  changeForumPrefixes,
  createPrefix,
  deletePrefix,
  expirePrefixes,
  loadForumsWithPrefixes,
  lockPrefix,
  mergePrefix,
  PrefixError,
  updatePrefix,
} from "@/api/prefixes/library";
import { staffPermissions } from "@/staff-permissions";

import { zodPrefixBody, zodPrefixError, zodPrefixId } from "./prefixes.schema";

const permissions = staffPermissions.admin.prefixes;
const zodSaved = z.object({ id: z.number() });

const failures = {
  403: { description: "Access Denied" },
  404: json(zodPrefixError, "No such prefix"),
  409: json(zodPrefixError, "The change is not possible"),
};

const jsonBody = <T extends z.ZodType>(schema: T) => ({
  content: { "application/json": { schema } },
  required: true,
});

/** Runs a change and answers a {@link PrefixError} with its code. */
const answering = async (c: Context, change: () => Promise<number>) => {
  try {
    const id = await change();
    await expirePrefixes(c);

    return c.json({ id }, 200);
  } catch (error) {
    if (!(error instanceof PrefixError)) throw error;

    return error.code === "not_found"
      ? c.json({ code: error.code }, 404)
      : c.json({ code: error.code }, 409);
  }
};

const actorIdOf = (c: Context) => c.get("admin")?.user.id ?? null;
const targetOf = ({ id, slug }: { id: number; slug: string }) => ({
  id,
  label: slug,
  type: "prefix",
});
const auditedOf = ({ color, icon, name, roleIds }: PrefixInput) => ({
  color,
  icon,
  name: name.map(({ languageCode, value }) => `${languageCode}: ${value}`),
  roleIds,
});

/** Offers the prefix in exactly these forums. */
const offerIn = async (c: Context, id: number, forumIds: readonly number[]) => {
  const chosen = new Set(forumIds);
  await changeForumPrefixes(c, forum =>
    chosen.has(forum.id)
      ? [...new Set([...forum.prefixIds, id])]
      : forum.prefixIds.filter(item => item !== id),
  );
};

export const createPrefixRoute = buildRoute({
  adminStaffPermission: permissions.canCreate,
  route: {
    method: "post",
    path: "/",
    description: "Create a topic prefix and offer it in forums",
    request: { body: jsonBody(zodPrefixBody) },
    responses: { 200: json(zodSaved, "Prefix created"), ...failures },
  },
  handler: async c => {
    const { forumIds, ...input } = c.req.valid("json");

    return await answering(c, async () => {
      assertForumsHaveRoom(
        await loadForumsWithPrefixes(c.get("db")),
        forumIds,
        null,
      );
      const created = await c.get("db").transaction(async tx => {
        const prefix = await createPrefix(tx, input);
        await c.get("audit").record(
          {
            action: "prefix.created",
            changes: auditDiff({ after: auditedOf(input), before: null }),
            target: targetOf(prefix),
          },
          { tx },
        );

        return prefix;
      });
      await offerIn(c, created.id, forumIds);
      await c.get("events").emit(forumPrefixCreatedEvent, {
        actorId: actorIdOf(c),
        prefixId: created.id,
        slug: created.slug,
      });

      return created.id;
    });
  },
});

export const updatePrefixRoute = buildRoute({
  adminStaffPermission: permissions.canEdit,
  route: {
    method: "put",
    path: "/{id}",
    description:
      "Save a prefix and the forums that offer it. Topics show the new name, icon and color at once, and links with the old slug keep working.",
    request: { params: zodPrefixId, body: jsonBody(zodPrefixBody) },
    responses: { 200: json(zodSaved, "Prefix saved"), ...failures },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const { forumIds, ...input } = c.req.valid("json");

    return await answering(c, async () => {
      assertForumsHaveRoom(
        await loadForumsWithPrefixes(c.get("db")),
        forumIds,
        id,
      );
      const saved = await c.get("db").transaction(async tx => {
        const before = await lockPrefix(tx, id);
        const prefix = await updatePrefix(tx, before, input);
        await c.get("audit").record(
          {
            action: "prefix.updated",
            changes: auditDiff({
              after: auditedOf(input),
              before: auditedOf(before),
            }),
            target: targetOf(prefix),
          },
          { tx },
        );

        return prefix;
      });
      await offerIn(c, id, forumIds);
      await c.get("events").emit(forumPrefixUpdatedEvent, {
        actorId: actorIdOf(c),
        prefixId: id,
        slug: saved.slug,
      });

      return id;
    });
  },
});

export const mergePrefixRoute = buildRoute({
  adminStaffPermission: permissions.canMerge,
  route: {
    method: "post",
    path: "/{id}/merge",
    description:
      "Give a prefix's topics, forums and links to another prefix, and remove it",
    request: {
      params: zodPrefixId,
      body: jsonBody(z.object({ targetId: z.number().int().positive() })),
    },
    responses: {
      200: json(zodSaved, "Merged; `id` is the prefix that stays"),
      ...failures,
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const { targetId } = c.req.valid("json");

    return await answering(c, async () => {
      if (id === targetId) throw new PrefixError("not_found");
      const { source, target, topicCount } = await c
        .get("db")
        .transaction(async tx => {
          // In id order, so two opposite merges cannot wait for each other.
          const first = await lockPrefix(tx, Math.min(id, targetId));
          const second = await lockPrefix(tx, Math.max(id, targetId));
          const [from, to] =
            first.id === id ? [first, second] : [second, first];
          const moved = await mergePrefix(tx, from, to);
          await c.get("audit").record(
            {
              action: "prefix.merged",
              metadata: { targetId, targetSlug: to.slug, topics: moved },
              target: targetOf(from),
            },
            { tx },
          );

          return { source: from, target: to, topicCount: moved };
        });
      await changeForumPrefixes(c, forum => [
        ...new Set(
          forum.prefixIds.map(item => (item === source.id ? target.id : item)),
        ),
      ]);
      await c.get("events").emit(forumPrefixMergedEvent, {
        actorId: actorIdOf(c),
        prefixId: source.id,
        slug: source.slug,
        targetId: target.id,
        topicCount,
      });

      return target.id;
    });
  },
});

export const deletePrefixRoute = buildRoute({
  adminStaffPermission: permissions.canDelete,
  route: {
    method: "delete",
    path: "/{id}",
    description:
      "Delete a prefix for good. Topics that have it stay, without a prefix.",
    request: { params: zodPrefixId },
    responses: { 200: json(zodSaved, "Prefix deleted"), ...failures },
  },
  handler: async c => {
    const { id } = c.req.valid("param");

    return await answering(c, async () => {
      const { slug, topicCount } = await c.get("db").transaction(async tx => {
        const prefix = await lockPrefix(tx, id);
        const cleared = await deletePrefix(tx, prefix);
        await c.get("audit").record(
          {
            action: "prefix.deleted",
            metadata: { topics: cleared },
            target: targetOf(prefix),
          },
          { tx },
        );

        return { slug: prefix.slug, topicCount: cleared };
      });
      await changeForumPrefixes(c, forum =>
        forum.prefixIds.filter(item => item !== id),
      );
      await c.get("events").emit(forumPrefixDeletedEvent, {
        actorId: actorIdOf(c),
        prefixId: id,
        slug,
        topicCount,
      });

      return id;
    });
  },
});
