import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import type { AdminRoleSearch } from "@/views/admin/views/core/users/roles/roles-query";

import { Dialog, DialogContent } from "@/components/ui/dialog";
import { createVitNodeQueryClient } from "@/lib/query-client";

import UserRolesForm from "./user-roles-form";

const roleOf = (id: number, name: string) => ({
  color: null,
  id,
  name: [{ languageCode: "en", name }],
  prefix: null,
});

it("says when the roles could not be loaded, and tries again", async () => {
  const searchRoles = vi
    .fn<AdminRoleSearch>()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue([roleOf(2, "Editors")]);
  render(
    <QueryClientProvider client={createVitNodeQueryClient()}>
      <Dialog open>
        <DialogContent>
          <UserRolesForm
            id={7}
            onUpdateRoles={vi.fn()}
            primaryRole={roleOf(1, "Members")}
            searchRoles={searchRoles}
            secondaryRoles={[]}
            temporaryRoles={[]}
          />
        </DialogContent>
      </Dialog>
    </QueryClientProvider>,
  );

  expect(await screen.findByText("core.global.options_error")).toBeTruthy();
  fireEvent.click(
    screen.getByRole("button", { name: "core.global.errors.try_again" }),
  );

  expect(await screen.findByText("Editors")).toBeTruthy();
});
