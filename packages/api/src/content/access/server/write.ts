import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, eq } from "drizzle-orm";

import type { AuditActor } from "../../../lib/audit/context";
import type { ContentId } from "../../ids";
import type { ContentActor } from "../../revisions";
import type { ContentHistoricalMaintenance } from "../../server/historical-effects";
import type { ContentDatabase } from "../../server/service";
import type {
  ContentAccessAction,
  ContentAccessOverrides,
  ContentAccessScopeRules,
} from "../policy";
import type { ContentAccessFamily } from "./families";

import { core_content_containers } from "../../../database/content-containers";
import { contentIdFromKey } from "../../ids";
import { contentDefinitionOf } from "../../server/model";
import { CONTENT_ACCESS_ACTIONS } from "../const";
import { ContentAccessRulesError } from "../errors";
import {
  contentAccessScopeRulesOf,
  isContentAccessAudienceOpen,
  sameContentAccessAudience,
  zodContentAccessAudience,
} from "../policy";
import { contentAccessAttachmentSupport } from "./attachments";
import { recordContentAccessUpdate } from "./audit";
import { findContentAccessFamily } from "./families";
import { forgetContentAccessState } from "./invalidate";
import { readContentAccessRules, replaceContentAccessRules } from "./rules";

/**
 * Checks rules with every action answered and turns them into what is stored.
 * Runs before any query.
 *
 * @throws {ContentAccessRulesError} `invalidAccess`
 */
export const parseContentAccessScopeRules = (
  family: string,
  rules: ContentAccessScopeRules,
): ContentAccessOverrides => {
  const refuse = (message: string, action?: ContentAccessAction): never => {
    throw new ContentAccessRulesError(message, {
      action,
      code: "invalidAccess",
      family,
    });
  };
  if (typeof rules !== "object" || rules === null || Array.isArray(rules)) {
    return refuse("Access rules are an object with one key per action.");
  }
  const given = rules as Record<string, unknown>;
  const unknown = Object.keys(given).find(
    key => !(CONTENT_ACCESS_ACTIONS as readonly string[]).includes(key),
  );
  if (unknown !== undefined) refuse(`"${unknown}" is not an access action.`);

  const overrides: ContentAccessOverrides = {};
  for (const action of CONTENT_ACCESS_ACTIONS) {
    const value = given[action];
    if (value === "inherit") continue;
    const parsed = zodContentAccessAudience.safeParse(value);
    if (!parsed.success) {
      return refuse(
        value === undefined
          ? `"${action}" is missing. Give it an audience, or "inherit".`
          : `"${action}" is not an audience or "inherit": ${parsed.error.issues[0].message}.`,
        action,
      );
    }
    overrides[action] = parsed.data;
  }

  return overrides;
};

const changedActionsOf = (
  before: ContentAccessOverrides,
  after: ContentAccessOverrides,
): ContentAccessAction[] =>
  CONTENT_ACCESS_ACTIONS.filter(action => {
    const old = before[action];
    const next = after[action];
    if (!old || !next) return old !== next;

    return !sameContentAccessAudience(old, next);
  });

/**
 * Stores one scope's rules with their audit entry, given what is stored now.
 * Answers what changed; nothing is written when nothing did.
 *
 * @throws {ContentAccessRulesError} `unknownRole` or `unsupportedStorage`
 */
