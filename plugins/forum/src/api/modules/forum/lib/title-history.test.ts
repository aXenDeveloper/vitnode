import { expect, it } from "vitest";

import { titleChanges } from "./title-history";

const row = (version: number, title: string, historical = false) => ({
  version,
  title,
  historical,
  actorUserId: null,
  id: version,
  at: "2026-01-01",
});
it("returns only actual title changes, including a return to the original title", () => {
  expect(
    titleChanges([row(4, "A"), row(3, "B"), row(2, "B"), row(1, "A")]),
  ).toMatchObject([
    { before: "B", after: "A" },
    { before: "A", after: "B" },
  ]);
});
it("never guesses a title across missing revisions or presents an import correction as an edit", () => {
  expect(titleChanges([row(6, "A"), row(4, "B", true), row(3, "C")])).toEqual(
    [],
  );
});
