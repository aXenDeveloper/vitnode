import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { describe, expect, it, vi } from "vitest";

import { FiltersPanelDataTable } from "./filters-panel";
import { DataTableNavigationProvider } from "./navigation";

describe("filter builder", () => {
  it("stages group changes and applies the remaining groups together on page one", () => {
    const navigate = vi.fn();
    const searchParams = new URLSearchParams(
      "roleId=2,3&deletion=failed&page=4&q=ann",
    );
    render(
      <DataTableNavigationProvider value={{ navigate, searchParams }}>
        <FiltersPanelDataTable
          builder
          filters={[
            {
              id: "deletion",
              label: "Deletion",
              options: [{ label: "Failed", value: "failed" }],
            },
            { id: "roleId", label: "Roles", onSearch: async () => [] },
          ]}
          id="test-filters"
          isOpen
        />
      </DataTableNavigationProvider>,
    );

    const removeButtons = () =>
      screen.getAllByRole("button", { name: /remove_group/ });
    expect(removeButtons()).toHaveLength(2);
    fireEvent.click(removeButtons()[0]);
    const add = screen.getByRole("button", { name: "Deletion" });
    expect(document.activeElement).toBe(add);
    fireEvent.click(add);
    expect(removeButtons()).toHaveLength(2);
    expect(navigate).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole("button", { name: /filters_panel.apply/ }),
    );
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith("roleId=2%2C3&q=ann");
    expect(searchParams.get("deletion")).toBe("failed");
  });
});
