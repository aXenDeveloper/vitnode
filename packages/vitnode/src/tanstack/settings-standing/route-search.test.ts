import { expect, it } from "vitest";

import { normalizeStandingSearch, standingHistoryParams } from "./route-search";

it("keeps allowed standing filters once in URL order and enforces page limits", () => {
  const search = normalizeStandingSearch({
    first: "101",
    page: "10001",
    status: "ended, invalid, active, ended",
    type: "suspension, warning, suspension, unknown",
  });
  expect(search).toEqual({
    first: 100,
    status: "ended,active",
    type: "suspension,warning",
  });
  expect(standingHistoryParams(search)).toMatchObject({
    kind: "suspension,warning",
    page: 1,
    pageSize: 100,
    status: "ended,active",
  });
  expect(
    normalizeStandingSearch({ status: "activeX,,", type: "unknown" }),
  ).toEqual({});
});
