import { z } from "zod";

import type { CONTENT_ACCESS_MODES } from "./const";

import {
  CONTENT_ACCESS_ACTIONS,
  CONTENT_ACCESS_MAX_ROLES,
  CONTENT_ACCESS_PREREQUISITES,
} from "./const";

export type ContentAccessAction = (typeof CONTENT_ACCESS_ACTIONS)[number];

export type ContentAccessMode = (typeof CONTENT_ACCESS_MODES)[number];

/**
 * Who one access rule lets in: everyone (guests too), signed-in members, or
 * members holding at least one of `roleIds` as a primary or secondary role.
 *
 * `includeGuests` adds visitors who are not signed in to a `roles` audience;
 * leaving it out means `false`. It never lets a member in: one without a listed
 * role stays out, though they can sign out and come back as a guest. A `roles`
 * audience without a role and without guests lets nobody in.
 */
export type ContentAccessAudience =
  | { includeGuests?: boolean; mode: "roles"; roleIds: number[] }
  | { mode: "everyone" }
  | { mode: "members" };

/** One scope's own rules. A missing action inherits. */
export type ContentAccessOverrides = Partial<
  Record<ContentAccessAction, ContentAccessAudience>
>;

/**
 * One scope's own rules with every action answered: an audience, or `inherit`
 * for what the parent scope or the definition says. Server calls that write
 * rules take this form, so an action nobody thought of can't open a scope.
 */
export type ContentAccessScopeRules = Record<
  ContentAccessAction,
  "inherit" | ContentAccessAudience
>;

/** A rule for every action, after inheritance. */
export type ContentAccessPolicy = Record<
  ContentAccessAction,
  ContentAccessAudience
>;

/**
 * What a definition may default to. Role ids belong to one installation, so a
 * code default is `everyone` or `members`; roles are picked in the AdminCP.
 */
export type ContentAccessDefaultAudience =
  | { mode: "everyone" }
  | { mode: "members" };

export type ContentAccessDefaultsInput = Partial<
  Record<ContentAccessAction, ContentAccessDefaultAudience>
>;

/** The `access` option of a container collection or a scope content type. */
export interface ContentAccessScopeInput {
  /**
   * What every scope starts with before an administrator overrides it.
   * Omitted actions are open to everyone, so turning access on changes
   * nothing until somebody restricts a scope.
   */
  defaults?: ContentAccessDefaultsInput;
}

export interface ResolvedContentAccessScope {
  defaults: ContentAccessDefaultsInput;
  enabled: boolean;
}

/** Who is asking, resolved on the server from the session and the database. */
export type ContentAccessActor =
  | { kind: "guest" }
  | {
      kind: "member";
      /** Primary and secondary roles, read live for this request. */
      roleIds: readonly number[];
      /**
       * An internal actor that passes every rule - never a real member. Root
       * roles are held to the rules like any other role.
       */
      system: boolean;
      userId: number;
    };

/** Where an inherited rule came from. */
export type ContentAccessRuleSource =
  | { kind: "default" }
  | { kind: "fallback" }
  | { kind: "scope"; scopeId: string };

/** One scope of a chain: the scope, then its ancestors, nearest first. */
export interface ContentAccessScopeLayer {
  id: string;
  overrides: ContentAccessOverrides;
}

/** One condition an actor must meet for an action. */
export interface ContentAccessRequirement {
  /** The rule's own action, e.g. `view` when an ancestor hides a scope. */
  action: ContentAccessAction;
  audience: ContentAccessAudience;
  /** The scope family the rule belongs to. */
  family: string;
  /** The scope whose effective rule this is. */
  scopeId: string;
  /** Where that scope's rule was inherited from. */
  source: ContentAccessRuleSource;
  /** `ancestor` when a parent of the scope sets it. */
  via: "ancestor" | "self";
}

export type ContentAccessDecision =
  | { allowed: false; requirement: ContentAccessRequirement }
  | { allowed: true; reason: "granted" | "system" };

export const DISABLED_CONTENT_ACCESS_SCOPE: ResolvedContentAccessScope = {
  defaults: {},
  enabled: false,
};

const EVERYONE: ContentAccessAudience = { mode: "everyone" };

/** What a stored rule that no longer parses becomes: nobody. */
export const CONTENT_ACCESS_DENY_ALL: ContentAccessAudience = {
  mode: "roles",
  roleIds: [],
};

