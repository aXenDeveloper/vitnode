import type { QueryClient } from "@tanstack/react-query";

import { createTranslator } from "use-intl";

import type { PluginRouteTranslator } from "@/routing";

import type { PluginRouteSpec } from "./specs";

import { intlQueryOptions } from "../i18n/query";

/** What the intl query resolves to, narrowed to the half this file reads. */
interface IntlMessages {
  messages: Parameters<typeof createTranslator>[0]["messages"];
}

/**
 * The translator for a route that declared no `messages`.
 *
 * It throws rather than echoing the key back, because the alternative is a
 * `<title>` that reads `@acme/site-notes.home.title` in production - a mistake
 * nothing would surface until somebody looked at a search result.
 */
const untranslatable =
  (routeId: string): PluginRouteTranslator =>
  key => {
    throw new Error(
      `[VitNode plugin routes] Route "${routeId}" called \`t("${key}")\` but declares no \`messages\`. Add the namespace to the route in \`routes.tsx\`: page("/notes", { messages: ["${key.split(".").slice(0, -1).join(".") || "your.namespace"}"], ... }).`,
    );
  };

/**
 * A translator over the namespaces a route declared.
 *
 * The loader warms the query in parallel with the route module. Head reads
 * those same messages through the request's query client.
 */
export const pluginRouteTranslator = async (
  spec: PluginRouteSpec,
  { locale, queryClient }: { locale: string; queryClient: QueryClient },
): Promise<PluginRouteTranslator> => {
  if (spec.namespaces.length === 0) return untranslatable(spec.route.id);

  const intl: IntlMessages = await queryClient.query({
    ...intlQueryOptions({ locale, namespaces: spec.namespaces }),
    staleTime: "static",
  });

  // Many routes only translate during render. Build use-intl's formatter
  // state on the first call from load or head.
  let translate: ReturnType<typeof createTranslator> | undefined;

  // Cast at the boundary, and only here: `createTranslator` types its keys from
  // a message tree it can see at compile time, and a plugin's tree is loaded at
  // runtime. The key is a string either way, and a missing one is use-intl's own
  // error rather than a silent blank.
  return (key, values) => {
    translate ??= createTranslator({ locale, messages: intl.messages });
    return (
      translate as (key: string, values?: Record<string, unknown>) => string
    )(key, values);
  };
};
