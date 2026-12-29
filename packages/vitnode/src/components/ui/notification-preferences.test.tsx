import { fireEvent, render, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import {
  NotificationPreferenceChannel,
  NotificationPreferences,
} from "./notification-preferences";

it("keeps locked delivery channels and frequency controls independent of the switch", () => {
  const changeEmail = vi.fn();
  const changeList = vi.fn();
  const view = render(
    <NotificationPreferences label="Replies">
      <NotificationPreferenceChannel
        checked
        disabled
        label="Notification list"
        onCheckedChange={changeList}
      />
      <NotificationPreferenceChannel
        checked
        description="Daily digest"
        label="Email"
        onCheckedChange={checked => {
          changeEmail(checked);
        }}
      >
        <button type="button">Frequency</button>
      </NotificationPreferenceChannel>
    </NotificationPreferences>,
  );

  const group = within(view.getByRole("group", { name: "Replies" }));
  fireEvent.click(group.getByRole("switch", { name: "Notification list" }));
  fireEvent.click(group.getByRole("button", { name: "Frequency" }));
  expect(changeList).not.toHaveBeenCalled();
  expect(changeEmail).not.toHaveBeenCalled();

  const email = group.getByRole("switch", {
    description: "Daily digest",
    name: "Email",
  });
  fireEvent.click(email);
  expect(changeEmail).toHaveBeenCalledWith(false);
  expect(email.getAttribute("aria-checked")).toBe("true");
});
