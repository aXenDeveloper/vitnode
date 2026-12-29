import { describe, expect, it, vi } from "vitest";

import { glideColumnsDataTable } from "./column-motion";

describe("column glide", () => {
  it("measures rows before animating only visible, unpinned cells", () => {
    const table = document.createElement("table");
    const cells = "<tr><td data-pinned></td><td></td></tr>";
    table.innerHTML = `<tbody>${cells.repeat(4)}</tbody>`;
    const events: string[] = [];
    const viewport = window.innerHeight;
    const offsets = [-40, -10, viewport - 10, viewport];
    const rows = Array.from(table.querySelectorAll("tr"));
    for (const [index, row] of rows.entries()) {
      vi.spyOn(row, "getBoundingClientRect").mockImplementation(() => {
        events.push("read");
        return new DOMRect(0, offsets[index], 100, 40);
      });
      for (const cell of row.querySelectorAll("td")) {
        Object.defineProperty(cell, "animate", {
          value: () => {
            const pinned = cell.hasAttribute("data-pinned");
            events.push(pinned ? "pinned" : String(index));
          },
        });
      }
    }

    expect(glideColumnsDataTable(table, [0, 100], [0, 100])).toHaveLength(0);
    expect(events).toEqual([]);
    expect(glideColumnsDataTable(table, [0, 100], [10, 110])).toHaveLength(2);
    expect(events).toEqual(["read", "read", "read", "read", "1", "2"]);
  });
});
