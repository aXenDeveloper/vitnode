import { definePluginRoutes, lazy, page } from "@vitnode/core/routing";

/** The public docs index and arbitrarily nested guides. Keep MDX out of the config graph. */
export const docsRoutes = (baseUrl: string) => {
  const options = {
    area: "blank" as const,
    component: lazy(async () => await import("./page")),
    messages: ["@vitnode/docs.reader"],
  };
  return definePluginRoutes([
    page(baseUrl, options),
    page(`${baseUrl}/*`, options),
  ]);
};
