import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { SignedInDevices } from "./signed-in-devices";

it("puts an unusual device first and keeps the current one without an action", () => {
  const page = document.createElement("div");
  const devices = [
    { deviceType: "desktop", isCurrent: true, name: "Desktop", publicId: "a" },
    {
      deviceType: "mobile",
      isCurrent: false,
      name: "Phone",
      publicId: "b",
      unusual: "New browser",
    },
  ] as const;
  page.innerHTML = renderToStaticMarkup(
    <SignedInDevices
      devices={devices}
      labels={{ current: "This device" }}
      renderAction={(_, nameId) => (
        <button aria-describedby={nameId} type="button">
          Sign out
        </button>
      )}
      renderDetails={() => "Yesterday"}
      renderName={device => device.name}
    />,
  );
  const [unusual, current] = page.querySelectorAll("li");
  expect(current?.textContent).toContain("This device");
  expect(current?.querySelector("button")).toBeNull();
  expect(unusual?.textContent).toContain("New browser");
  const name = unusual?.querySelector("[id]");
  expect(name?.textContent).toBe("Phone");
  expect(
    unusual?.querySelector("button")?.getAttribute("aria-describedby"),
  ).toBe(name?.id);
});
