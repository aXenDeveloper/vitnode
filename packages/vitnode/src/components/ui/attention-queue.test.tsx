import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { AttentionQueue } from "./attention-queue";

it("targets the first visible task and removes stale actions on an empty page", () => {
  const page = (items: { id: number }[]) => (
    <AttentionQueue
      action={task => <a href={`/tasks/${task.id}`}>Review next</a>}
      empty="No matches"
      items={items}
      label="Pending"
      renderItem={task => <span>Task {task.id}</span>}
      total={27}
    />
  );
  const { rerender } = render(page([{ id: 8 }, { id: 2 }]));
  const next = () => screen.getByRole("link", { name: "Review next" });

  expect(next().getAttribute("href")).toBe("/tasks/8");
  expect(
    screen.getByRole("status").querySelector("[data-slot=sliding-number-value]")
      ?.textContent,
  ).toBe("27");
  expect(screen.getAllByRole("listitem").map(row => row.textContent)).toEqual([
    "Task 8",
    "Task 2",
  ]);

  rerender(page([{ id: 2 }]));
  expect(next().getAttribute("href")).toBe("/tasks/2");

  rerender(page([]));
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.queryByRole("list")).toBeNull();
  expect(screen.getByText("No matches")).toBeTruthy();
});
