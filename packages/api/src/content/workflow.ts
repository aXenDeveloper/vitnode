/** A staff-only process. Content publication and visibility are independent. */
export interface ContentWorkflow {
  /** Stable initial state for a record with no workflow history. */
  initial: string;
  /** Stable keys, also used to label entries after a state is retired. */
  states: Record<string, WorkflowLabel>;
  /** Named edges. All writes require edit, with an optional publish gate. */
  transitions: Record<
    string,
    WorkflowLabel & {
      from: readonly string[];
      permission?: "can_edit" | "can_publish";
      to: string;
    }
  >;
  /** Let an editor claim a record and release their own claim. */
  assignments?: boolean;
}

interface WorkflowLabel {
  label?: string;
  labels?: Record<string, string>;
}

const key = /^[a-z][a-z0-9_]{0,62}$/;

/** Validate at registration, before a plugin starts serving requests. */
export const resolveContentWorkflow = (
  workflow: ContentWorkflow | undefined,
  publication: boolean,
): ContentWorkflow | undefined => {
  if (!workflow) return undefined;
  const { states, transitions } = workflow;
  if (!Object.hasOwn(states, workflow.initial)) {
    throw new Error("A workflow must start at a declared state.");
  }
  for (const state of Object.keys(states)) {
    if (!key.test(state)) throw new Error("Use a stable workflow state key.");
  }
  for (const [action, edge] of Object.entries(transitions)) {
    if (
      !key.test(action) ||
      ["claim", "release"].includes(action) ||
      !Object.hasOwn(states, edge.to) ||
      !edge.from.length ||
      edge.from.some(from => from === edge.to || !Object.hasOwn(states, from))
    ) {
      throw new Error(
        `Check the source and destination of workflow action ${action}.`,
      );
    }
    if (
      edge.permission !== undefined &&
      edge.permission !== "can_edit" &&
      !(publication && edge.permission === "can_publish")
    ) {
      throw new Error(
        `Workflow action ${action} requires an unavailable permission.`,
      );
    }
  }
  return workflow;
};

export interface WorkflowPosition {
  assigneeId: number | null;
  state: string;
  version: number;
}

/** All mutations and the action picker share this allowlist. */
export const workflowActions = (
  workflow: ContentWorkflow,
  current: WorkflowPosition,
  actorId: number,
  canPublish: boolean,
): string[] => {
  const actions = Object.entries(workflow.transitions)
    .filter(
      ([, edge]) =>
        edge.from.includes(current.state) &&
        (edge.permission !== "can_publish" || canPublish),
    )
    .map(([name]) => name);
  if (workflow.assignments) {
    if (current.assigneeId === null) actions.push("claim");
    else if (current.assigneeId === actorId || canPublish)
      actions.push("release");
  }
  return actions;
};

/** Apply one action only if the caller still sees the latest workflow version. */
export const advanceWorkflow = (
  workflow: ContentWorkflow,
  current: WorkflowPosition,
  actorId: number,
  canPublish: boolean,
  command: { action: string; version: number },
): WorkflowPosition | "conflict" | "forbidden" => {
  if (current.version !== command.version) return "conflict";
  const { action } = command;
  if (
    !workflowActions(workflow, current, actorId, canPublish).includes(action)
  ) {
    return "forbidden";
  }
  return {
    assigneeId:
      action === "claim"
        ? actorId
        : action === "release"
          ? null
          : current.assigneeId,
    state: workflow.transitions[action]?.to ?? current.state,
    version: current.version + 1,
  };
};
