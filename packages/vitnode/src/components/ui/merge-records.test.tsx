import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";

import { MergeRecords } from "./merge-records";

it("keeps each record’s values and notices with its own heading in a read-only comparison", () => {
  render(
    <MergeRecords
      fields={[
        { id: "files", label: "Pliki", source: 0, target: 12, different: true },
      ]}
      source={{ label: "Źródło", name: "Ada", notes: <p>Niezweryfikowane</p> }}
      target={{ label: "Cel", name: "Marta" }}
    />,
  );

  const source = within(screen.getByRole("region", { name: "Źródło" }));
  const target = within(screen.getByRole("region", { name: "Cel" }));

  expect(source.getByText("Ada")).toBeTruthy();
  expect(source.getByText("Niezweryfikowane")).toBeTruthy();
  expect(source.getByText("0")).toBeTruthy();
  expect(target.getByText("Marta")).toBeTruthy();
  expect(target.getByText("12")).toBeTruthy();
  expect(target.queryByText("Niezweryfikowane")).toBeNull();
  expect(screen.getAllByText("Pliki")).toHaveLength(2);
  expect(screen.queryByRole("button")).toBeNull();
});
