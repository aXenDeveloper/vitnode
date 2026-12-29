import { fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { AdminWarningThreshold } from "./warnings-admin-api";

import { WarningThresholdsContent } from "./warning-thresholds-content";

const threshold: AdminWarningThreshold = {
  action: "suspend_indefinite",
  durationMinutes: null,
  enabled: true,
  id: 1,
  points: 10,
  updatedAt: new Date(0).toISOString(),
};

const thresholdsView = (
  thresholds: AdminWarningThreshold[],
  canEdit: boolean,
  onOpenSheet = vi.fn(),
) => (
  <WarningThresholdsContent
    canEdit={canEdit}
    onDelete={vi.fn()}
    onOpenSheet={onOpenSheet}
    onSave={vi.fn()}
    onSheetOpenChange={vi.fn()}
    sheet={{ mode: "create" }}
    sheetOpen={false}
    thresholds={thresholds}
  />
);

describe("warning threshold table", () => {
  it("fits the empty state without reserving a pinned column on the server", () => {
    const html = new DOMParser().parseFromString(
      renderToString(thresholdsView([], true)),
      "text/html",
    );
    const table = html.querySelector("#warning-thresholds-table");
    expect(table?.classList.contains("max-sm:table-fixed")).toBe(true);
    expect(table?.querySelector("[data-pinned]")).toBeNull();
    expect(table?.querySelector("td")?.getAttribute("colspan")).toBe("3");
    expect(table?.querySelectorAll("th")).toHaveLength(3);
    for (const heading of html.querySelectorAll("th")) {
      expect(heading.classList.contains("whitespace-normal")).toBe(true);
    }
  });

  it("only reserves controls for editable rows, without a second tab stop", () => {
    const { rerender } = render(thresholdsView([threshold], false));
    const table = screen.getByRole("table");
    expect(table.querySelector("[data-pinned]")).toBeNull();
    expect(table.parentElement?.getAttribute("tabindex")).not.toBe("0");

    const onOpenSheet = vi.fn();
    rerender(thresholdsView([threshold], true, onOpenSheet));
    fireEvent.click(
      screen.getByRole("button", {
        name: "admin.moderation.warning_thresholds.edit",
      }),
    );
    expect(onOpenSheet).toHaveBeenCalledWith({ mode: "edit", threshold });
  });
});
