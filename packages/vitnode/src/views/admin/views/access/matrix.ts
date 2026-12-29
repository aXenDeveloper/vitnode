import type {
  ContentAccessAction,
  ContentAccessAudience,
} from "@vitnode/api/content/access/policy";
import type { ContentAccessAdminResponse } from "@vitnode/api/content/access/schemas";

import { CONTENT_ACCESS_ACTIONS } from "@vitnode/api/content/access/const";
import {
  contentAccessRolesAudience,
  isContentAccessAudienceNobody,
} from "@vitnode/api/content/access/policy";

/** One row of the access matrix: guests, signed-in members or a role id. */
export type ContentAccessMatrixRow = "guests" | "members" | number;

type Requirement =
  ContentAccessAdminResponse["report"]["actions"][ContentAccessAction]["requirements"][number];

/**
 * Whether `audience` lets `row` in, before any other rule is counted. The
 * members row stands for any account, so a list of roles never includes it.
 */
export const audienceIncludes = (
  audience: ContentAccessAudience,
  row: ContentAccessMatrixRow,
): boolean => {
  if (audience.mode === "everyone") return true;
  if (row === "guests") {
    return audience.mode === "roles" && audience.includeGuests === true;
  }
  if (audience.mode === "members") return true;
  if (row === "members") return false;

  return audience.roleIds.includes(row);
};

/** Whether `row` is let in only because a wider group above it is. */
export const audienceIncludesViaWiderGroup = (
  audience: ContentAccessAudience,
  row: ContentAccessMatrixRow,
): boolean => {
  if (row === "guests") return false;
  if (audience.mode === "everyone") return true;

  return row !== "members" && audience.mode === "members";
};

/**
 * The audience after ticking (`next`) or unticking one row. Guests and members
 * are separate grants: guests stay as they were whatever happens to members and
 * roles, and roles stay as they were when guests change. Both guests and every
 * member make up everyone. Unticking signed-in members keeps every role,
 * unticking one role out of a wider audience keeps all the others - as a list,
 * so a role created later is not let in by itself.
 */
export const toggleAudienceRow = (
  audience: ContentAccessAudience,
  row: ContentAccessMatrixRow,
  next: boolean,
  roleIds: readonly number[],
): ContentAccessAudience => {
  if (row === "guests") {
    if (audience.mode === "roles") {
      return contentAccessRolesAudience(audience.roleIds, next);
    }

    return { mode: next ? "everyone" : "members" };
  }

  const guests = audienceIncludes(audience, "guests");
  if (row === "members") {
    return next
      ? { mode: guests ? "everyone" : "members" }
      : contentAccessRolesAudience(roleIds, guests);
  }

  const listed = audience.mode === "roles" ? audience.roleIds : roleIds;

  return contentAccessRolesAudience(
    next ? [...listed, row] : listed.filter(id => id !== row),
    guests,
  );
};

/** The audience after ticking or clearing every role at once; guests stay. */
export const toggleAllAudienceRoles = (
  audience: ContentAccessAudience,
  next: boolean,
  roleIds: readonly number[],
): ContentAccessAudience =>
  contentAccessRolesAudience(
    next ? roleIds : [],
    audienceIncludes(audience, "guests"),
  );

/** One rule that lets nobody in, and every other action it closes. */
export interface ContentAccessNobodyRule {
  action: ContentAccessAction;
  /** Actions that need this one, and so are closed with it. */
  closes: ContentAccessAction[];
  /** The scope the rule is set on: this one or an ancestor. */
  scopeId: string;
}

/**
 * The rules that keep everybody out of something in this scope, each once: an
 * inherited rule, or one that blocks four other actions, is still one rule to
 * change.
 */
export const nobodyRulesOf = (
  report: ContentAccessAdminResponse["report"],
): ContentAccessNobodyRule[] => {
  const rules = new Map<string, ContentAccessNobodyRule>();
  for (const action of CONTENT_ACCESS_ACTIONS) {
    for (const requirement of report.actions[action].requirements) {
      if (!isContentAccessAudienceNobody(requirement.audience)) continue;
      const { source } = requirement;
      const scopeId =
        source.kind === "scope" ? source.scopeId : requirement.scopeId;
      const key = `${requirement.action}:${scopeId}`;
      const rule = rules.get(key) ?? {
        action: requirement.action,
        closes: [],
        scopeId,
      };
      if (action !== rule.action && !rule.closes.includes(action)) {
        rule.closes.push(action);
      }
      rules.set(key, rule);
    }
  }

  return [...rules.values()];
};

/**
 * The first rule that still keeps a ticked `row` out of `action`: a parent's
 * rule or an action this one needs first. The cell's own rule never counts -
 * ticking the row already meets it.
 */
export const blockingRequirementOf = ({
  action,
  requirements,
  row,
}: {
  action: ContentAccessAction;
  requirements: readonly Requirement[];
  row: ContentAccessMatrixRow;
}): null | Requirement =>
  requirements.find(
    requirement =>
      !(requirement.via === "self" && requirement.action === action) &&
      !audienceIncludes(requirement.audience, row),
  ) ?? null;
