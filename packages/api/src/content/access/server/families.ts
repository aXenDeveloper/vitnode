import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { eq } from "drizzle-orm";

import type { AnyContentContainerDefinition } from "../../containers/types";
import type { AnyContentModel } from "../../server/model";
import type {
  ContentAccessAction,
  ContentAccessActor,
  ContentAccessDefaultsInput,
  ContentAccessRequirement,
  ContentAccessScopeLayer,
} from "../policy";
import type { ContentAccessRuleMap } from "./rules";

import { core_content_containers } from "../../../database/content-containers";
import { createRequestMemo } from "../../../lib/request-scope";
import { contentDefinitionOf } from "../../server/model";
import { CONTENT_ACCESS_ACTIONS } from "../const";
import {
  CONTENT_ACCESS_DENY_ALL,
  contentAccessRequirements,
  decideContentAccess,
  isContentAccessAudienceOpen,
} from "../policy";
import { loadContentAccessRules } from "./rules";

/**
 * A set of access scopes that share one rule store: a container collection
 * (`kind: "container"`, nested) or a content type declared with
 * `access: { scope }` (`kind: "contentType"`, flat).
 */
export interface ContentAccessFamily {
  container?: AnyContentContainerDefinition;
  defaults: ContentAccessDefaultsInput;
  id: string;
  kind: "container" | "contentType";
  model?: AnyContentModel;
  pluginId: string;
}

/** Every access-enabled scope family of the running app. */
export const listContentAccessFamilies = (
  c: Context,
): ContentAccessFamily[] => {
  const core = c.get("core");
  const families: ContentAccessFamily[] = [];
  for (const { definition: container, pluginId } of core?.contentContainers ??
    []) {
    if (container.access?.enabled)
      families.push({
        container,
        defaults: container.access.defaults,
        id: container.id,
        kind: "container",
        pluginId,
      });
  }
  for (const { model, pluginId } of core?.contentModels ?? []) {
    const { id, access } = contentDefinitionOf(model);
    if (access?.scope.enabled)
      families.push({
        defaults: access.scope.defaults,
        id,
        kind: "contentType",
        model,
        pluginId,
      });
  }
  return families;
};

export const findContentAccessFamily = (
  c: Context,
  id: string,
): ContentAccessFamily | undefined =>
  listContentAccessFamilies(c).find(family => family.id === id);

/** One family's structure and rules, as one request sees them. */
export interface ContentAccessFamilyState {
  family: ContentAccessFamily;
  /** Scope id -> parent scope id (`null` at the root). */
  parents: Map<string, null | string>;
  rules: ContentAccessRuleMap;
}

const states = createRequestMemo<ContentAccessFamilyState>();

const loadScopes = async (
  c: Context,
  family: ContentAccessFamily,
): Promise<Map<string, null | string>> => {
  // Read live, not from the cached container tree: a move has to change who
  // may read a subtree on the very next request.
  if (family.kind === "container") {
    const rows = await c
      .get("db")
      .select({
        id: core_content_containers.id,
        parentId: core_content_containers.parentId,
      })
      .from(core_content_containers)
      .where(eq(core_content_containers.definitionId, family.id));

    return new Map(
      rows.map(row => [
        String(row.id),
        row.parentId === null ? null : String(row.parentId),
      ]),
    );
  }

  const model = family.model;
  if (!model) return new Map();
  const columns = model.columns as Record<string, PgColumn>;
  const table: PgTable = model.table;
  const rows = await c.get("db").select({ id: columns.id }).from(table);

  return new Map(rows.map(row => [String(row.id), null]));
};

export const loadContentAccessFamilyState = async (
  c: Context,
  family: ContentAccessFamily,
): Promise<ContentAccessFamilyState> =>
  await states.get(c, family.id, async () => {
    const [parents, rules] = await Promise.all([
      loadScopes(c, family),
      loadContentAccessRules(c, family.id),
    ]);

    return { family, parents, rules };
  });
