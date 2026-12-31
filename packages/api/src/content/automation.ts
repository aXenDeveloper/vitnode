/** Decide what a committed record change does to an existing timer. */
export const automationTimer = (
  trigger: "publish" | "idle",
  operation:
    | "create"
    | "delete"
    | "publish"
    | "unpublish"
    | "update"
    | "hide"
    | "unhide"
    | "restore",
  status: unknown,
): "remove" | "keep" | "cancel" | "restart" => {
  if (operation === "delete") return "remove";
  if (operation === "unpublish" || status !== "published") return "cancel";
  if (operation === "publish" || operation === "create") return "restart";
  if (
    trigger === "idle" &&
    (operation === "update" || operation === "restore")
  ) {
    return "restart";
  }
  return "keep";
};

/** A task is authorized by the exact generation currently stored on the record. */
export const automationDue = (
  rule: { generation: string; dueAt: Date | null; ownerId: number | null },
  generation: string,
  now: Date,
) =>
  rule.generation === generation &&
  rule.ownerId !== null &&
  rule.dueAt !== null &&
  rule.dueAt.getTime() <= now.getTime();
