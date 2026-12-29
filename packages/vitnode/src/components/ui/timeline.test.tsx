import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";

import { Timeline, TimelineItem } from "./timeline";

it("keeps activity in reading order and hides decorative markers", () => {
  render(
    <Timeline aria-label="Activity">
      <TimelineItem marker={<span role="img" aria-label="Clock" />}>
        <button type="button">View changes</button>
      </TimelineItem>
      <TimelineItem>Draft created</TimelineItem>
    </Timeline>,
  );

  const history = within(screen.getByRole("list", { name: "Activity" }));
  const items = history.getAllByRole("listitem");
  expect(items.map(item => item.textContent)).toEqual([
    "View changes",
    "Draft created",
  ]);
  expect(history.queryByRole("img")).toBeNull();
  expect(history.getByRole("button", { name: "View changes" })).toBeTruthy();
});
