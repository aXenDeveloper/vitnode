import type { AdminAction, InstructorRole } from "@/contracts";

export const canDelegate = (permissions: string[]) =>
  ["manage", "grade", "enroll", "reports"].every(p => permissions.includes(p));

/** Base editorial rights do not grant student data or access to another author's courses. */
export const staffAccess = (permissions: string[], action: AdminAction) => {
  const allowed = (key: string) => permissions.includes(key);
  const grades = allowed("grade") || allowed("reports");
  const permitted = () => {
    switch (action.type) {
      case "team":
      case "findMember":
      case "assignInstructor":
        return canDelegate(permissions);
      case "grant":
      case "revoke":
        return allowed("enroll");
      case "grade":
        return allowed("grade");
      case "report":
        return action.csv
          ? allowed("export") && allowed("reports")
          : grades || allowed("enroll");
      default:
        return true;
    }
  };
  return {
    granted: allowed("manage") && permitted(),
    all: allowed("all"),
    grades,
  };
};

/** Instructors never inherit AdminCP permissions or access to other courses. */
export const teachingPermissions = (role: InstructorRole): string[] => {
  switch (role) {
    case "owner":
      return [
        "manage",
        "publish",
        "team",
        "enroll",
        "grade",
        "reports",
        "export",
      ];
    case "teacher":
      return ["manage", "publish", "enroll", "grade", "reports"];
    case "editor":
      return ["manage"];
    case "grader":
      return ["grade"];
  }
};

export const teachingAccess = (permissions: string[], action: AdminAction) => {
  const has = (p: string) => permissions.includes(p);
  switch (action.type) {
    case "list":
      return true;
    case "edit":
      return has("manage") || has("grade");
    case "save":
      return has("manage") && (!action.publish || has("publish"));
    case "team":
    case "findMember":
    case "assignInstructor":
      return has("team");
    case "grant":
    case "revoke":
      return has("enroll");
    case "grade":
      return has("grade");
    case "report":
      return action.csv
        ? has("reports") && has("export")
        : has("grade") || has("reports") || has("enroll");
  }
};