/** Drops every state this request read, after it changed rules or scopes. */
export const forgetContentAccessFamilyStates = (c: Context): void => {
  states.forget(c);
};

/** The scope then its ancestors, nearest first, or `null` for an unknown scope. */
export const contentAccessChainOf = (
  state: ContentAccessFamilyState,
  scopeId: string,
): ContentAccessScopeLayer[] | null => {
  if (!state.parents.has(scopeId)) return null;

  const chain: ContentAccessScopeLayer[] = [];
  const seen = new Set<string>();
  let next: null | string = scopeId;
  while (next !== null && !seen.has(next) && state.parents.has(next)) {
    seen.add(next);
    chain.push({ id: next, overrides: state.rules.get(next) ?? {} });
    next = state.parents.get(next) ?? null;
  }

  return chain;
};

/**
 * What one scope asks of an actor for `action`. A scope that does not exist
 * (deleted, or an id nobody resolved) asks for something nobody has, so it
 * never reads as open.
 */
export const requirementsOfScope = (
  state: ContentAccessFamilyState | string,
  scopeId: string,
) => {
  const chain =
    typeof state === "string" ? null : contentAccessChainOf(state, scopeId);
  if (typeof state === "string" || !chain) {
    const family = typeof state === "string" ? state : state.family.id;
    return (action: ContentAccessAction): ContentAccessRequirement[] => [
      {
        action,
        audience: CONTENT_ACCESS_DENY_ALL,
        family,
        scopeId,
        source: { kind: "fallback" },
        via: "self",
      },
    ];
  }
  const { defaults, id: family } = state.family;
  return (action: ContentAccessAction) =>
    contentAccessRequirements({ action, chain, defaults, family });
};

export const contentAccessScopeRequirements = (
  state: ContentAccessFamilyState,
  scopeId: string,
  action: ContentAccessAction,
) => requirementsOfScope(state, scopeId)(action);

/** Which scopes of a family allow `action` for `actor`. */
export interface ContentAccessAllowedScopes {
  /** Every existing scope allows it. */
  all: boolean;
  ids: string[];
}

const allowedMemos = createRequestMemo<ContentAccessAllowedScopes>();

const actorKey = (actor: ContentAccessActor): string =>
  actor.kind === "guest"
    ? "guest"
    : `${actor.userId}:${actor.system ? "system" : actor.roleIds.join(",")}`;

export const contentAccessAllowedScopes = async (
  c: Context,
  {
    action,
    actor,
    family,
  }: {
    action: ContentAccessAction;
    actor: ContentAccessActor;
    family: ContentAccessFamily;
  },
): Promise<ContentAccessAllowedScopes> =>
  await allowedMemos.get(
    c,
    `${family.id}|${action}|${actorKey(actor)}`,
    async () => {
      const state = await loadContentAccessFamilyState(c, family);
      const ids = [...state.parents.keys()].filter(
        id =>
          decideContentAccess(
            actor,
            contentAccessScopeRequirements(state, id, action),
          ).allowed,
      );

      return { all: ids.length === state.parents.size, ids };
    },
  );

/**
 * Whether no rule of the family keeps anybody out of anything: every default
 * and every stored rule is open to everyone. Only then is a response built
 * from the family the same for every viewer, and safe to cache for everybody.
 */
export const isContentAccessFamilyOpen = async (
  c: Context,
  family: ContentAccessFamily,
): Promise<boolean> => {
  const defaultsOpen = CONTENT_ACCESS_ACTIONS.every(action => {
    const audience = family.defaults[action];

    return !audience || isContentAccessAudienceOpen(audience);
  });
  if (!defaultsOpen) return false;

  const state = await loadContentAccessFamilyState(c, family);

  return [...state.rules.values()].every(overrides =>
    Object.values(overrides).every(
      audience => !audience || isContentAccessAudienceOpen(audience),
    ),
  );
};

export const forgetContentAccessAllowed = (c: Context): void => {
  allowedMemos.forget(c);
};