export const storeContentAccessRules = async (
  c: Context,
  tx: ContentDatabase,
  {
    actor,
    after,
    before,
    family,
    scopeId,
  }: {
    actor?: AuditActor;
    after: ContentAccessOverrides;
    before: ContentAccessOverrides;
    family: ContentAccessFamily;
    scopeId: string;
  },
): Promise<ContentAccessAction[]> => {
  const changedActions = changedActionsOf(before, after);
  if (changedActions.length === 0) return [];

  // Only private storage can keep anybody from downloading, so refuse the
  // rule without it. One saved earlier may stay, so editing another action
  // neither fails nor has to drop it.
  const download = after.downloadAttachments;
  if (
    download &&
    changedActions.includes("downloadAttachments") &&
    !isContentAccessAudienceOpen(download) &&
    !contentAccessAttachmentSupport(c).privateStorage
  ) {
    throw new ContentAccessRulesError(
      "The storage adapter cannot keep files private, so attachment downloads cannot be restricted.",
      {
        action: "downloadAttachments",
        code: "unsupportedStorage",
        family: family.id,
      },
    );
  }

  await replaceContentAccessRules(tx, {
    family: family.id,
    overrides: after,
    scopeId,
    within: async inner => {
      await recordContentAccessUpdate(c, inner, {
        actor,
        after,
        before,
        changedActions,
        family,
        scopeId,
      });
    },
  });
  forgetContentAccessState(c);

  return changedActions;
};

/** Whether the scope exists. Locks it, so rules are replaced one after another. */
const lockScope = async (
  tx: ContentDatabase,
  { id: familyId, kind, model }: ContentAccessFamily,
  scopeId: string,
): Promise<boolean> => {
  if (kind === "container") {
    const id = contentIdFromKey("serial", scopeId);
    if (id === null) return false;
    const [row] = await tx
      .select({ id: core_content_containers.id })
      .from(core_content_containers)
      .where(
        and(
          eq(core_content_containers.id, Number(id)),
          eq(core_content_containers.definitionId, familyId),
        ),
      )
      .limit(1)
      .for("no key update");

    return row !== undefined;
  }

  if (!model) return false;
  const itemId = contentIdFromKey(
    contentDefinitionOf(model).idStrategy,
    scopeId,
  );
  if (itemId === null) return false;
  const table: PgTable = model.table;
  const { id } = model.columns as Record<string, PgColumn>;
  const [row] = await tx
    .select({ id })
    .from(table)
    .where(eq(id, itemId))
    .limit(1)
    .for("no key update");

  return row !== undefined;
};

export type AppliedContentAccessRules =
  | { changedActions: ContentAccessAction[]; status: "applied" | "unchanged" }
  | { current: ContentAccessOverrides; status: "conflict" };

/**
 * Replaces the rules of a scope that exists, in one transaction. The AdminCP
 * route and {@link setContentAccessRules} share it. Without `expected`, the
 * last save wins.
 *
 * @throws {ContentAccessRulesError}
 */
export const applyContentAccessRules = async (
  c: Context,
  db: ContentDatabase,
  {
    actor,
    expected,
    family,
    overrides,
    scopeId,
  }: {
    actor?: AuditActor;
    expected?: ContentAccessOverrides;
    family: ContentAccessFamily;
    overrides: ContentAccessOverrides;
    scopeId: string;
  },
): Promise<AppliedContentAccessRules> =>
  await db.transaction(async tx => {
    if (!(await lockScope(tx, family, scopeId))) {
      throw new ContentAccessRulesError("The scope does not exist.", {
        code: "notFound",
        family: family.id,
      });
    }

    const before =
      (await readContentAccessRules(tx, family.id, [scopeId])).get(scopeId) ??
      {};
    if (
      expected &&
      changedActionsOf(before, overrides).length > 0 &&
      changedActionsOf(before, expected).length > 0
    ) {
      return { current: before, status: "conflict" };
    }

    const changedActions = await storeContentAccessRules(c, tx, {
      actor,
      after: overrides,
      before,
      family,
      scopeId,
    });

    return {
      changedActions,
      status: changedActions.length > 0 ? "applied" : "unchanged",
    };
  });

/** What is left to do once a scope or its rules are committed. */
export const contentAccessMaintenance = (
  { id, pluginId }: Pick<ContentAccessFamily, "id" | "pluginId">,
  scopeId: string,
): ContentHistoricalMaintenance => ({
  contentTypeId: id,
  itemId: scopeId,
  pluginId,
  v: 1,
  work: ["access"],
});

