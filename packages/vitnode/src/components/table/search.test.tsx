import { act, fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { DataTableNavigationProvider } from "./navigation";
import { SearchDataTable } from "./search";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const Table = () => {
  const [search, setSearch] = React.useState("search=john");

  return (
    <DataTableNavigationProvider
      value={{
        navigate: async next => {
          setSearch(next);
          await Promise.resolve();
        },
        searchParams: new URLSearchParams(search),
      }}
    >
      <SearchDataTable />
      <output>{search}</output>
      <button onClick={() => setSearch("search=mary")} type="button">
        Mary
      </button>
      <button onClick={() => setSearch("")} type="button">
        None
      </button>
    </DataTableNavigationProvider>
  );
};

it("applies pending searches immediately when Enter is pressed", async () => {
  render(<Table />);
  const box = screen.getByRole<HTMLInputElement>("searchbox");

  fireEvent.change(box, { target: { value: "jane" } });
  await act(async () => {
    fireEvent.keyDown(box, { key: "Enter" });
    await Promise.resolve();
  });
  expect(screen.getByRole("status").textContent).toBe("search=jane");
});

it("keeps a term too short to search for, and still follows the URL", async () => {
  render(<Table />);
  const box = screen.getByRole<HTMLInputElement>("searchbox");

  fireEvent.change(box, { target: { value: "jo" } });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(500);
  });
  expect(screen.getByRole("status").textContent).toBe("");
  expect(box.value).toBe("jo");

  fireEvent.click(screen.getByRole("button", { name: "Mary" }));
  expect(box.value).toBe("mary");
  fireEvent.click(screen.getByRole("button", { name: "None" }));
  expect(box.value).toBe("");
});
