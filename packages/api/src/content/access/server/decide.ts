import type { SQL } from "drizzle-orm";
import type { Context } from "hono";

import type { ContentId } from "../../ids";
import type { AnyContentModel } from "../../server/model";
import type {
  ContentAccessAction,
  ContentAccessActor,
  ContentAccessDecision,
  ContentAccessFlags,
  ContentAccessRequirement,
} from "../policy";
import type {
  ContentAccessAllowedScopes,
  ContentAccessFamilyState,
} from "./families";
import type { ContentAccessScopeRef } from "./source";

import { contentIdKey } from "../../ids";
import { CONTENT_ACCESS_ACTIONS } from "../const";
import {
  CONTENT_ACCESS_OPEN_FLAGS,
  contentAccessFlagKey,
  decideContentAccess,
} from "../policy";
import { resolveContentAccessActor } from "./actor";
import {
  contentAccessAllowedScopes,
  findContentAccessFamily,
  loadContentAccessFamilyState,
  requirementsOfScope,
} from "./families";
import {
  contentAccessCondition,
  contentAccessScopesForValues,
  contentAccessSourceOf,
  contentRecordAccessScopes,
  isContentAccessOpen,
} from "./source";

// Only reuse a family's state within this batch. The scope order determines
// which denial is reported. A missing family must still deny access.
const loadFamilies = async (
  c: Context,
  groups: Iterable<readonly ContentAccessScopeRef[]>,
) => {
  const ids = new Set<string>();
  for (const scopes of groups) {
    for (const { family } of scopes) ids.add(family);
  }
  const states = new Map<string, ContentAccessFamilyState>();
  await Promise.all(
    [...ids].map(async id => {
      const family = findContentAccessFamily(c, id);
      if (family) states.set(id, await loadContentAccessFamilyState(c, family));
    }),
  );
  return ({ family, scopeId }: ContentAccessScopeRef) =>
    requirementsOfScope(states.get(family) ?? family, scopeId);
};

/**
 * Everything `scopes` ask of an actor for `action`, together. A record in two
 * scopes needs both: this is an intersection, even though one scope's `roles`
 * audience lets in any of its roles.
 */
export const contentAccessRequirementsForScopes = async (
  c: Context,
  scopes: readonly ContentAccessScopeRef[],
  action: ContentAccessAction,
): Promise<ContentAccessRequirement[]> => {
  const requirements = await loadFamilies(c, [scopes]);
  return scopes.flatMap(ref => requirements(ref)(action));
};

/** One decision for `action` over every scope in `scopes`. */
export const decideContentAccessForScopes = async (
  c: Context,
  {
    action,
    actor,
    scopes,
  }: {
    action: ContentAccessAction;
    actor?: ContentAccessActor;
    scopes: readonly ContentAccessScopeRef[];
  },
): Promise<ContentAccessDecision> =>
  decideContentAccess(
    actor ?? (await resolveContentAccessActor(c)),
    await contentAccessRequirementsForScopes(c, scopes, action),
  );

/**
 * Load each access family once for this group of records. Keep decisions
 * separate even when two members follow the same record.
 */
export const readableAccessGroups = async <T>(
  c: Context,
  groups: ReadonlyMap<T, readonly ContentAccessScopeRef[]>,
  actorOf: (key: T) => ContentAccessActor,
  requireView: boolean,
): Promise<boolean> => {
  const requirements = await loadFamilies(c, groups.values());
  for (const [key, refs] of groups) {
    const actor = actorOf(key);
    const rules = refs.map(requirements);
    const allowed = (action: ContentAccessAction) =>
      decideContentAccess(
        actor,
        rules.flatMap(resolve => resolve(action)),
      ).allowed;
    if (!allowed("read") || (requireView && !allowed("view"))) return false;
  }

  return true;
};

/** Every flag for one set of scopes. */
export const contentAccessFlagsForScopes = async (
  c: Context,
  {
    actor,
    scopes,
  }: { actor?: ContentAccessActor; scopes: readonly ContentAccessScopeRef[] },
) => {
  const who = actor ?? (await resolveContentAccessActor(c));
  const requirements = await loadFamilies(c, [scopes]);
  const rules = scopes.map(requirements);
  const denied: Partial<Record<ContentAccessAction, ContentAccessRequirement>> =
    {};
  const flags = scopeFlags(
    who,
    action => rules.flatMap(resolve => resolve(action)),
    denied,
  );

  return { ...flags, denied };
};

const scopeFlags = (
  who: ContentAccessActor,
  requirements: ReturnType<typeof requirementsOfScope>,
  denied?: Partial<Record<ContentAccessAction, ContentAccessRequirement>>,
) => {
  const flags = { ...CONTENT_ACCESS_OPEN_FLAGS };
  for (const action of CONTENT_ACCESS_ACTIONS) {
    const decision = decideContentAccess(who, requirements(action));
    flags[contentAccessFlagKey[action]] = decision.allowed;
    if (denied && !decision.allowed) denied[action] = decision.requirement;
  }

  return flags;
};

/**
 * Each record's flags, from the scopes it belongs to right now. A record
 * missing from the map does not exist. Server-only.
 */