/** One scope of a family with access rules. */
export interface ContentAccessRulesTarget {
  /**
   * The container collection, such as `forum.forums`, or the scope content
   * type, such as `blog.category`.
   */
  family: string;
  scopeId: ContentId;
}

export interface ContentAccessRulesWriteOptions {
  /** Who changes them, for the audit log. */
  actor: ContentActor;
  /**
   * The rules you believe are stored, usually the ones you wrote last. `null`
   * when the scope has none of its own. Anything else was changed by somebody
   * since and answers `conflict`. Never read the rules and pass them back
   * automatically: that is what overwrites an administrator's decision.
   */
  expected: ContentAccessScopeRules | null;
}

/**
 * - `applied`: the rules were replaced. Do the `maintenance` after the commit.
 * - `unchanged`: these rules are stored already. Nothing was written.
 * - `conflict`: nothing was written. `current` differs from both the request
 *   and `expected`.
 */
export type ContentAccessRulesResult =
  | { current: ContentAccessScopeRules; status: "conflict" }
  | {
      changedActions: ContentAccessAction[];
      maintenance: ContentHistoricalMaintenance;
      status: "applied";
    }
  | { status: "unchanged" };

/**
 * Replaces the access rules of a container or another scope in the caller's
 * transaction, with the checks and the audit entry of a save in the AdminCP.
 * For trusted server code such as an import: it checks no staff permission.
 *
 * Every action needs an answer, an audience or `inherit`. An audience only
 * lists who gets in. When a source also denies somebody, work out which roles
 * are left, or use `{ mode: "roles", roleIds: [] }`, which lets nobody in.
 *
 * It emits no event and expires no cache, because the caller's transaction may
 * still roll back. Until `maintenance` ran, cached pages can show what the new
 * rules hide. Store it with `dispatchContentHistoricalMaintenance` in the same
 * transaction, or pass it to `runContentHistoricalMaintenance` after the
 * commit. Server-only.
 *
 * @throws {ContentAccessRulesError} When the rules can't be stored; branch on
 * `code`. The transaction stays usable.
 *
 * @example
 * ```ts
 * const result = await setContentAccessRules(
 *   c,
 *   tx,
 *   { family: "forum.forums", scopeId: forumId },
 *   {
 *     view: { mode: "everyone" },
 *     read: { mode: "members" },
 *     create: { mode: "roles", roleIds: [editors] },
 *     comment: "inherit",
 *     downloadAttachments: { mode: "members" },
 *   },
 *   { actor: CONTENT_SYSTEM_ACTOR, expected: imported.rules },
 * );
 * if (result.status === "applied") {
 *   await dispatchContentHistoricalMaintenance(c, [result.maintenance], { tx });
 * }
 * ```
 */
export const setContentAccessRules = async (
  c: Context,
  tx: ContentDatabase,
  target: ContentAccessRulesTarget,
  rules: ContentAccessScopeRules,
  { actor, expected }: ContentAccessRulesWriteOptions,
): Promise<ContentAccessRulesResult> => {
  const family = findContentAccessFamily(c, target.family);
  if (!family) {
    throw new ContentAccessRulesError("This collection has no access rules.", {
      code: "notFound",
      family: target.family,
    });
  }
  const scopeId = String(target.scopeId);
  const result = await applyContentAccessRules(c, tx, {
    actor,
    expected:
      expected === null
        ? {}
        : parseContentAccessScopeRules(family.id, expected),
    family,
    overrides: parseContentAccessScopeRules(family.id, rules),
    scopeId,
  });

  switch (result.status) {
    case "applied":
      return {
        changedActions: result.changedActions,
        maintenance: contentAccessMaintenance(family, scopeId),
        status: "applied",
      };
    case "conflict":
      return {
        current: contentAccessScopeRulesOf(result.current),
        status: "conflict",
      };
    case "unchanged":
      return { status: "unchanged" };
  }
};
