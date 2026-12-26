import { z } from "@hono/zod-openapi";
import { emptyRichTextDocument } from "@vitnode/api/content";
import { core_content_revisions as revisions } from "@vitnode/api/database/content";
import { json, jsonBody } from "@vitnode/api/modules/openapi";
import { and, desc, eq, isNull } from "drizzle-orm";

import type { Catalog } from "@/api/catalog";
import type { AdminDocItem } from "@/api/types";

import { buildModule, buildRoute } from "@/api/builders";
import {
  adminItem,
  detail,
  localeQuery,
  mutation,
  redirects,
  reorder,
  save,
  sourceDetails,
} from "@/api/schema";
import {
  docs_pages as drafts,
  docs_publications as live,
  docs_redirects as aliases,
  pageContent,
} from "@/database/pages";
import { manifest } from "@/manifest.gen";
import { staffPermissions } from "@/staff-permissions";

import { changePublication, reorderItems, saveItem } from "./writes";

const permissions = staffPermissions.admin.pages;
const privateHeaders = { "Cache-Control": "private, no-store" };
const errors = {
  400: { description: "Invalid content" },
  403: { description: "Read-only source or missing permission" },
  404: { description: "Page not found" },
  409: { description: "Stale version or conflicting path" },
};
const saved = {
  200: json(mutation, "Document id and current version"),
  ...errors,
};

export function adminModule(catalog: Catalog) {
  const tree = buildRoute({
    adminStaffPermission: permissions.canView,
    route: {
      method: "get",
      path: "/tree",
      description: "The documentation working tree and the active deployment.",
      request: { query: localeQuery },
      responses: {
        200: json(
          sourceDetails.extend({ items: z.array(adminItem), redirects }),
          "Working tree",
        ),
      },
    },
    handler: async c => {
      const { source, manifest: files } = catalog;
      if (source === "files")
        return c.json(
          { source, manifest: files, items: [], redirects: {} },
          200,
          privateHeaders,
        );
      const locale = c.req.valid("query").locale?.toLowerCase();
      const db = c.get("db");
      const [rows, retired] = await Promise.all([
        db
          .select({ record: drafts, version: live.version })
          .from(drafts)
          .leftJoin(live, eq(live.id, drafts.id))
          .where(locale ? eq(drafts.locale, locale) : undefined)
          .orderBy(drafts.position, drafts.path),
        db
          .select({ path: aliases.path, target: live.path })
          .from(aliases)
          .innerJoin(live, eq(live.id, aliases.pageId))
          .where(locale ? eq(aliases.locale, locale) : undefined),
      ]);
      const items: AdminDocItem[] = rows.map(({ record, version }) => {
        const {
          id,
          path,
          position,
          kind,
          title,
          description,
          icon,
          href,
          locale: language,
          content,
          updatedAt,
        } = record;
        return {
          id,
          path,
          position,
          kind,
          title,
          description,
          icon,
          href,
          locale: language,
          content: content ?? emptyRichTextDocument(),
          version: record.version,
          status:
            version === null
              ? "draft"
              : version === record.version
                ? "published"
                : "changed",
          updatedAt: updatedAt.toISOString(),
        };
      });
      return c.json(
        {
          source,
          manifest: files,
          items,
          redirects: Object.fromEntries(
            retired.map(row => [row.path, row.target]),
          ),
        },
        200,
        privateHeaders,
      );
    },
  });
  const history = buildRoute({
    adminStaffPermission: permissions.canView,
    route: {
      method: "get",
      path: "/history",
      description: "Recent working copies of one documentation page.",
      request: { query: z.object({ id: z.string().regex(/^[1-9]\d{0,9}$/) }) },
      responses: {
        200: json(
          z.object({ items: z.array(adminItem) }),
          "Restorable working copies",
        ),
      },
    },
    handler: async c => {
      const { id } = c.req.valid("query");
      const rows =
        catalog.source === "files"
          ? []
          : await c
              .get("db")
              .select({ snapshot: revisions.snapshot })
              .from(revisions)
              .where(
                and(
                  eq(revisions.pluginId, manifest.id),
                  eq(revisions.contentTypeId, pageContent.definition.id),
                  eq(revisions.itemId, id),
                  isNull(revisions.languageId),
                ),
              )
              .orderBy(desc(revisions.id))
              .limit(20);
      const items: AdminDocItem[] = [];
      for (const { snapshot } of rows) {
        const parsed = detail.safeParse({
          ...snapshot.fields,
          id: Number(id),
          updatedAt: snapshot.updatedAt,
        });
        if (parsed.success)
          items.push({
            ...parsed.data,
            version: snapshot.version,
            status:
              snapshot.publication?.status === "published"
                ? "published"
                : "draft",
          });
      }
      return c.json({ items }, 200, privateHeaders);
    },
  });
  const edit = buildRoute({
    adminStaffPermission: permissions.canEdit,
    route: {
      method: "post",
      path: "/save",
      description: "Save a draft without replacing its public copy.",
      request: { body: jsonBody(save) },
      responses: saved,
    },
    handler: async c =>
      c.json(
        await saveItem(c, catalog, c.req.valid("json")),
        200,
        privateHeaders,
      ),
  });
  const publish = buildRoute({
    adminStaffPermission: permissions.canPublish,
    route: {
      method: "post",
      path: "/publish",
      description: "Publish this version.",
      request: { body: jsonBody(mutation) },
      responses: saved,
    },
    handler: async c =>
      c.json(
        await changePublication(c, catalog, c.req.valid("json"), "publish"),
        200,
        privateHeaders,
      ),
  });
  const unpublish = buildRoute({
    adminStaffPermission: permissions.canPublish,
    route: {
      method: "post",
      path: "/unpublish",
      description: "Withdraw the public page.",
      request: { body: jsonBody(mutation) },
      responses: saved,
    },
    handler: async c =>
      c.json(
        await changePublication(c, catalog, c.req.valid("json"), "unpublish"),
        200,
        privateHeaders,
      ),
  });
  const remove = buildRoute({
    adminStaffPermission: permissions.canDelete,
    route: {
      method: "post",
      path: "/delete",
      description: "Delete a page and its retired addresses.",
      request: { body: jsonBody(mutation) },
      responses: saved,
    },
    handler: async c =>
      c.json(
        await changePublication(c, catalog, c.req.valid("json"), "delete"),
        200,
        privateHeaders,
      ),
  });
  const order = buildRoute({
    adminStaffPermission: permissions.canManageTree,
    route: {
      method: "post",
      path: "/reorder",
      description: "Move items without publishing draft changes.",
      request: { body: jsonBody(reorder) },
      responses: {
        200: json(z.object({ ok: z.boolean() }), "Navigation reordered"),
        ...errors,
      },
    },
    handler: async c =>
      c.json(
        await reorderItems(c, catalog, c.req.valid("json").items),
        200,
        privateHeaders,
      ),
  });

  // Register the model for audit, attachments and event definitions. Exposing
  // a second generated CRUD route would bypass the URL and release guards.
  return buildModule({
    name: "admin",
    contentModels: [pageContent],
    contentTypes: [pageContent.definition],
    routes: [tree, history, edit, publish, unpublish, remove, order],
  });
}
