import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { KanbanBoard, type KanbanBoardProps } from "./kanban-board";

const task = { id: 1, title: "Check invoice", status: "new" };
const props: KanbanBoardProps<typeof task, string> = {
  label: "Tickets",
  items: [task],
  columns: [
    { id: "new", label: "New" },
    { id: "waiting", label: "Waiting" },
    { id: "closed", label: "Closed" },
  ],
  getKey: item => item.id,
  getColumn: item => item.status,
  renderCard: item => item.title,
  moveLabel: (_, destination) =>
    destination === "closed" ? "Close" : undefined,
};

describe("KanbanBoard", () => {
  it("offers only allowed actions and waits for updated data", () => {
    const onMove = vi.fn();
    const { rerender } = render(<KanbanBoard {...props} onMove={onMove} />);
    const start = screen.getByRole("region", { name: "New" });
    expect(screen.getAllByRole("button")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onMove).toHaveBeenCalledWith(task, "closed");
    expect(within(start).getByText(task.title)).toBeTruthy();
    rerender(
      <KanbanBoard {...props} items={[{ ...task, status: "closed" }]} />,
    );
    expect(within(start).queryByText(task.title)).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("ignores external drops and forbidden destinations", () => {
    const onMove = vi.fn();
    render(<KanbanBoard {...props} onMove={onMove} />);
    const closed = screen.getByRole("region", { name: "Closed" });
    fireEvent.drop(closed);
    fireEvent.dragStart(screen.getByRole("listitem"));
    fireEvent.drop(screen.getByRole("region", { name: "Waiting" }));
    expect(onMove).not.toHaveBeenCalled();
    fireEvent.drop(closed);
    expect(onMove).toHaveBeenCalledWith(task, "closed");
  });
});
