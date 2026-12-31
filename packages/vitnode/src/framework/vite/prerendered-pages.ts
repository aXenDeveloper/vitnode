import type { NitroModule } from "nitro/types";

import { PRERENDERED_PAGES_DIR } from "@vitnode/api/page-cache/tags";
import { fileURLToPath } from "node:url";

import type { DocumentSecurity } from "../../tanstack/start/document-headers";

import { resolveDocumentSecurityHeaders } from "../../tanstack/start/document-headers";
import { writeCloudflareHeaders } from "./cloudflare-headers";

/** The virtual module that hands the page → file map to the middleware. */
export const PRERENDERED_PAGES_VIRTUAL = "#vitnode/prerendered-pages";

const MIDDLEWARE_MODULE = "@vitnode/core/prerendered-pages/nitro-middleware";

/**
 * A page path as the middleware compares it: percent-encoded like a request's
 * `URL.pathname` (Nitro hands the hook a decoded route), and no trailing slash
 * but `/`.
 */
export const prerenderedPagePath = (route: string): string => {
  const path = new URL(route, "http://localhost").pathname;

  return path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
};

/**
 * Lets prerendered pages follow the menus published in AdminCP → System →
 * Navigation and the settings saved in AdminCP → System → General. By default, every
 * prerendered HTML file is written under {@link PRERENDERED_PAGES_DIR}
 * instead of its page URL, so static serving no longer answers the page on
 * its own, and the page → file map goes into the server bundle. The
 * middleware it registers then serves that file while the site uses the
 * menus and settings from config, and hands the page to the page cache - a
 * server render with the published values, stored and expired on every save -
 * once either is published. Works on Node and on Cloudflare Workers.
 */
export const vitNodePrerenderedPagesNitroModule = (
  staticPaths: readonly string[] = [],
  security: DocumentSecurity = {},
): NitroModule => ({
  name: "vitnode:prerendered-pages",
  setup: nitro => {
    const headers = resolveDocumentSecurityHeaders(security.headers);
    const immutable = new Set(staticPaths.map(prerenderedPagePath));
    const pages: Record<string, string> = {};
    // Read when the server is bundled, which Nitro does after prerendering,
    // so the final bundle sees every page; the prerenderer sees none.
    nitro.options.virtual[PRERENDERED_PAGES_VIRTUAL] = () =>
      `export const documentHeaders = ${JSON.stringify(headers)}; export default ${JSON.stringify(pages)};`;

    const handler = fileURLToPath(import.meta.resolve(MIDDLEWARE_MODULE));
    nitro.options.handlers.push({ handler, middleware: true, route: "/**" });
    // Bundled, so its `#vitnode/prerendered-pages` import resolves.
    if (Array.isArray(nitro.options.noExternals)) {
      nitro.options.noExternals.push(handler);
    } else if (nitro.options.noExternals !== true) {
      nitro.options.noExternals = [handler];
    }

    let hasHtml = false;
    nitro.hooks.hook("prerender:done", async () => {
      if (hasHtml && nitro.options.preset === "cloudflare-module") {
        await writeCloudflareHeaders(nitro.options.output.publicDir, headers);
      }
    });

    nitro.hooks.hook("prerender:generate", async route => {
      if (route.error || route.skip || !route.fileName) return;
      if (!route.contentType?.includes("text/html")) return;
      if (route.fileName.startsWith(`${PRERENDERED_PAGES_DIR}/`)) return;

      hasHtml = true;
      // Explicitly static pages keep their public filename. They can be
      // served without loading the Worker or looking up site settings.
      const path = prerenderedPagePath(route.route);
      if (!immutable.has(path)) {
        route.fileName = `${PRERENDERED_PAGES_DIR}${route.fileName}`;
        pages[path] = route.fileName;
      }
      if (security.strictCsp) {
        const { secureStaticHtml } = await import("./static-csp");
        route.contents = secureStaticHtml(route.contents ?? "", route.route);
      }
    });
  },
});