/**
 * A `roles` audience in its one canonical form: ids sorted without repeats,
 * and `includeGuests` present only when it is `true`.
 */
export const contentAccessRolesAudience = (
  roleIds: readonly number[],
  includeGuests = false,
): Extract<ContentAccessAudience, { mode: "roles" }> => ({
  ...(includeGuests ? { includeGuests } : {}),
  mode: "roles",
  roleIds: [...new Set(roleIds)].sort((a, b) => a - b),
});

/**
 * An audience as an administrator saves it. An empty `roleIds` is a rule of
 * its own: nobody, or guests only with `includeGuests`.
 */
export const zodContentAccessAudience = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.literal("everyone") }),
  z.strictObject({ mode: z.literal("members") }),
  z
    .strictObject({
      includeGuests: z.boolean().optional(),
      mode: z.literal("roles"),
      roleIds: z
        .array(z.number().int().positive())
        .max(CONTENT_ACCESS_MAX_ROLES),
    })
    .transform(audience =>
      contentAccessRolesAudience(audience.roleIds, audience.includeGuests),
    ),
]);

/**
 * What a scope saves: one audience per action it overrides. An action left out
 * inherits, which is not the same as an empty role list.
 */
export const zodContentAccessOverrides = z.strictObject(
  Object.fromEntries(
    CONTENT_ACCESS_ACTIONS.map(action => [
      action,
      zodContentAccessAudience.optional(),
    ]),
  ) as Record<
    ContentAccessAction,
    z.ZodOptional<typeof zodContentAccessAudience>
  >,
);

/** An audience as a response carries it, deny-all included. */
export const zodContentAccessAudienceRead = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("everyone") }),
  z.object({ mode: z.literal("members") }),
  z.object({
    includeGuests: z.boolean().optional(),
    mode: z.literal("roles"),
    roleIds: z.array(z.number().int()),
  }),
]);

const zodDefaultAudience = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.literal("everyone") }),
  z.strictObject({ mode: z.literal("members") }),
]);

const zodScopeInput = z.strictObject({
  defaults: z
    .strictObject(
      Object.fromEntries(
        CONTENT_ACCESS_ACTIONS.map(action => [
          action,
          zodDefaultAudience.optional(),
        ]),
      ) as Record<
        ContentAccessAction,
        z.ZodOptional<typeof zodDefaultAudience>
      >,
    )
    .optional(),
});

const compactOverrides = <T extends object>(value: T): T =>
  Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  ) as T;

/**
 * Validates the `access` option of a definition. `true` turns access on with
 * every action open to everyone; `false` or nothing leaves it off.
 *
 * @throws {Error} The message the caller wraps in its own definition error.
 */
export const resolveContentAccessScopeInput = (
  input: boolean | ContentAccessScopeInput | undefined,
): ResolvedContentAccessScope => {
  if (input === undefined || input === false) {
    return DISABLED_CONTENT_ACCESS_SCOPE;
  }
  if (input === true) return { defaults: {}, enabled: true };

  const parsed = zodScopeInput.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path.join(".") ?? "";
    throw new Error(
      issue?.code === "unrecognized_keys"
        ? `access${path ? `.${path}` : ""}.${issue.keys[0]} is not an option. access accepts \`defaults\` with ${CONTENT_ACCESS_ACTIONS.join(", ")}, each { mode: "everyone" } or { mode: "members" }.`
        : `access${path ? `.${path}` : ""} is not valid: ${issue?.message ?? "unknown value"}. A code default is { mode: "everyone" } or { mode: "members" } - roles are chosen in the AdminCP.`,
    );
  }

  return {
    defaults: compactOverrides(parsed.data.defaults ?? {}),
    enabled: true,
  };
};

/**
 * Reads stored overrides defensively. A rule that no longer parses is not
 * dropped - that would widen it to whatever the parent allows - but becomes
 * {@link CONTENT_ACCESS_DENY_ALL}, so a corrupt row fails closed.
 */
export const readContentAccessOverrides = (
  value: unknown,
): ContentAccessOverrides => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return {};
  }

  const overrides: ContentAccessOverrides = {};
  for (const action of CONTENT_ACCESS_ACTIONS) {
    const entry = (value as Record<string, unknown>)[action];
    if (entry === undefined || entry === null) continue;

    const parsed = zodContentAccessAudienceRead.safeParse(entry);
    overrides[action] = parsed.success
      ? parsed.data.mode === "roles"
        ? contentAccessRolesAudience(
            parsed.data.roleIds,
            parsed.data.includeGuests,
          )
        : { mode: parsed.data.mode }
      : CONTENT_ACCESS_DENY_ALL;
  }

  return overrides;
};

