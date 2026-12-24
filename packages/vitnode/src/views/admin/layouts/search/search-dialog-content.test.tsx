import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { AdminStaffPermissionProvider } from "@/components/staff-permission/provider";
import { createVitNodeQueryClient } from "@/lib/query-client";

import type { AdminUserSearch } from "./search-users";

import { USERS_DEBOUNCE_MS } from "./constants";
import { SearchAdminDialogContent } from "./search-dialog-content";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

it("says when the members could not be searched", async () => {
  const searchUsers = vi
    .fn<AdminUserSearch>()
    .mockRejectedValue(new Error("offline"));
  render(
    <QueryClientProvider client={createVitNodeQueryClient()}>
      <AdminStaffPermissionProvider value={{ permissions: [], root: true }}>
        <SearchAdminDialogContent
          items={[]}
          onNavigate={() => {}}
          open
          searchUsers={searchUsers}
        />
      </AdminStaffPermissionProvider>
    </QueryClientProvider>,
  );

  fireEvent.change(screen.getByRole("combobox"), { target: { value: "anna" } });
  // The pause in typing, then the request it starts.
  for (const ms of [USERS_DEBOUNCE_MS, 0]) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  }

  expect(searchUsers).toHaveBeenCalledOnce();
  expect(screen.getByText("core.global.options_error")).toBeTruthy();
  expect(screen.queryByText("admin.global.search.no_results")).toBeNull();
});
