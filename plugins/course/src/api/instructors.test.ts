import { describe, expect, it } from "vitest";

import type { AdminAction } from "@/contracts";

import { demoCourse } from "@/demo";

import {
  staffAccess,
  teachingAccess,
  teachingPermissions,
} from "./permissions";

const courseId = 1;
const team: AdminAction = {
  courseId,
  type: "assignInstructor",
  userId: 2,
  role: "teacher",
};
const save: AdminAction = {
  courseId,
  type: "save",
  revision: 1,
  publish: false,
  draft: demoCourse,
};
const grade: AdminAction = {
  courseId,
  type: "grade",
  revision: 1,
  attemptId: 1,
  points: 1,
  questionId: "a",
  feedback: "Excellent",
};
const report: AdminAction = { courseId, type: "report", page: 1, csv: false };

describe("Teaching assignments", () => {
  it("a grader can mark written work without editorial or delegation rights", () => {
    const grader = teachingPermissions("grader");
    expect(teachingAccess(grader, grade)).toBe(true);
    for (const action of [team, save, { ...report, csv: true }]) {
      expect(teachingAccess(grader, action)).toBe(false);
    }
  });
  it("editing drafts does not imply publication, grading or student data access", () => {
    const editor = teachingPermissions("editor");
    expect(teachingAccess(editor, save)).toBe(true);
    for (const action of [grade, team, report, { ...save, publish: true }]) {
      expect(teachingAccess(editor, action)).toBe(false);
    }
  });
  it("delegation and exports are owner privileges in the teaching workspace", () => {
    const teacher = teachingPermissions("teacher");
    expect(teachingAccess(teacher, { ...save, publish: true })).toBe(true);
    for (const action of [team, { ...report, csv: true }]) {
      expect(teachingAccess(teacher, action)).toBe(false);
      expect(teachingAccess(teachingPermissions("owner"), action)).toBe(true);
    }
  });
  it("a staff author cannot give a co-teacher access they lack", () => {
    expect(staffAccess(["manage", "all"], team).granted).toBe(false);
    expect(
      staffAccess(["manage", "enroll", "reports", "grade"], team).granted,
    ).toBe(true);
  });
});
