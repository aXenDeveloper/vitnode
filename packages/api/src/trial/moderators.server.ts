import { and, eq, inArray, isNotNull, notExists } from "drizzle-orm";

import type { PermissionsStaffArgs } from "@/lib/permission-staff";
import type { VitNodeApiConfig } from "@/vitnode.config";

import { core_admin_permissions } from "@/database/admins";
import { core_languages_words } from "@/database/languages";
import { core_moderators_permissions } from "@/database/moderators";

import type {
  ContentAction,
  ContentRecord,
  ContentTarget,
  ContentTrial,
} from "./content.server";
import type { TrialFindings, TrialLine } from "./findings";
import type { Member, TrialPeople } from "./people.server";

import { nameOf } from "./content.server";
import { listed, TrialSkipped } from "./findings";

export interface ModeratorRole {
  id: number;
  name: string;
  permissions: PermissionsStaffArgs[];
  unrestricted: boolean;
}

type Access = "all" | "none" | "some";

/** What a role's grants say about one action. */
export const accessOf = (
  {
    permissions,
    unrestricted,
  }: Pick<ModeratorRole, "permissions" | "unrestricted">,
  { definition, pluginId }: ContentTarget,
  action: ContentAction,
): Access => {
  if (unrestricted) return "all";
  const grant = permissions.find(
    ({ module, permission, plugin }) =>
      plugin === pluginId &&
      module === definition.permissionModule &&
      permission === `can_${action}`,
  );
  if (!grant) return "none";

  return grant.scope?.mode === "selected" ? "some" : "all";
};

/** Roles that moderate, without those of administrators, who may do everything. */
export const readRoles = async (
  db: VitNodeApiConfig["dbProvider"],
): Promise<ModeratorRole[]> => {
  const rows = await db
    .select({
      id: core_moderators_permissions.roleId,
      permissions: core_moderators_permissions.permissions,
      unrestricted: core_moderators_permissions.unrestricted,
    })
    .from(core_moderators_permissions)
    .where(
      and(
        isNotNull(core_moderators_permissions.roleId),
        notExists(
          db
            .select({ id: core_admin_permissions.id })
            .from(core_admin_permissions)
            .where(
              and(
                eq(
                  core_admin_permissions.roleId,
                  core_moderators_permissions.roleId,
                ),
                eq(core_admin_permissions.unrestricted, true),
              ),
            ),
        ),
      ),
    )
    .orderBy(core_moderators_permissions.id);
  const ids = rows.flatMap(({ id }) => (id === null ? [] : [id]));
  if (ids.length === 0) return [];
  const words = await db
    .select({
      id: core_languages_words.itemId,
      name: core_languages_words.value,
    })
    .from(core_languages_words)
    .where(
      and(
        eq(core_languages_words.tableName, "core_roles"),
        eq(core_languages_words.variable, "name"),
        eq(core_languages_words.pluginCode, "core"),
        inArray(core_languages_words.itemId, ids),
      ),
    );

  return rows.flatMap(({ id, permissions, unrestricted }) =>
    id === null
      ? []
      : [
          {
            id,
            name:
              words.find(word => word.id === id)?.name ?? `role ${String(id)}`,
            permissions,
            unrestricted,
          },
        ],
  );
};

/** `hide, close` or, when content types differ, `hide (topic), close (topic)`. */
export const describeActions = (
  actions: ReadonlyMap<ContentAction, readonly string[]>,
  supported: ReadonlyMap<ContentAction, readonly string[]>,
): string =>
  listed(
    [...actions].map(([action, names]) =>
      names.length === supported.get(action)?.length
        ? action
        : `${action} (${names.join(", ")})`,
    ),
  );

const add = (
  map: Map<ContentAction, string[]>,
  action: ContentAction,
  name: string,
): void => {
  map.set(action, [...(map.get(action) ?? []), name]);
};

/** Writes a moderator may need for one content type: every action and its undoing. */
const WRITES_PER_TYPE = 8;

const UNDO = { close: "reopen", hide: "unhide" } as const;

