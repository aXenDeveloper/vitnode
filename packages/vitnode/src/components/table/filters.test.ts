import { describe, expect, it } from "vitest";

import {
  type FilterDataTable,
  filterSelectionOf,
  nextFilterSelection,
  withFilterSelection,
} from "./filters";

describe("nextFilterSelection", () => {
  it("replaces the value of a single-value filter, and clears it on a second pick", () => {
    expect(nextFilterSelection([], "hidden", true)).toEqual(["hidden"]);
    expect(nextFilterSelection(["hidden"], "visible", true)).toEqual([
      "visible",
    ]);
    expect(nextFilterSelection(["hidden"], "hidden", true)).toEqual([]);
  });

  it("toggles one value of a multi-value filter, keeping the rest", () => {
    expect(nextFilterSelection(["a"], "b")).toEqual(["a", "b"]);
    expect(nextFilterSelection(["a", "b"], "a")).toEqual(["b"]);
  });
});

describe("a single filter that starts on a default value", () => {
  const filter: FilterDataTable = {
    defaultValues: ["active"],
    id: "status",
    label: "Status",
    single: { allLabel: "All" },
  };

  it('keeps "all" in the URL, where no parameter means the default', () => {
    expect(filterSelectionOf(filter, new URLSearchParams())).toEqual([
      "active",
    ]);

    const cleared = withFilterSelection(filter, "status=archived&page=2", []);

    expect(cleared).toBe("status=all");
    expect(filterSelectionOf(filter, new URLSearchParams(cleared))).toEqual([]);
  });

  it("drops the parameter of a filter without a default", () => {
    expect(
      withFilterSelection(
        { ...filter, defaultValues: undefined },
        "status=archived",
        [],
      ),
    ).toBe("");
  });
});