/** Stored overrides with every action answered. */
export const contentAccessScopeRulesOf = (
  overrides: ContentAccessOverrides,
): ContentAccessScopeRules =>
  Object.fromEntries(
    CONTENT_ACCESS_ACTIONS.map(action => [
      action,
      overrides[action] ?? "inherit",
    ]),
  ) as ContentAccessScopeRules;

/** Whether `actor` belongs to `audience`. Root is decided by the caller. */
export const contentAccessAudienceMatches = (
  audience: ContentAccessAudience,
  actor: ContentAccessActor,
): boolean => {
  switch (audience.mode) {
    case "everyone":
      return true;
    case "members":
      return actor.kind === "member";
    case "roles":
      // A member is only ever matched by role, never by the guest grant.
      return actor.kind === "member"
        ? // Both lists hold a few roles; a Set per check would cost more.
          // react-doctor-disable-next-line react-doctor/js-set-map-lookups
          actor.roleIds.some(roleId => audience.roleIds.includes(roleId))
        : audience.includeGuests === true;
  }
};

/**
 * Whether `audience` lets every viewer in. Only `everyone` does: a `roles`
 * audience with guests still keeps members out.
 */
export const isContentAccessAudienceOpen = (
  audience: ContentAccessAudience,
): boolean => audience.mode === "everyone";

/** Whether `audience` lets nobody in: no role listed, and no guests. */
export const isContentAccessAudienceNobody = (
  audience: ContentAccessAudience,
): boolean =>
  audience.mode === "roles" &&
  audience.roleIds.length === 0 &&
  audience.includeGuests !== true;

/**
 * The rules one scope applies, after inheritance: for each action the nearest
 * scope in `chain` (the scope itself, then its ancestors) that sets it, then
 * the definition's default, then everyone.
 */
export const resolveContentAccessRules = ({
  chain,
  defaults,
}: {
  chain: readonly ContentAccessScopeLayer[];
  defaults: ContentAccessDefaultsInput;
}): {
  policy: ContentAccessPolicy;
  sources: Record<ContentAccessAction, ContentAccessRuleSource>;
} => {
  const policy = {} as ContentAccessPolicy;
  const sources = {} as Record<ContentAccessAction, ContentAccessRuleSource>;

  for (const action of CONTENT_ACCESS_ACTIONS) {
    const layer = chain.find(
      candidate => candidate.overrides[action] !== undefined,
    );
    const own = layer?.overrides[action];
    if (layer && own) {
      policy[action] = own;
      sources[action] = { kind: "scope", scopeId: layer.id };
      continue;
    }

    const fallback = defaults[action];
    policy[action] = fallback ?? EVERYONE;
    sources[action] = fallback ? { kind: "default" } : { kind: "fallback" };
  }

  return { policy, sources };
};

/** The actions `action` needs, itself last: `comment` is view, read, comment. */
export const contentAccessActionChain = (
  action: ContentAccessAction,
): ContentAccessAction[] => {
  const actions: ContentAccessAction[] = [];
  let next: ContentAccessAction | null = action;
  while (next) {
    actions.unshift(next);
    next = CONTENT_ACCESS_PREREQUISITES[next];
  }

  return actions;
};

/**
 * Everything an actor must satisfy to perform `action` in the scope at the
 * head of `chain`, as one flat list:
 *
 * - its own effective rule for the action and for every prerequisite;
 * - the `view` rule of every ancestor - a scope inside a hidden one is hidden;
 * - for `read` and what needs it, the `read` rule of every ancestor - a child
 *   can be stricter than its parent, never more open.
 *
 * Rules open to everyone are left out, so an empty list means "anyone may".
 */