class ModeratorTrial {
  constructor({
    content,
    findings,
    member,
    people,
    role,
    types,
  }: {
    content: ContentTrial;
    findings: TrialFindings;
    member: Member | undefined;
    people: TrialPeople;
    role: ModeratorRole;
    types: readonly ContentTarget[];
  }) {
    this.content = content;
    this.findings = findings;
    this.member = member;
    this.people = people;
    this.role = role;
    this.types = types;
  }
  private readonly content: ContentTrial;
  private readonly findings: TrialFindings;
  private member: Member | undefined;
  private readonly people: TrialPeople;
  private readonly role: ModeratorRole;
  private readonly types: readonly ContentTarget[];

  /** A closed record takes no comment of a member. `null` when nothing comments on it. */
  private async isClosedToMembers(
    record: ContentRecord,
  ): Promise<boolean | null> {
    const comments = this.types.find(
      ({ definition }) =>
        definition.thread.enabled &&
        definition.publicWrite.create.enabled &&
        this.rootOf(definition) === record.definition.id,
    );
    if (!comments) return null;
    const [member] = await this.people.take(1);

    return this.findings.expect(
      await this.content.comment(member, comments, record),
      [403],
      `a member on a closed ${nameOf(record)}`,
    );
  }

  private rootOf({
    fields,
    thread,
  }: ContentTarget["definition"]): string | undefined {
    const field = thread.rootField ? fields[thread.rootField] : undefined;

    return field?.kind === "relation" ? field.target().id : undefined;
  }

  private async moderator(): Promise<Member> {
    if (
      !this.member ||
      !this.people.hasWritesLeft(this.member, WRITES_PER_TYPE)
    ) {
      this.member = await this.people.join({ roleId: this.role.id });
    }

    return this.member;
  }

  async run(): Promise<string[]> {
    const { findings, role } = this;
    const who = `a member with the role ${role.name}`;
    const supported = new Map<ContentAction, string[]>();
    const allowed = new Map<ContentAction, string[]>();
    const refused = new Map<ContentAction, string[]>();
    const notes = new Set<string>();
    for (const target of this.types) {
      const actions = this.content.actionsOf(target);
      if (actions.length === 0) continue;
      const name = nameOf(target);
      try {
        const record = await this.content.recordOf(target);
        const moderator = await this.moderator();
        for (const action of actions) {
          const access = accessOf(role, target, action);
          if (access === "some") {
            notes.add(`${action} only in selected places, not tried`);
            continue;
          }
          add(supported, action, name);
          const isAllowed = access === "all";
          const answer = await this.content.act(moderator, action, record);
          if (!findings.expect(answer, isAllowed ? [200] : [403, 404], who)) {
            continue;
          }
          add(isAllowed ? allowed : refused, action, name);
          if (!isAllowed || action === "delete" || action === "edit") continue;
          if (action === "close" && (await this.isClosedToMembers(record))) {
            notes.add(`Closed ${name} refuses members' comments`);
          }
          findings.expect(
            await this.content.act(moderator, UNDO[action], record),
            [200],
            who,
          );
        }
      } catch (error) {
        if (!(error instanceof TrialSkipped)) throw error;
        notes.add(`not tried: ${error.message}`);
      }
    }

    return [
      ...(allowed.size > 0
        ? [`${describeActions(allowed, supported)}: ok`]
        : []),
      ...(refused.size > 0
        ? [`Refused as declared: ${describeActions(refused, supported)}`]
        : []),
      ...notes,
    ];
  }
}

/** Tries every moderator role of the site, one line each. */
export const tryModerators = async ({
  content,
  findings,
  people,
  roles,
  types,
}: {
  content: ContentTrial;
  findings: TrialFindings;
  people: TrialPeople;
  roles: readonly ModeratorRole[];
  types: readonly ContentTarget[];
}): Promise<TrialLine[]> => {
  const lines: TrialLine[] = [];
  // At once, because hashing a password takes a while. Where nobody can sign
  // up, the trial of the role finds out and says so.
  const members = await Promise.all(
    roles.map(async ({ id }) =>
      people.join({ roleId: id }).catch(() => undefined),
    ),
  );
  for (const [index, role] of roles.entries()) {
    const line = await findings.part(role.name, async () =>
      new ModeratorTrial({
        content,
        findings,
        member: members[index],
        people,
        role,
        types,
      }).run(),
    );
    if (line) lines.push(line);
  }

  return lines;
};
