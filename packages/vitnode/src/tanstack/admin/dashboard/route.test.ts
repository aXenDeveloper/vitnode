import { expect, it, vi } from "vitest";

import type { AdminScreenContext } from "../screen";

import { loadAdminDashboardRoute } from "./route";

it("opens the admin shell without requesting a forbidden dashboard layout", async () => {
  const query = vi
    .fn()
    .mockResolvedValueOnce({
      messages: { admin: { global: { nav: { dashboard: "Dashboard" } } } },
    })
    .mockRejectedValue(new Error("Forbidden"));
  const context = {
    adminAccess: {
      status: "granted",
      session: {
        permissions: { root: false, permissions: [] },
        user: { id: 5 },
      },
    },
    locale: "en",
    queryClient: { query },
  } as unknown as AdminScreenContext;
  await expect(loadAdminDashboardRoute(context)).resolves.toMatchObject({
    title: "Dashboard",
  });
  expect(query).toHaveBeenCalledOnce();
});
