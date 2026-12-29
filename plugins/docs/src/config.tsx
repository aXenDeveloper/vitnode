import { BookOpenIcon } from "@phosphor-icons/react/ssr";
import { buildPlugin, defineNavItem } from "@vitnode/core/lib/plugin";

import type { DocsOptions } from "./options";

import messages from "./locales";
import { manifest } from "./manifest.gen";
import { resolveDocsOptions } from "./options";
import { createRoutes } from "./routes";

export const docsPlugin = (options: DocsOptions = {}) => {
  const { baseUrl } = resolveDocsOptions(options);

  return buildPlugin({
    manifest,
    localeFiles: {
      en: "@vitnode/docs/locales/en.json",
      pl: "@vitnode/docs/locales/pl.json",
    },
    messages,
    navigation: {
      items: [
        defineNavItem({
          description: "@vitnode/docs.nav.documentation",
          href: baseUrl,
          icon: BookOpenIcon,
          id: "documentation",
          title: "@vitnode/docs.nav.documentation",
        }),
      ],
    },
    routeBase: baseUrl,
    routes: createRoutes(baseUrl),
  });
};
