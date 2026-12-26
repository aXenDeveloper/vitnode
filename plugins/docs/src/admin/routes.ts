import { lazy, page } from "@vitnode/core/routing";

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
export const adminRoutes = [
  page("/admin/docs/pages", {
    area: "admin",
    component: lazy(async () => import("./pages")),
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
    component: lazy(async () => import("./sources")),
    messages,
  }),
];
