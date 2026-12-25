import type { AdminAction } from "@/contracts";

/** Base editorial rights do not grant student data or access to another author's courses. */
export const staffAccess = (permissions: string[], action: AdminAction) => {
  const allowed = (key: string) => permissions.includes(key);
  const grades = allowed("grade") || allowed("reports");
  const permitted = () => {
    switch (action.type) {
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
