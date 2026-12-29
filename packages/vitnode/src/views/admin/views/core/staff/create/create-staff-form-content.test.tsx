import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { CreateStaffFormContent } from "./create-staff-form-content";

describe("staff assignment tabs", () => {
  it.each(["admin", "moderator"] as const)(
    "lets the %s labels wrap before hydration and keeps one tab stop",
    async type => {
      const view = (
        <CreateStaffFormContent
          onCreate={vi.fn()}
          onCreated={vi.fn()}
          searchRoles={vi.fn()}
          searchUsers={vi.fn()}
          type={type}
        />
      );
      const html = new DOMParser().parseFromString(
        renderToString(view),
        "text/html",
      );
      const list = html.querySelector('[data-slot="tabs-list"]');
      expect(list?.classList.contains("overflow-x-auto")).toBe(false);
      const triggers = html.querySelectorAll('[data-slot="tabs-trigger"]');
      expect(triggers).toHaveLength(2);
      for (const trigger of triggers) {
        expect(trigger.classList.contains("whitespace-normal")).toBe(true);
        expect(trigger.classList.contains("min-w-0")).toBe(true);
      }

      render(view);
      const tabList = screen.getByRole("tablist");
      expect(tabList.getAttribute("tabindex")).not.toBe("0");
      const tabs = screen.getAllByRole("tab");
      await waitFor(() => {
        expect(tabs.filter(tab => tab.tabIndex === 0)).toHaveLength(1);
      });
      fireEvent.click(tabs[1]);
      await waitFor(() => {
        expect(tabs[1].getAttribute("aria-selected")).toBe("true");
        expect(tabs.filter(tab => tab.tabIndex === 0)).toHaveLength(1);
      });
    },
  );
});