export const contentAccessRequirements = ({
  action,
  chain,
  defaults,
  family,
}: {
  action: ContentAccessAction;
  chain: readonly ContentAccessScopeLayer[];
  defaults: ContentAccessDefaultsInput;
  family: string;
}): ContentAccessRequirement[] => {
  const needed = contentAccessActionChain(action);
  const requirements: ContentAccessRequirement[] = [];
  // A parent's denial precedes a child's, even when the child opens the action.
  const inherited: Partial<
    Record<ContentAccessAction, ContentAccessScopeLayer>
  > = {};
  for (let index = chain.length - 1; index >= 0; index--) {
    const layer = chain[index];
    for (const rule of needed) {
      if (layer.overrides[rule] !== undefined) inherited[rule] = layer;
      if (index && rule !== "view" && rule !== "read") continue;
      const owner = inherited[rule];
      const audience = owner?.overrides[rule] ?? defaults[rule] ?? EVERYONE;
      if (isContentAccessAudienceOpen(audience)) continue;
      requirements.push({
        action: rule,
        audience,
        family,
        scopeId: layer.id,
        source: owner
          ? { kind: "scope", scopeId: owner.id }
          : { kind: defaults[rule] ? "default" : "fallback" },
        via: index ? "ancestor" : "self",
      });
    }
  }

  return requirements;
};

/** Whether `actor` meets every requirement. Only the internal system actor skips them. */
export const decideContentAccess = (
  actor: ContentAccessActor,
  requirements: readonly ContentAccessRequirement[],
): ContentAccessDecision => {
  if (actor.kind === "member" && actor.system) {
    return { allowed: true, reason: "system" };
  }

  const unmet = requirements.find(
    requirement => !contentAccessAudienceMatches(requirement.audience, actor),
  );

  return unmet
    ? { allowed: false, requirement: unmet }
    : { allowed: true, reason: "granted" };
};

/** The yes/no answers a frontend reads for one scope or record. */
export interface ContentAccessFlags {
  canComment: boolean;
  /**
   * The access rules let the viewer start a new top-level record in the scope.
   * It says nothing about signing in, publishing rules or approval: a guest
   * reads `true` where creating is open to everyone, and still has to sign in.
   */
  canCreate: boolean;
  canDownloadAttachments: boolean;
  canRead: boolean;
  canView: boolean;
}

export const contentAccessFlagKey = {
  comment: "canComment",
  create: "canCreate",
  downloadAttachments: "canDownloadAttachments",
  read: "canRead",
  view: "canView",
} as const satisfies Record<ContentAccessAction, keyof ContentAccessFlags>;

export const CONTENT_ACCESS_OPEN_FLAGS: ContentAccessFlags = {
  canComment: true,
  canCreate: true,
  canDownloadAttachments: true,
  canRead: true,
  canView: true,
};

export const zodContentAccessFlags = z.object({
  canComment: z.boolean(),
  canCreate: z.boolean(),
  canDownloadAttachments: z.boolean(),
  canRead: z.boolean(),
  canView: z.boolean(),
});

/** Every action's requirements for one chain, keyed by action. */
export const contentAccessRequirementsByAction = (args: {
  chain: readonly ContentAccessScopeLayer[];
  defaults: ContentAccessDefaultsInput;
  family: string;
}): Record<ContentAccessAction, ContentAccessRequirement[]> =>
  Object.fromEntries(
    CONTENT_ACCESS_ACTIONS.map(action => [
      action,
      contentAccessRequirements({ ...args, action }),
    ]),
  ) as Record<ContentAccessAction, ContentAccessRequirement[]>;

export const contentAccessFlagsOf = (
  actor: ContentAccessActor,
  requirements: Record<
    ContentAccessAction,
    readonly ContentAccessRequirement[]
  >,
): ContentAccessFlags =>
  Object.fromEntries(
    CONTENT_ACCESS_ACTIONS.map(action => [
      contentAccessFlagKey[action],
      decideContentAccess(actor, requirements[action]).allowed,
    ]),
  ) as unknown as ContentAccessFlags;

/** Whether two audiences are the same rule: same mode, roles and guest grant. */
export const sameContentAccessAudience = (
  a: ContentAccessAudience,
  b: ContentAccessAudience,
): boolean => {
  if (a.mode !== b.mode) return false;
  if (a.mode !== "roles" || b.mode !== "roles") return true;

  const left = contentAccessRolesAudience(a.roleIds, a.includeGuests);
  const right = contentAccessRolesAudience(b.roleIds, b.includeGuests);

  return (
    left.includeGuests === right.includeGuests &&
    left.roleIds.length === right.roleIds.length &&
    left.roleIds.every((value, index) => value === right.roleIds[index])
  );
};
