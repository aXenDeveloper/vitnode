import { afterEach, expect, it, vi } from "vitest";

import * as fetcherModule from "@/tanstack/fetcher";
import { AdminRequestError } from "@/views/admin/admin-request";

import { fetchDashboardLayout } from "./layout-query";

afterEach(() => {
  vi.restoreAllMocks();
});

it("fails instead of reading a refused layout as an empty board", async () => {
  vi.spyOn(fetcherModule, "fetcher").mockResolvedValue(
    new Response("", { status: 429 }) as never,
  );

  await expect(fetchDashboardLayout()).rejects.toBeInstanceOf(
    AdminRequestError,
  );
});
