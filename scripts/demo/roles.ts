/**
 * The demo's roles: created through the AdminCP API, then handed out as
 * primary and secondary roles so profiles, preview cards and the AdminCP show
 * a mix of names, colors and prefixes.
 */
import type { Client } from "./lib/client";
import type { DemoMember } from "./types";

import { api, CORE_PLUGIN } from "./lib/client";
import { DEMO_PEOPLE, DEMO_ROLES } from "./people";

const ROLES_ADMIN = api(CORE_PLUGIN, "/admin/roles");

interface RoleEdge {
  [field: string]: unknown;
  default: boolean;
  editorUploadKinds: string[];
  id: number;
  name: { languageCode: string; name: string }[];
}

/** What a member may do, copied from the default role so demo roles only change looks. */
const PERMISSION_FIELDS = [
  "allowUploadFiles",
  "totalMaxStorage",
  "maxStorageForSubmit",
  "allowUploadAvatar",
  "allowEditPersonalInfo",
  "allowDeleteAccount",
  "allowBrowseAnonymously",
  "forceBrowseAnonymously",
  "allowEditOwnContent",
  "editOwnContentMinutes",
  "allowDeleteOwnContent",
  "allowHideOwnContent",
  "allowCloseOwnContent",
  "allowScheduleOwnContent",
  "allowMentions",
  "maxMentionsPerItem",
  "maxFollowing",
  "newMemberLinks",
  "bypassWordFilter",
  "maxAvatarSize",
  "allowUploadCover",
  "maxCoverSize",
] as const;

const listRoles = async (admin: Client): Promise<RoleEdge[]> =>
  (
    await admin.send<{ edges: RoleEdge[] }>(
      `${ROLES_ADMIN}/list?first=100&orderBy=id&order=asc`,
    )
  ).edges;

/**
 * Creates the roles in {@link DEMO_ROLES} (reusing any with the same English
 * name) and assigns them to the demo members. Returns every role's id by key.
 */
export const seedDemoRoles = async ({
  admin,
  log,
  members,
  onCreated,
}: {
  admin: Client;
  log: (line: string) => void;
  members: readonly DemoMember[];
  /** Called after each new role, so an interrupted run can still clean it up. */
  onCreated: (id: number) => Promise<void>;
}): Promise<Map<string, number>> => {
  const existing = await listRoles(admin);
  const defaultRole = existing.find(role => role.default);
  if (!defaultRole)
    throw new Error("No default role to copy permissions from.");
  const permissions = Object.fromEntries(
    PERMISSION_FIELDS.map(field => [field, defaultRole[field]]),
  );
  // The forum's demo clip is a real upload; members on a demo primary role
  // must still be allowed to post it.
  const editorUploadKinds = [
    ...new Set([...defaultRole.editorUploadKinds, "video"]),
  ];

  const ids = new Map<string, number>();
  let created = 0;
  let unnamed = 0;
  for (const role of DEMO_ROLES) {
    const found = existing.find(edge =>
      edge.name.some(
        entry => entry.languageCode === "en" && entry.name === role.name.en,
      ),
    );
    if (found) {
      ids.set(role.key, found.id);
      continue;
    }

    const { id } = await admin.send<{ id: number }>(`${ROLES_ADMIN}/create`, {
      body: {
        ...permissions,
        color: role.color,
        editorUploadKinds,
        name: [{ languageCode: "en", value: role.name.en }],
        prefix: role.prefix,
      },
      method: "POST",
    });
    ids.set(role.key, id);
    created++;
    await onCreated(id);

    // Separately, so an install without that language keeps the English name
    // instead of a role created without any.
    if (role.name.pl) {
      const translated = await admin.request(`${ROLES_ADMIN}/${String(id)}`, {
        body: {
          name: [
            { languageCode: "en", value: role.name.en },
            { languageCode: "pl", value: role.name.pl },
          ],
        },
        method: "PATCH",
      });
      if (!translated.ok) unnamed++;
    }
  }

  const roleId = (key: string): number => {
    const id = ids.get(key);
    if (id === undefined) throw new Error(`No demo role "${key}".`);

    return id;
  };

  let assigned = 0;
  for (const person of DEMO_PEOPLE) {
    if (!person.role && !person.secondaryRoles?.length) continue;
    const member = members.find(m => m.handle === person.handle);
    if (!member) continue;
    await admin.send(api(CORE_PLUGIN, `/admin/users/${String(member.id)}`), {
      body: {
        roleId: person.role ? roleId(person.role) : defaultRole.id,
        secondaryRoleIds: (person.secondaryRoles ?? []).map(roleId),
        // An earlier run may have left them on a temporary primary role.
        temporaryPrimaryRole: "end_grant",
      },
      method: "PATCH",
    });
    assigned++;
  }

  log(
    `roles: ${String(DEMO_ROLES.length)} (${String(DEMO_ROLES.length - created)} already existed), assigned to ${String(assigned)} members${unnamed > 0 ? ` (${String(unnamed)} without a Polish name: language not installed)` : ""}`,
  );

  return ids;
};

/**
 * Deletes the roles a run created. Members still holding one as their primary
 * role (accounts the run reused) move to the default role.
 */
export const cleanupDemoRoles = async (
  admin: Client,
  ids: readonly number[],
  log: (line: string) => void,
): Promise<void> => {
  if (ids.length === 0) return;
  const defaultRole = (await listRoles(admin)).find(role => role.default);
  const moveTo = defaultRole ? `?moveToRoleId=${String(defaultRole.id)}` : "";
  for (const id of ids) {
    const result = await admin.request(
      `${ROLES_ADMIN}/${String(id)}${moveTo}`,
      {
        method: "DELETE",
      },
    );
    if (!result.ok && result.status !== 404) {
      log(
        `role ${String(id)}: ${String(result.status)} ${JSON.stringify(result.data).slice(0, 300)}`,
      );
    }
  }
  log(`roles deleted: ${String(ids.length)}`);
};
