import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { SubscriptionManager } from "./subscription-manager";

it("shows progress and the fallback role only for a finite grant", () => {
  const grant = {
    id: 1,
    name: "Contributor",
    outcome: "Returns to Member",
    startsAt: "2027-01-01T00:00:00Z",
    endsAt: "2027-01-11T00:00:00Z",
    schedule: "Ends Jan 11",
  };
  const page = document.createElement("div");
  page.innerHTML = renderToStaticMarkup(
    <SubscriptionManager
      empty="No roles"
      now={new Date("2027-01-06T00:00:00Z")}
      items={[
        grant,
        {
          ...grant,
          id: 2,
          name: "Editor",
          endsAt: null,
          schedule: "No end date",
        },
      ]}
    />,
  );
  const rows = page.querySelectorAll("li");
  expect(
    rows[0]
      ?.querySelector('[role="progressbar"]')
      ?.getAttribute("aria-valuenow"),
  ).toBe("50");
  expect(rows[0]?.textContent).toContain(grant.outcome);
  expect(rows[1]?.textContent).toContain("No end date");
  expect(rows[1]?.querySelector("time, [role=progressbar]")).toBeNull();
  expect(rows[1]?.textContent).not.toContain(grant.outcome);
  expect(page.querySelector("button")).toBeNull();
});

it("uses the identity illustration when there are no grants", () => {
  const page = document.createElement("div");
  page.innerHTML = renderToStaticMarkup(
    <SubscriptionManager empty="No roles" items={[]} now={new Date(0)} />,
  );
  expect(page.querySelector('[data-illustration="identity"] svg')).toBeTruthy();
  expect(page.textContent).toContain("No roles");
  expect(page.querySelector("li, time, button")).toBeNull();
});
