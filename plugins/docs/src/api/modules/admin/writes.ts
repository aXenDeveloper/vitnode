import type {
  ContentDatabase,
  ContentEditorialOutcome,
} from "@vitnode/api/content/server";
import type { EnvVitNode } from "@vitnode/api/middlewares/global.middleware";
import type { Context } from "hono";

import {
  ContentEngineError,
  ContentVersionConflict,
  emptyRichTextDocument,
  isRichTextEmpty,
} from "@vitnode/api/content";
import {
  contentEditorialWriteEffects,
  resolveContentActor,
} from "@vitnode/api/content/server";
import { assertStaffPermission } from "@vitnode/api/lib/check-staff-permission";
import { and, eq, inArray, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { ZodError } from "zod";

import type { Catalog } from "@/api/catalog";
import type { DocItem, DocSaveInput, DocSaveResult } from "@/api/types";

import { key, lockCatalog, parent } from "@/api/catalog";
import {
  docs_deployment,
  docs_pages as drafts,
  docs_publications as live,
  docs_redirects as aliases,
  pageContent,
} from "@/database/pages";
import { manifest } from "@/manifest.gen";
import { staffPermissions } from "@/staff-permissions";

type RequestContext = Context<EnvVitNode>;
type Outcome = ContentEditorialOutcome<typeof pageContent.definition>;
type Draft = typeof drafts.$inferSelect;
type Release = typeof live.$inferSelect;
const pluginId = manifest.id;
const conflict = () => new HTTPException(409, { message: "docs.conflict" });
const missing = () => new HTTPException(404, { message: "docs.missing" });
const invalid = () => new HTTPException(400, { message: "docs.invalid" });
const permissions = staffPermissions.admin.pages;
const canManageTree = async (c: RequestContext) =>
  await assertStaffPermission(c, {
    type: "admin",
    ...permissions.canManageTree,
  });

function editor(c: RequestContext) {
  const service = pageContent.editorialService?.(c, { pluginId });
  if (!service) throw new Error("docs.page requires editorial services.");
  return service;
}

async function transaction<T>(
  c: RequestContext,
  catalog: Catalog,
  operation: (tx: ContentDatabase, outcomes: Outcome[]) => Promise<T>,
): Promise<T> {
  if (catalog.source === "files")
    throw new HTTPException(403, { message: "docs.readonly" });
  const outcomes: Outcome[] = [];
  let result: T;
  try {
    result = await c.get("db").transaction(async tx => {
      await lockCatalog(tx);
      // A rolling deployment may still route a request to an older instance.
      if (catalog.source === "hybrid") {
        const [active] = await tx.select().from(docs_deployment).limit(1);
        if (active && active.version !== catalog.manifest.version)
          throw conflict();
      }
      return await operation(tx, outcomes);
    });
  } catch (error) {
    if (error instanceof ContentVersionConflict) throw conflict();
    if (error instanceof ContentEngineError || error instanceof ZodError)
      throw invalid();
    throw error;
  }
  await contentEditorialWriteEffects(c, pageContent, { outcomes, pluginId });
  return result;
}

async function existing(tx: ContentDatabase, { id, version }: DocSaveResult) {
  const [row] = await tx
    .select()
    .from(drafts)
    .where(eq(drafts.id, id))
    .for("update");
  if (!row) throw missing();
  if (row.version !== version) throw conflict();
  return row;
}

async function reserve(
  tx: ContentDatabase,
  catalog: Catalog,
  item: Pick<DocSaveInput, "id" | "locale" | "path">,
  publishing: boolean,
) {
  const { id, path, locale } = item;
  catalog.assertOpen(path);
  const folder = parent(path);
  // Query only this address and its direct parent. A page may be written
  // under a draft folder, but that folder has to go live first.
  const paths = [key(path), key(folder)];
  const current = await tx
    .select({ id: drafts.id, path: drafts.path, kind: drafts.kind })
    .from(drafts)
    .where(
      and(
        eq(drafts.locale, locale),
        inArray(sql`lower(${drafts.path})`, paths),
      ),
    );
  const published = await tx
    .select({ id: live.id, path: live.path, metadata: live.metadata })
    .from(live)
    .where(
      and(eq(live.locale, locale), inArray(sql`lower(${live.path})`, paths)),
    );
  const retired = await tx
    .select({ id: aliases.pageId, path: aliases.path })
    .from(aliases)
    .where(
      and(
        eq(aliases.locale, locale),
        eq(sql`lower(${aliases.path})`, key(path)),
      ),
    );
  if (
    [...current, ...published, ...retired].some(
      other => other.id !== id && key(other.path) === key(path),
    )
  )
    throw conflict();
  if (catalog.folders.has(folder)) return;
  const hasParent = publishing
    ? published.some(
        other => other.path === folder && other.metadata.kind === "folder",
      )
    : current.some(other => other.path === folder && other.kind === "folder");
  if (!hasParent) throw new HTTPException(409, { message: "docs.closed" });
}

async function assertEmpty(
  tx: ContentDatabase,
  row: Pick<DocItem, "kind" | "path" | "locale">,
) {
  if (row.kind !== "folder") return;
  const prefix = row.path + "/";
  const [child] = await tx
    .select({ id: drafts.id })
    .from(drafts)
    .where(
      and(
        eq(drafts.locale, row.locale),
        sql`starts_with(${drafts.path}, ${prefix})`,
      ),
    )
    .limit(1);
  const [publicChild] = await tx
    .select({ id: live.id })
    .from(live)
    .where(
      and(
        eq(live.locale, row.locale),
        sql`starts_with(${live.path}, ${prefix})`,
      ),
    )
    .limit(1);
  if (child || publicChild) throw conflict();
}

export async function saveItem(
  c: RequestContext,
  catalog: Catalog,
  input: DocSaveInput,
) {
  const { id, version, ...values } = input;
  values.locale = values.locale.toLowerCase();
  values.path = values.path.normalize("NFC");
  if (values.kind !== "link") values.href = "";
  return await transaction(c, catalog, async (tx, outcomes) => {
    const row =
      id !== undefined && version !== undefined
        ? await existing(tx, { id, version })
        : undefined;
    if (row && (row.kind !== values.kind || row.locale !== values.locale))
      throw invalid();
    if (
      values.kind !== "page" ||
      (row && (row.path !== values.path || row.position !== values.position))
    )
      await canManageTree(c);
    if (row && row.path !== values.path) await assertEmpty(tx, row);
    await reserve(tx, catalog, { id, ...values }, false);
    const actor = resolveContentActor(c);
    const service = editor(c);
    const result = row
      ? await service.update(row.id, values, {
          actor,
          tx,
          expectedVersion: row.version,
        })
      : await service.create(values, { actor, tx });
    if (!result) throw missing();
    outcomes.push(result);
    return { id: result.row.id, version: result.version };
  });
}

function asPublic(row: Draft): DocItem {
  const { id, title, description, kind, path, position, locale, icon, href } =
    row;
  return {
    id,
    title,
    description,
    kind,
    path,
    position,
    locale,
    icon,
    href,
    updatedAt: new Date().toISOString(),
  };
}

async function release(
  tx: ContentDatabase,
  draft: Draft,
  version: number,
  previous?: Release,
) {
  if (
    draft.kind === "page" &&
    (!draft.content || isRichTextEmpty(draft.content))
  )
    throw invalid();
  const { id, locale, path } = draft;
  if (previous && previous.path !== path) {
    // Restore an earlier address without leaving a redirect over a live page.
    await tx
      .delete(aliases)
      .where(and(eq(aliases.pageId, id), eq(aliases.path, path)));
    if (draft.kind === "page") {
      await tx
        .insert(aliases)
        .values({ pageId: id, locale, path: previous.path });
    }
  }
  const release = {
    id,
    locale,
    path,
    version,
    metadata: asPublic(draft),
    content: draft.content ?? emptyRichTextDocument(),
  };
  await tx
    .insert(live)
    .values(release)
    .onConflictDoUpdate({ target: live.id, set: release });
}

export async function changePublication(
  c: RequestContext,
  catalog: Catalog,
  input: DocSaveResult,
  action: "publish" | "unpublish" | "delete",
) {
  return await transaction(c, catalog, async (tx, outcomes) => {
    const draft = await existing(tx, input);
    const { id, version } = input;
    const [previous] = await tx.select().from(live).where(eq(live.id, id));
    if (action === "delete" && previous)
      await assertStaffPermission(c, {
        type: "admin",
        ...permissions.canPublish,
      });
    if (draft.kind !== "page") await canManageTree(c);
    if (action === "publish") await reserve(tx, catalog, draft, true);
    if (action === "delete") await assertEmpty(tx, draft);
    if (previous && (action !== "publish" || previous.path !== draft.path))
      await assertEmpty(tx, previous.metadata);
    const service = editor(c);
    const options = {
      actor: resolveContentActor(c),
      expectedVersion: version,
      tx,
    };
    // A changed working copy is still backed by a published record. Cycle its
    // editorial state in the same transaction so publication gets a fresh
    // version, revision and audit entry even on the second release.
    if (action === "publish" && previous && previous.version !== version) {
      const transition = await service.unpublish(id, options);
      if (!transition) throw missing();
      options.expectedVersion = transition.version;
    }
    const result = await service[action](id, options);
    if (!result) throw missing();
    if (action === "publish" && previous?.version !== result.version)
      await release(tx, draft, result.version, previous);
    if (action === "unpublish") await tx.delete(live).where(eq(live.id, id));
    outcomes.push(result);
    return { id, version: result.version };
  });
}

/** Reordering updates the live positions, never the contents of unpublished edits. */
export async function reorderItems(
  c: RequestContext,
  catalog: Catalog,
  items: (DocSaveResult & { position: number })[],
) {
  return await transaction(c, catalog, async (tx, outcomes) => {
    const ids = items.map(item => item.id);
    const draftRows = await tx
      .select({ id: drafts.id, version: drafts.version, path: drafts.path })
      .from(drafts)
      .where(inArray(drafts.id, ids))
      .for("update");
    if (draftRows.length !== ids.length) throw conflict();
    const byId = new Map(draftRows.map(row => [row.id, row]));
    const releases = await tx
      .select({ id: live.id, version: live.version, metadata: live.metadata })
      .from(live)
      .where(inArray(live.id, ids));
    if (releases.length)
      await assertStaffPermission(c, {
        type: "admin",
        ...permissions.canPublish,
      });
    const published = new Map(releases.map(row => [row.id, row]));
    const actor = resolveContentActor(c);
    const service = editor(c);
    for (const { id, position, version } of items) {
      const row = byId.get(id);
      if (!row || row.version !== version) throw conflict();
      catalog.assertOpen(row.path);
      const result = await service.update(
        id,
        { position },
        { actor, tx, expectedVersion: version },
      );
      if (!result) throw missing();
      outcomes.push(result);
      const current = published.get(id);
      if (current && current.metadata.position !== position) {
        await tx
          .update(live)
          .set({
            metadata: { ...current.metadata, position },
            version:
              current.version === version ? result.version : current.version,
          })
          .where(eq(live.id, id));
      }
    }
    return { ok: true };
  });
}
