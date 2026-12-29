import type { z } from "zod";

import type { action, department, priority } from "./contract";

export function allowedDepartments(
  verified: boolean,
  create: boolean,
  billing: boolean,
): z.infer<typeof department>[] {
  if (!verified || !create) return [];

  return billing
    ? ["general", "technical", "billing"]
    : ["general", "technical"];
}

export function canChange(
  staff: boolean,
  closed: boolean,
  type: z.infer<typeof action>["type"],
) {
  if (closed) return type === "reopen";
  if (type === "reopen") return false;

  return staff || type === "reply" || type === "close";
}

export function firstResponseDue(
  createdAt: Date,
  level: z.infer<typeof priority>,
) {
  return (
    createdAt.getTime() + { normal: 8, high: 4, urgent: 1 }[level] * 3600000
  );
}
