import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AdminAccessState } from "@/tanstack/admin/session-api";

import { adminSessionQueryOptions } from "@/tanstack/admin/session-query";

import type { DashboardStoredLayout } from "../layout-query";

import { dashboardLayoutQueryKey } from "../layout-query";
import * as widgetMutations from "../widget-mutations";
import { NotesContent } from "./notes-content";

const WIDGET = "core:notes";
const denied: AdminAccessState = { status: "denied" };

const setup = () => {
  const save = vi
    .spyOn(widgetMutations, "saveWidgetSettingsInBrowser")
    .mockResolvedValue(undefined);
  const queryClient = new QueryClient();
  queryClient.setQueryData(adminSessionQueryOptions().queryKey, denied);
  const layoutKey = dashboardLayoutQueryKey(null);
  queryClient.setQueryData<DashboardStoredLayout>(layoutKey, [
    { id: "core:other", span: 1 },
    { id: WIDGET, settings: { content: "Old" }, span: 2 },
  ]);
  const view = render(
    <QueryClientProvider client={queryClient}>
      <NotesContent defaultValue="Old" widgetId={WIDGET} />
    </QueryClientProvider>,
  );

  return {
    layout: () => queryClient.getQueryData<DashboardStoredLayout>(layoutKey),
    save,
    /** The text of each save. */
    saved: () => save.mock.calls.map(([{ settings }]) => settings.content),
    type: (text: string) => {
      fireEvent.change(screen.getByRole("textbox"), {
        target: { value: text },
      });
    },
    unmount: view.unmount,
    wait: async () => {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1200);
      });
    },
  };
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("NotesContent", () => {
  it("saves text that was still waiting when the board closes", async () => {
    const { layout, saved, type, unmount, wait } = setup();
    type("New");

    unmount();
    await wait();

    expect(saved()).toEqual(["New"]);
    expect(layout()).toEqual([
      { id: "core:other", span: 1 },
      { id: WIDGET, settings: { content: "New" }, span: 2 },
    ]);
  });

  it("shows the saved text when the board is opened again", async () => {
    const { layout, saved, type, unmount, wait } = setup();
    type("New");
    await wait();
    expect(layout()?.[1].settings).toEqual({ content: "Old" });

    unmount();
    await wait();

    expect(saved()).toEqual(["New"]);
    expect(layout()?.[1].settings).toEqual({ content: "New" });
  });

  it("sends a newer text only after the older save is done", async () => {
    const { save, saved, type, wait } = setup();
    let finish = () => {};
    save.mockReturnValueOnce(
      new Promise(resolve => {
        finish = () => {
          resolve(undefined);
        };
      }),
    );
    type("One");
    await wait();
    type("Two");
    await wait();
    expect(saved()).toEqual(["One"]);

    finish();
    await wait();

    expect(saved()).toEqual(["One", "Two"]);
  });

  it("tries a failed save again when the board closes", async () => {
    const { save, saved, type, unmount, wait } = setup();
    const toastError = vi.spyOn(toast, "error");
    save.mockResolvedValue({ error: "Bad gateway" });
    type("New");
    await wait();
    expect(
      screen.getByText("admin.dashboard.widgets.notes.error"),
    ).toBeTruthy();

    unmount();
    await wait();

    expect(saved()).toEqual(["New", "New"]);
    expect(toastError).toHaveBeenCalledExactlyOnceWith(
      "admin.dashboard.widgets.notes.error",
    );
  });
});
