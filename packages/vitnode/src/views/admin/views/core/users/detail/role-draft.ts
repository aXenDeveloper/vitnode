import type { TemporaryPrimaryRole } from "@/views/admin/views/core/users/users-mutations";

/** What happens to a temporary primary role when another one takes its place. */
export type TemporaryAnswer = "end" | "keep" | "wait";

export interface RoleDraft {
  /** The role picked as primary, also while it waits for a temporary one. */
  primaryId: number;
  secondaryIds: number[];
  /** Whether the new primary role waits; `null` until the admin was asked. */
  waits: boolean | null;
}

/** The roles the member had when the editor opened. */
export interface InitialRoles {
  primaryId: number;
  secondaryIds: number[];
}

export const initialRoleDraft = (initial: InitialRoles): RoleDraft => ({
  ...initial,
  waits: null,
});

/**
 * Makes `roleId` the primary role. The one before goes back to where it was:
 * secondary if the member held it that way, otherwise off the list - and a
 * temporary one (the initial primary role) wherever `answer` says. Going back
 * to the initial primary role forgets the answer.
 */
export const withPrimaryRole = (
  draft: RoleDraft,
  initial: InitialRoles,
  roleId: number,
  answer?: TemporaryAnswer,
): RoleDraft => {
  const demoted = draft.primaryId;
  const secondaryIds = draft.secondaryIds.filter(id => id !== roleId);
  if (
    demoted !== roleId &&
    demoted !== initial.primaryId &&
    initial.secondaryIds.includes(demoted)
  ) {
    secondaryIds.push(demoted);
  }
  if (roleId === initial.primaryId) {
    return { primaryId: roleId, secondaryIds, waits: null };
  }
  if (answer === "keep" && !secondaryIds.includes(initial.primaryId)) {
    secondaryIds.unshift(initial.primaryId);
  }

  return {
    primaryId: roleId,
    secondaryIds,
    waits: answer === undefined ? draft.waits : answer === "wait",
  };
};

export const isRoleDraftChanged = (
  draft: RoleDraft,
  initial: InitialRoles,
): boolean => {
  const initialSecondaryIds = new Set(initial.secondaryIds);

  return (
    draft.primaryId !== initial.primaryId ||
    draft.secondaryIds.length !== initial.secondaryIds.length ||
    draft.secondaryIds.some(id => !initialSecondaryIds.has(id))
  );
};

/** The API's `temporaryPrimaryRole` for a draft that replaces a temporary primary role. */
export const temporaryPrimaryRoleOf = (
  draft: RoleDraft,
  initial: InitialRoles,
): TemporaryPrimaryRole => {
  if (draft.waits) return "base";

  return draft.secondaryIds.includes(initial.primaryId)
    ? "to_secondary"
    : "end_grant";
};
