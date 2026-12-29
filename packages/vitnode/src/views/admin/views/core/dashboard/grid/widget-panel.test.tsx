import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SidebarProvider } from "@/components/ui/sidebar";

import type { DashboardWidgetOption } from "../widgets/types";

import { WidgetPanel } from "./widget-panel";

const desktopMediaQuery = (media: string): MediaQueryList => ({
  addEventListener: () => undefined,
  addListener: () => undefined,
  dispatchEvent: () => false,
  matches: false,
  media,
  onchange: null,
  removeEventListener: () => undefined,
  removeListener: () => undefined,
});

beforeEach(() => {
  vi.stubGlobal("innerWidth", 1280);
  vi.stubGlobal("matchMedia", desktopMediaQuery);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      disconnect() {}
      observe() {}
      unobserve() {}
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const notes: DashboardWidgetOption = {
  category: { id: "@vitnode/core", title: "Core" },
  defaultRows: 2,
  defaultSpan: 2,
  desc: "A private scratchpad.",
  id: "@vitnode/core:notes",
  minSpan: 1,
  title: "Notes",
};

const renderPanel = (onAdd: (widget: DashboardWidgetOption) => void) =>
  render(
    <SidebarProvider>
      <WidgetPanel isOpen onAdd={onAdd} widgets={[notes]} />
    </SidebarProvider>,
  );

describe("the dashboard's widget panel", () => {
  it("adds a widget when it is clicked, not only when it is dragged", () => {
    const onAdd = vi.fn();

    renderPanel(onAdd);
    fireEvent.click(
      screen.getByRole("button", { name: "admin.dashboard.widgets.panel.add" }),
    );

    expect(onAdd).toHaveBeenCalledWith(notes);
  });

  it("announces an empty search and keeps focus when the filter is cleared", () => {
    renderPanel(vi.fn());
    const search = screen.getByRole("searchbox", {
      name: "admin.dashboard.widgets.panel.search",
    });

    fireEvent.change(search, { target: { value: "does-not-exist" } });
    expect(screen.getByRole("status").textContent).toContain(
      "admin.dashboard.widgets.panel.no_results_title",
    );
    fireEvent.click(screen.getByRole("button", { name: "core.global.clear" }));

    expect(document.activeElement).toBe(search);
    expect(screen.queryByRole("status")).toBeNull();
    expect(
      screen.getByRole("button", { name: "admin.dashboard.widgets.panel.add" }),
    ).toBeDefined();
  });

  it("steps aside for the selected widget's properties", () => {
    render(
      <SidebarProvider>
        <WidgetPanel
          isOpen
          onAdd={vi.fn()}
          properties={<section aria-label="Notes properties" />}
          widgets={[notes]}
        />
      </SidebarProvider>,
    );

    expect(
      screen.getByRole("region", { name: "Notes properties" }),
    ).toBeDefined();
    expect(
      screen.queryByRole("button", {
        name: "admin.dashboard.widgets.panel.add",
      }),
    ).toBeNull();
  });
});
