import { definePluginRoutes, lazy, page } from "@vitnode/core/routing";

export interface Selection {
  item?: number;
  file?: string;
}

const messages = [
  "@vitnode/docs.admin",
  "@vitnode/docs.reader",
  "core.global",
] as const;

/** Documentation screens use the AdminCP session and layout. */
const adminRoutes = [
  page("/admin/docs/pages", {
    area: "admin",
    component: lazy(async () => import("./admin/pages")),
    search: (input): Selection => ({
      item: Number.isSafeInteger(Number(input.item))
        ? Number(input.item)
        : undefined,
      file: typeof input.file === "string" ? input.file : undefined,
    }),
    messages,
  }),
  page("/admin/docs/sources", {
    area: "admin",
    component: lazy(async () => import("./admin/sources")),
    messages,
  }),
];


/** The public docs index and arbitrarily nested guides. Keep MDX out of the config graph. */
export const createRoutes = (baseUrl: string) => {
  const options = {
    area: "blank" as const,
    component: lazy(async () => await import("./public/page")),
    messages: ["@vitnode/docs.reader"],
  };
  return definePluginRoutes([
    ...adminRoutes,
    page(baseUrl, options),
    page(`${baseUrl}/*`, options),
  ]);
};


export const routes = createRoutes("/docs");
