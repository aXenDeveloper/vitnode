import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AdminRoleOption, AdminRoleSearch } from "./roles-query";

import { MoveRolePicker } from "./move-role-picker";

const roleOf = (id: number, name: string): AdminRoleOption => ({
  color: null,
  id,
  name: [{ languageCode: "en", name }],
  prefix: null,
});

const open = async (searchRoles: AdminRoleSearch) => {
  render(
    <MoveRolePicker
      excludeId={1}
      labelId="label"
      onSelect={() => {}}
      searchRoles={searchRoles}
      value={null}
    />,
  );
  fireEvent.click(screen.getByRole("button"));
  await wait(0);
};

const wait = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("MoveRolePicker", () => {
  it("ignores an older search that answers last", async () => {
    let answerFirst: (roles: AdminRoleOption[]) => void = () => {};
    await open(async search =>
      search === ""
        ? await new Promise(resolve => {
            answerFirst = resolve;
          })
        : [roleOf(3, "Editors")],
    );

    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "edi" },
    });
    await wait(400);
    answerFirst([roleOf(2, "Members")]);
    await wait(0);

    expect(screen.getByText("Editors")).toBeTruthy();
    expect(screen.queryByText("Members")).toBeNull();
  });

  it("says when the roles could not be loaded, and tries again", async () => {
    const searchRoles = vi
      .fn<AdminRoleSearch>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue([roleOf(2, "Members")]);
    await open(searchRoles);

    expect(screen.getByText("core.global.options_error")).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "core.global.errors.try_again" }),
    );
    await wait(0);

    expect(screen.getByText("Members")).toBeTruthy();
  });
});
