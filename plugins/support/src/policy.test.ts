import { expect, it } from "vitest";

import { allowedDepartments, canChange, firstResponseDue } from "./policy";

it("requires both a verified address and a creation grant, including for billing", () => {
  expect(allowedDepartments(false, true, true)).toEqual([]);
  expect(allowedDepartments(true, false, true)).toEqual([]);
  expect(allowedDepartments(true, true, false)).toEqual([
    "general",
    "technical",
  ]);
  expect(allowedDepartments(true, true, true)).toContain("billing");
});

it("reserves private notes, assignment and priority for staff", () => {
  for (const action of ["note", "priority", "claim"] as const) {
    expect(canChange(false, false, action)).toBe(false);
    expect(canChange(true, false, action)).toBe(true);
    expect(canChange(true, true, action)).toBe(false);
  }
  expect(canChange(false, true, "reply")).toBe(false);
  expect(canChange(false, true, "reopen")).toBe(true);
});

it("measures first reply from creation", () => {
  expect(firstResponseDue(new Date(0), "urgent")).toBe(3600000);
  expect(firstResponseDue(new Date(0), "normal")).toBe(28800000);
});
