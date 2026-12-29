import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { SignedInDevices } from "./signed-in-devices";

it("reserves sign-out for other devices and associates the action with the device name", () => {
  const page = document.createElement("div");
  page.innerHTML = renderToStaticMarkup(
    <SignedInDevices
      devices={[
        {
          publicId: "a",
          deviceType: "desktop",
          ipAddress: "192.0.2.1",
          isCurrent: true,
          name: "Desktop",
        },
        {
          publicId: "b",
          deviceType: "mobile",
          ipAddress: "2001:db8::1",
          isCurrent: false,
          name: "Phone",
        },
      ]}
      labels={{
        activeNow: "Active now",
        expires: "Expires",
        ipAddress: "IP",
        lastActive: "Last active",
      }}
      renderAction={(_, nameId) => (
        <button aria-describedby={nameId} type="button">
          Sign out
        </button>
      )}
      renderExpiry={() => "Tomorrow"}
      renderLastActive={() => "Yesterday"}
      renderName={device => device.name}
    />,
  );
  const [current, other] = page.querySelectorAll("li");
  expect(current?.textContent).toContain("Active now");
  expect(current?.textContent).not.toContain("Yesterday");
  expect(current?.querySelector("button")).toBeNull();
  expect(other?.textContent).toContain("Yesterday");
  expect(other?.textContent).toContain("2001:db8::1");
  const name = other?.querySelector("[id]");
  expect(name?.textContent).toBe("Phone");
  expect(other?.querySelector("button")?.getAttribute("aria-describedby")).toBe(
    name?.id,
  );
});