export const contentRecordAccessFlags = async (
  c: Context,
  model: AnyContentModel,
  ids: readonly ContentId[],
  actor?: ContentAccessActor,
): Promise<Map<string, ContentAccessFlags>> => {
  const scopes = await contentRecordAccessScopes(c, model, ids);
  return await flagsForAccessGroups(c, scopes, actor);
};

/** Resolve each distinct scope once for this actor and intersect per record. */
export const flagsForAccessGroups = async <T>(
  c: Context,
  scopes: ReadonlyMap<T, readonly ContentAccessScopeRef[]>,
  actor?: ContentAccessActor,
): Promise<Map<T, ContentAccessFlags>> => {
  const result = new Map<T, ContentAccessFlags>();
  if (!scopes.size) return result;
  const requirements = await loadFamilies(c, scopes.values());
  const byFamily = new Map<string, Map<string, ContentAccessFlags>>();
  let who = actor;
  for (const [key, refs] of scopes) {
    const flags = { ...CONTENT_ACCESS_OPEN_FLAGS };
    for (const ref of refs) {
      let byScope = byFamily.get(ref.family);
      if (!byScope) {
        byScope = new Map();
        byFamily.set(ref.family, byScope);
      }
      let allowed = byScope.get(ref.scopeId);
      if (!allowed) {
        // Read at most once, and only when a record has a scope.
        // react-doctor-disable-next-line react-doctor/async-await-in-loop
        who ??= await resolveContentAccessActor(c);
        allowed = scopeFlags(who, requirements(ref));
        byScope.set(ref.scopeId, allowed);
      }
      for (const action of CONTENT_ACCESS_ACTIONS) {
        const flag = contentAccessFlagKey[action];
        flags[flag] &&= allowed[flag];
      }
    }
    result.set(key, flags);
  }

  return result;
};

/** Whether `actor` may perform `action` on one record. `false` when it does not exist. */
export const canAccessContentRecord = async (
  c: Context,
  {
    action,
    actor,
    id,
    model,
  }: {
    action: ContentAccessAction;
    actor?: ContentAccessActor;
    id: ContentId;
    model: AnyContentModel;
  },
): Promise<boolean> => {
  if (!contentAccessSourceOf(c, model)) return true;
  const scopes = (await contentRecordAccessScopes(c, model, [id])).get(
    contentIdKey(id),
  );
  if (!scopes) return false;

  return (await decideContentAccessForScopes(c, { action, actor, scopes }))
    .allowed;
};

/**
 * The server-side access API for one request: who is asking, what they may
 * do with a record or a scope, and the SQL that limits a custom query to the
 * records they may read. Every decision reads the current roles, rules and
 * scope tree; nothing a client sent is trusted. Server-only.
 *
 * Only the internal system actor skips rules. Staff permissions grant nothing here: a
 * moderator reads a restricted scope on the public site only when an access
 * rule lets one of their roles in.
 *
 * @example
 * ```ts
 * import { createContentAccess } from "@vitnode/api/content/server";
 *
 * const access = createContentAccess(c);
 * const where = await access.condition(topicContent, "read");
 * const rows = await c.get("db").select().from(topics).where(where);
 * ```
 */
export const createContentAccess = (c: Context) => ({
  /** The current viewer, resolved once per request. */
  actor: async (): Promise<ContentAccessActor> =>
    await resolveContentAccessActor(c),
  /** The scopes of one family that allow `action`. An unknown family allows none. */
  allowedScopes: async (
    familyId: string,
    action: ContentAccessAction,
  ): Promise<ContentAccessAllowedScopes> => {
    const family = findContentAccessFamily(c, familyId);
    if (!family) return { all: false, ids: [] };

    return await contentAccessAllowedScopes(c, {
      action,
      actor: await resolveContentAccessActor(c),
      family,
    });
  },
  /** Whether the viewer may perform `action` on one record. */
  canRecord: async (
    model: AnyContentModel,
    id: ContentId,
    action: ContentAccessAction,
  ): Promise<boolean> => await canAccessContentRecord(c, { action, id, model }),
  /** Whether the viewer may perform `action` in one scope of a family. */
  canScope: async (
    familyId: string,
    scopeId: number | string,
    action: ContentAccessAction,
  ): Promise<boolean> =>
    (
      await decideContentAccessForScopes(c, {
        action,
        scopes: [{ family: familyId, scopeId: String(scopeId) }],
      })
    ).allowed,
  /** A `WHERE` condition limiting `model`'s rows to what the viewer may act on, or `undefined`. */
  condition: async (
    model: AnyContentModel,
    action: ContentAccessAction,
  ): Promise<SQL | undefined> => await contentAccessCondition(c, model, action),
  /** Flags per record id key. */
  flags: async (
    model: AnyContentModel,
    ids: readonly ContentId[],
  ): Promise<Map<string, ContentAccessFlags>> =>
    await contentRecordAccessFlags(c, model, ids),
  /** Whether no rule can change what anybody reads of `model`: safe to share a cache. */
  isOpen: async (model: AnyContentModel): Promise<boolean> =>
    await isContentAccessOpen(c, model),
  /** The scopes a record would belong to with these values. */
  scopesFor: async (
    model: AnyContentModel,
    values: Record<string, unknown>,
  ): Promise<ContentAccessScopeRef[] | null> =>
    await contentAccessScopesForValues(c, model, values),
});

export type ContentAccess = ReturnType<typeof createContentAccess>;
