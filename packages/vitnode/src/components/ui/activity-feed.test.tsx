import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { ActivityFeed } from "./activity-feed";

it.each([true, false])(
  "exposes event positions before hydration when hasMore is %s",
  hasMore => {
    const events = Array.from({ length: 100 }, (_, id) => ({ id }));
    const markup = renderToStaticMarkup(
      <ActivityFeed
        getKey={event => event.id}
        hasMore={hasMore}
        items={events}
        renderItem={event => <article>{event.id}</article>}
      />,
    );
    const page = new DOMParser().parseFromString(markup, "text/html");
    const rows = page.querySelectorAll("li");

    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThan(events.length);
    rows.forEach((row, index) => {
      expect(row.textContent).toBe(String(index));
      expect(row.getAttribute("aria-posinset")).toBe(String(index + 1));
      expect(row.getAttribute("aria-setsize")).toBe(hasMore ? "-1" : "100");
    });
  },
);
