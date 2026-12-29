import type { AnalyticsCapabilities } from "@vitnode/api/lib/analytics/contract";

import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AdminNavValue } from "@/tanstack/admin/nav-context";

import { AdminNavContext } from "@/tanstack/admin/nav-context";

import { AnalyticsHelpButton } from "./help-button";
import { AnalyticsFiltersDrawer } from "./toolbar";

const loaded = vi.hoisted(() => ({ filters: 0, help: 0 }));

vi.mock("./filters-drawer", async importOriginal => {
  loaded.filters += 1;

  return await importOriginal<object>();
});
vi.mock("./help-sheet", async importOriginal => {
  loaded.help += 1;

  return await importOriginal<object>();
});

const T = "admin.analytics";

const open = async (trigger: HTMLElement) => {
  await act(async () => {
    fireEvent.click(trigger);
    await vi.dynamicImportSettled();
  });

  return await screen.findByRole("dialog");
};

const capabilities = {
  pluginReports: [],
  sources: [],
  today: "2026-12-25",
} as unknown as AnalyticsCapabilities;

afterEach(() => {
  vi.restoreAllMocks();
});

describe("analytics panels that start closed", () => {
  it("loads the filters on the first tap, applies them and returns focus", async () => {
    const onChange = vi.fn();
    render(
      <AdminNavContext value={{ nav: [] } as unknown as AdminNavValue}>
        <AnalyticsFiltersDrawer
          capabilities={capabilities}
          onChange={onChange}
          report="members"
          search={{ grain: "week", range: "7d" }}
        />
      </AdminNavContext>,
    );
    const trigger = screen.getByRole("button", {
      name: `${T}.toolbar.filters_active`,
    });
    expect(loaded.filters).toBe(0);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");

    await open(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(
      screen.getByRole("button", { name: `${T}.toolbar.grain.month` }),
    );
    expect(onChange).toHaveBeenLastCalledWith({ grain: "month", range: "7d" });
    fireEvent.click(screen.getByRole("button", { name: `${T}.toolbar.clear` }));
    expect(onChange).toHaveBeenLastCalledWith({ range: "7d" });

    fireEvent.click(screen.getByRole("button", { name: `${T}.toolbar.done` }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(document.activeElement).toBe(trigger);
  });

  it("loads the definitions on the first tap and closes on Escape", async () => {
    render(<AnalyticsHelpButton report="members" sources={[]} />);
    const trigger = screen.getByRole("button", { name: `${T}.help.open` });
    expect(loaded.help).toBe(0);

    const dialog = await open(trigger);
    expect(dialog.textContent).toContain(`${T}.definitions.registrations`);

    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(document.activeElement).toBe(trigger);
  });
});
