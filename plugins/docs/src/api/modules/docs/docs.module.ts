import { z } from "@hono/zod-openapi";
import { json } from "@vitnode/api/modules/openapi";
import { and, eq, inArray } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { Catalog } from "@/api/catalog";
import type { DocItem } from "@/api/types";

import { buildModule, buildRoute } from "@/api/builders";
import {
  detail,
  localeQuery,
  metadata,
  pagePath,
  redirects,
} from "@/api/schema";
import {
  docs_publications as live,
  docs_redirects as aliases,
} from "@/database/pages";
import { searchDocsPages } from "@/public/search-pages";
import { adminSearchRecord } from "@/public/search-record";

const languages = (locale: string) =>
  locale === "en" ? ["en"] : [locale, "en"];

// Choose the requested translation before the default, with one canonical
// URL per result. Never look at the draft table when resolving a fallback.
export function visibleItems<T extends DocItem>(
  catalog: Catalog,
  locale: string,
  rows: T[],
) {
  const selected = new Map<string, T>();
  for (const item of rows) {
    if (catalog.blocked(item.path)) continue;
    if (item.locale === locale || !selected.has(item.path))
      selected.set(item.path, item);
  }
  return [...selected.values()].sort(
    (a, b) => a.position - b.position || a.path.localeCompare(b.path),
  );
}

const fresh = { "Cache-Control": "no-store" };

export function docsModule(catalog: Catalog) {
  const tree = buildRoute({
    route: {
      method: "get",
      path: "/tree",
      description:
        "Published navigation and retired page addresses, without editor bodies.",
      request: { query: localeQuery },
      responses: {
        200: json(
          z.object({ items: z.array(metadata), redirects }),
          "Public navigation",
        ),
      },
    },
    handler: async c => {
      if (catalog.source === "files")
        return c.json({ items: [], redirects: {} }, 200, fresh);
      const locale = (c.req.valid("query").locale ?? "en").toLowerCase();
      const db = c.get("db");
      const [rows, retired] = await Promise.all([
        db
          .select({ item: live.metadata })
          .from(live)
          .where(inArray(live.locale, languages(locale))),
        db
          .select({ id: aliases.pageId, path: aliases.path })
          .from(aliases)
          .where(inArray(aliases.locale, languages(locale))),
      ]);
      const items = visibleItems(
        catalog,
        locale,
        rows.map(row => row.item),
      );
      const paths = new Set(items.map(item => item.path));
      const current = new Map(items.map(item => [item.id, item.path]));
      const redirectEntries: [string, string][] = [];
      for (const row of retired) {
        const path = current.get(row.id);
        if (
          path !== undefined &&
          !paths.has(row.path) &&
          !catalog.blocked(row.path)
        ) {
          redirectEntries.push([row.path, path]);
        }
      }
      return c.json(
        { items, redirects: Object.fromEntries(redirectEntries) },
        200,
        fresh,
      );
    },
  });
  const page = buildRoute({
    route: {
      method: "get",
      path: "/page",
      description: "One published documentation page.",
      request: { query: localeQuery.extend({ path: pagePath }) },
      responses: {
        200: json(z.object({ item: detail }), "Published page"),
        404: { description: "Page not published" },
      },
    },
    handler: async c => {
      const { path, locale: requested } = c.req.valid("query");
      const locale = (requested ?? "en").toLowerCase();
      const rows =
        catalog.source === "files"
          ? []
          : await c
              .get("db")
              .select({ item: live.metadata, content: live.content })
              .from(live)
              .where(
                and(
                  eq(live.path, path),
                  inArray(live.locale, languages(locale)),
                ),
              );
      const [item] = visibleItems(
        catalog,
        locale,
        rows.map(row => ({ ...row.item, content: row.content })),
      );
      if (!item) throw new HTTPException(404, { message: "docs.missing" });
      return c.json({ item }, 200, fresh);
    },
  });
  const search = buildRoute({
    route: {
      method: "get",
      path: "/search",
      description:
        "At most ten matching published documents for the site search.",
      request: {
        query: localeQuery.extend({ term: z.string().trim().min(1).max(100) }),
      },
      responses: {
        200: json(z.object({ items: z.array(detail) }), "Matching documents"),
      },
    },
    handler: async c => {
      const { locale: requested, term } = c.req.valid("query");
      const locale = (requested ?? "en").toLowerCase();
      const rows =
        catalog.source === "files"
          ? []
          : await c
              .get("db")
              .select({ item: live.metadata, content: live.content })
              .from(live)
              .where(inArray(live.locale, languages(locale)));
      const items = visibleItems(
        catalog,
        locale,
        rows.map(row => ({ ...row.item, content: row.content })),
      ).filter(item => item.kind === "page" || item.kind === "folder");
      const matches = new Set(
        searchDocsPages(items.map(adminSearchRecord), term)
          .filter(hit => hit.type === "page")
          .map(hit => hit.url),
      );
      return c.json(
        { items: items.filter(item => matches.has(item.path)) },
        200,
        fresh,
      );
    },
  });
  const download = buildRoute({
    route: {
      method: "get",
      path: "/export",
      description:
        "Published documents for the search index and Markdown exports.",
      request: { query: localeQuery },
      responses: {
        200: json(z.object({ items: z.array(detail) }), "Published documents"),
      },
    },
    handler: async c => {
      const locale = (c.req.valid("query").locale ?? "en").toLowerCase();
      const rows =
        catalog.source === "files"
          ? []
          : await c
              .get("db")
              .select({ item: live.metadata, content: live.content })
              .from(live)
              .where(inArray(live.locale, languages(locale)));
      return c.json(
        {
          items: visibleItems(
            catalog,
            locale,
            rows.map(row => ({ ...row.item, content: row.content })),
          ),
        },
        200,
        fresh,
      );
    },
  });
  return buildModule({ name: "docs", routes: [tree, page, search, download] });
}
