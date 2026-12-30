import { fireEvent, render, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { NotificationPreferences } from "./notification-preferences";

it("changes one mark at a time and leaves locked kinds alone", () => {
  const change = vi.fn();
  const view = render(
    <NotificationPreferences
      channels={[
        { id: "app", label: "In the app" },
        { id: "email", label: "Email" },
      ]}
      kinds={[
        { id: "replies", label: "Replies", personal: true },
        { channels: ["app"], id: "news", label: "News" },
        { id: "security", label: "Security", locked: "Always on" },
      ]}
      label="Notifications"
      notAvailableLabel="Not available"
      onValueChange={change}
      personalLabel="Only what’s for me"
      value={{ news: ["app"], replies: ["app"], security: ["app", "email"] }}
    />,
  );
  const table = within(view.getByRole("grid", { name: "Notifications" }));

  fireEvent.click(table.getByRole("checkbox", { name: "Security, Email" }));
  expect(change).not.toHaveBeenCalled();
  expect(table.queryByRole("checkbox", { name: "News, Email" })).toBeNull();

  fireEvent.click(table.getByRole("checkbox", { name: "Replies, Email" }));
  expect(change).toHaveBeenLastCalledWith({
    news: ["app"],
    replies: ["app", "email"],
    security: ["app", "email"],
  });

  fireEvent.click(view.getByRole("switch", { name: "Only what’s for me" }));
  expect(change).toHaveBeenLastCalledWith({
    news: [],
    replies: ["app"],
    security: ["app", "email"],
  });

  const first = table.getByRole("checkbox", { name: "Replies, In the app" });
  first.focus();
  fireEvent.keyDown(first, { key: "ArrowDown" });
  expect(document.activeElement).toBe(
    table.getByRole("checkbox", { name: "News, In the app" }),
  );
});
