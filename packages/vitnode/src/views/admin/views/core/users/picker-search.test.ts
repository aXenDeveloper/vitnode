import { afterEach, describe, expect, it, vi } from "vitest";

import * as fetcherClientModule from "@/lib/fetcher-client";
import { readAdminUserSearch } from "@/tanstack/admin/user-search";
import * as fetcherModule from "@/tanstack/fetcher";
import { AdminRequestError } from "@/views/admin/admin-request";

import { searchAdminUsersInBrowser } from "./list/users-query";
import { searchAdminRolesInBrowser } from "./roles/roles-query";

const refused = () => new Response("", { status: 403 }) as never;

afterEach(() => {
  vi.restoreAllMocks();
});

describe("a picker's search that fails", () => {
  it.each([
    ["users", searchAdminUsersInBrowser],
    ["roles", searchAdminRolesInBrowser],
    ["members in the command palette", readAdminUserSearch],
  ])("rejects, so it is not read as no matches: %s", async (_name, search) => {
    vi.spyOn(fetcherClientModule, "fetcherClient").mockImplementation(
      async () => await Promise.resolve(refused()),
    );
    vi.spyOn(fetcherModule, "fetcher").mockImplementation(
      async () => await Promise.resolve(refused()),
    );

    await expect(search("ann")).rejects.toBeInstanceOf(AdminRequestError);
  });

  it("matches nobody for an empty palette search", async () => {
    await expect(readAdminUserSearch(" ")).resolves.toEqual([]);
  });
});
