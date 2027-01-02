import type { PermissionsStaffArgs } from "@/lib/permission-staff";

import type { SetupApi } from "./client.server";
import type {
  SetupAccount,
  SetupMember,
  SetupModeratorRole,
  SetupPlan,
} from "./file";
import type { SetupLedger } from "./ledger.server";
import type { SetupReport } from "./report";

import { CORE_PLUGIN, SetupRequestError, SetupSession } from "./client.server";
import { SetupError, SetupMemberGoneError } from "./errors";
import { readAllPages } from "./pages";
import { missingGrants } from "./permissions";

/** Accounts created at once: each one hashes a password. */
const CREATE_CONCURRENCY = 4;

interface SiteUser {
  email: string;
  id: number;
  name: string;
  roleId: number;
  secondaryRoles: { id: number }[];
}

interface SiteRole {
  default: boolean;
  guest: boolean;
  id: number;
  name: { name: string }[];
  root: boolean;
}

interface StaffEntry {
  id: number;
  protected: boolean;
  role: null | { id: number };
  unrestricted: boolean;
}

const same = (a: string, b: string): boolean =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

const signInProblem = (error: unknown, email: string, label: string) => {
  if (!(error instanceof SetupRequestError)) return error;
  if (error.status === 401) {
    return new SetupError(
      `${email} signs in with a second factor, which vitnode setup can't answer. Use an administrator without one, or make the change in the AdminCP.`,
    );
  }

  return new SetupError(
    `${email} can't sign in with the password in ${label}. Write the account's current password there.`,
    { cause: error },
  );
};

/** The sessions and ids of everybody the file names. */
export class SetupAccounts {
  constructor({
    api,
    label,
    ledger,
    plan,
    report,
  }: {
    api: SetupApi;
    /** The setup file's name, for errors. */
    label: string;
    ledger: SetupLedger;
    plan: SetupPlan;
    report: SetupReport;
  }) {
    this.admin = new SetupSession(api);
    this.api = api;
    this.label = label;
    this.ledger = ledger;
    this.plan = plan;
    this.report = report;
  }

  /** The administrator's AdminCP session. */
  readonly admin: SetupSession;
  private adminId = 0;
  private readonly api: SetupApi;
  private readonly label: string;
  private readonly ledger: SetupLedger;
  private readonly plan: SetupPlan;
  private readonly report: SetupReport;
  private readonly sessions = new Map<string, Promise<SetupSession>>();
  private readonly users = new Map<string, SiteUser>();

  private async signIn(account: SetupAccount): Promise<SetupSession> {
    const session = new SetupSession(this.api);
    try {
      await session.send("/users/sign_in", {
        body: { email: account.email, password: account.password },
      });
    } catch (error) {
      throw signInProblem(error, account.email, this.label);
    }

    return session;
  }

  /** Creates the administrator on a new site, and opens the AdminCP. */
  async openAdmin({ newSite }: { newSite: boolean }): Promise<void> {
    const { email, name, password } = this.plan.admin;
    if (newSite) {
      const session = new SetupSession(this.api);
      await session.send("/users/sign_up", { body: { email, name, password } });
      this.sessions.set("", Promise.resolve(session));
      this.report.account({ email, name, role: "administrator" });
      this.report.record("administrator", "created");
    }

    try {
      await this.admin.send("/users/sign_in", {
        body: { email, isAdmin: true, password },
      });
    } catch (error) {
      if (error instanceof SetupRequestError && error.status === 403) {
        throw new SetupError(
          `This site has members already, and ${email} can't open its AdminCP with the password in ${this.label}. Put an administrator's email and current password under admin.`,
          { cause: error },
        );
      }
      throw signInProblem(error, email, this.label);
    }

    const session = await this.admin.send<{ user: { id: number } }>(
      "/admin/session",
    );
    this.adminId = session.user.id;
  }

  /** Finds every member on the site and creates the ones it lacks. */
  async openMembers(): Promise<void> {
    const missing: (SetupAccount & { key: string })[] = [];
    for (const member of this.plan.members) {
      const found = await this.findUser(member);
      if (found) {
        // Anybody can register a name, so a name alone gives nobody a role.
        const role = this.plan.moderators.find(({ members }) =>
          members.some(name => same(name, member.name)),
        );
        if (role && !same(found.email, member.email)) {
          throw new SetupError(
            `${found.name} registered on the site on their own. To make them ${role.name}, name their address in ${this.label}: members: [{ name: ${found.name}, email: … }].`,
          );
        }
        this.users.set(member.name.toLowerCase(), found);
        await this.ledger.remember(memberKey(member.email), found.id);
        this.report.record("member", "existing");
      } else if (this.ledger.idOf(memberKey(member.email)) !== undefined) {
        // Somebody deleted the account. It stays deleted.
        this.report.skip(`member ${member.name}: deleted on the site`);
      } else if (member.password === undefined) {
        throw new SetupError(
          `There is no member called ${member.name} on this site. Add a password: line to ${this.label} to create the account, or write the name as the site shows it.`,
        );
      } else {
        missing.push({
          email: member.email,
          key: member.name.toLowerCase(),
          name: member.name,
          password: member.password,
        });
      }
    }

    const roles = missing.length > 0 ? await this.roles() : [];
    const defaultRole = roles.find(role => role.default)?.id ?? 0;
    for (let at = 0; at < missing.length; at += CREATE_CONCURRENCY) {
      await Promise.all(
        missing
          .slice(at, at + CREATE_CONCURRENCY)
          .map(async ({ email, key, name, password }) => {
            const { id } = await this.admin.send<{ id: number }>(
              "/admin/users/create",
              { body: { email, name, password }, what: `member ${name}` },
            );
            await this.ledger.remember(memberKey(email), id);
            this.users.set(key, {
              email,
              id,
              name,
              roleId: defaultRole,
              secondaryRoles: [],
            });
            this.report.record("member", "created");
          }),
      );
    }
    for (const { email, name } of missing) this.report.account({ email, name });
  }

  private async findUser({
    email,
    emailGiven,
    name,
  }: SetupMember): Promise<SiteUser | undefined> {
    const search = async (text: string) =>
      (
        await this.admin.send<{ edges: SiteUser[] }>(
          `/admin/users/list?${new URLSearchParams({ first: "100", search: text }).toString()}`,
        )
      ).edges;

    const byEmail = (await search(email)).find(user => same(user.email, email));
    if (byEmail) return byEmail;
    const byName = (await search(name)).find(user => same(user.name, name));
    if (byName && emailGiven) {
      throw new SetupError(
        `The site has a member called ${byName.name} with another address than ${email}. Use their address in ${this.label}, or another name.`,
      );
    }

    return byName;
  }

  userId(name?: string): number {
    if (name === undefined || same(name, this.plan.admin.name)) {
      return this.adminId;
    }
    const user = this.users.get(name.trim().toLowerCase());
    if (!user) throw new SetupMemberGoneError(name);

    return user.id;
  }

  /** A session on the site. Signing in is slow, so it waits until it is needed. */
  async as(name?: string): Promise<SetupSession> {
    const isAdmin = name === undefined || same(name, this.plan.admin.name);
    const key = isAdmin ? "" : name.trim().toLowerCase();
    const open = this.sessions.get(key);
    if (open) return open;

    const member = this.plan.members.find(entry => same(entry.name, key));
    const account = isAdmin ? this.plan.admin : member;
    const user = this.users.get(key);
    if (!isAdmin && !user) throw new SetupMemberGoneError(name);
    if (account?.password === undefined) {
      throw new SetupError(
        `${name ?? "The administrator"} needs a password in ${this.label} to post.`,
      );
    }
    const session = this.signIn({
      email: user?.email ?? account.email,
      name: account.name,
      password: account.password,
    });
    this.sessions.set(key, session);

    return session;
  }

  /** Ends every session this run opened. */
  async close(): Promise<void> {
    const end = async (session: SetupSession, isAdmin: boolean) => {
      await session
        .send("/users/sign_out", { body: { isAdmin }, method: "DELETE" })
        .catch(() => undefined);
    };
    await Promise.all([
      end(this.admin, true),
      ...[...this.sessions.values()].map(async pending => {
        const session = await pending.catch(() => undefined);
        if (session) await end(session, false);
      }),
    ]);
  }

  private async roles(): Promise<SiteRole[]> {
    return readAllPages<SiteRole>(this.admin, "/admin/roles/list", {
      order: "asc",
      orderBy: "id",
    });
  }

  private async staff(type: "admins" | "moderators"): Promise<StaffEntry[]> {
    return readAllPages<StaffEntry>(this.admin, `/admin/staff/${type}`, {});
  }

  /** Role ids by name; `staff` is the administrators and every moderator role. */
  async roleIds(names: readonly string[]): Promise<number[]> {
    const roles = await this.roles();
    const ids = new Set<number>();
    for (const name of names) {
      if (same(name, "staff")) {
        const entries = await this.staff("moderators");
        const staff = new Set(entries.map(entry => entry.role?.id));
        roles
          .filter(role => role.root || staff.has(role.id))
          .forEach(role => ids.add(role.id));
        continue;
      }
      const role = findRole(roles, name);
      if (!role) {
        throw new SetupError(
          `There is no role called ${name}. The site has: ${roles.map(nameOf).join(", ")}.`,
        );
      }
      ids.add(role.id);
    }

    return [...ids];
  }

  /** The role behind a name in the file, also after staff renamed it. */
  private resolveRole(
    roles: readonly SiteRole[],
    name: string,
  ): SiteRole | undefined {
    const known = this.ledger.idOf(roleKey(name));

    return known === undefined
      ? findRole(roles, name)
      : roles.find(role => role.id === known);
  }

  /** Checks `moderators` against the site's roles, before anything is written. */
  async checkModerators(): Promise<void> {
    if (this.plan.moderators.length === 0) return;
    const [roles, entries, admins] = await Promise.all([
      this.roles(),
      this.staff("moderators"),
      this.staff("admins"),
    ]);
    for (const { name, permissions } of this.plan.moderators) {
      const role = this.resolveRole(roles, name);
      if (!role) continue;
      if (role.default || role.guest) {
        throw new SetupError(
          `moderators.${name}: every ${role.guest ? "visitor" : "member"} has this role, so it can't moderate. Use another name.`,
        );
      }
      if (role.root || admins.some(admin => admin.role?.id === role.id)) {
        throw new SetupError(
          `moderators.${name}: this role opens the AdminCP. Use another name for a moderator role.`,
        );
      }
      const entry = entries.find(({ role: owner }) => owner?.id === role.id);
      if (permissions !== "all" && entry?.protected) {
        throw new SetupError(
          `moderators.${name}: the built-in ${nameOf(role)} role always has every moderator permission, so can: doesn't work there. Give the role another name, such as Helper.`,
        );
      }
    }
  }

  async writeModerators(locale: string): Promise<void> {
    if (this.plan.moderators.length === 0) return;
    const [roles, entries] = await Promise.all([
      this.roles(),
      this.staff("moderators"),
    ]);
    const defaultRole = roles.find(role => role.default)?.id;

    for (const plan of this.plan.moderators) {
      const role = this.resolveRole(roles, plan.name);
      if (!role && this.ledger.idOf(roleKey(plan.name)) !== undefined) {
        this.report.skip(`role ${plan.name}: deleted on the site`);
        continue;
      }
      const roleId = role?.id ?? (await this.createRole(plan, locale));
      await this.ledger.remember(roleKey(plan.name), roleId);
      this.report.record("role", role ? "existing" : "created");

      await this.grant(
        roleId,
        plan,
        entries.find(({ role: owner }) => owner?.id === roleId),
      );
      await this.assign(roleId, plan, defaultRole);
    }
  }

  private async createRole(
    { color, name }: SetupModeratorRole,
    locale: string,
  ): Promise<number> {
    const { id } = await this.admin.send<{ id: number }>(
      "/admin/roles/create",
      {
        body: {
          ...(color === undefined ? {} : { color }),
          name: [{ languageCode: locale, value: name }],
        },
        what: `role ${name}`,
      },
    );

    return id;
  }

  /** Gives each member the role once. One staff took it from stays without it. */
  private async assign(
    roleId: number,
    { members, name }: SetupModeratorRole,
    defaultRole: number | undefined,
  ): Promise<void> {
    const added: string[] = [];
    for (const member of members) {
      const user = this.users.get(member.toLowerCase());
      if (!user) continue;
      const key = [CORE_PLUGIN, "moderates", roleId, user.id];
      if (this.ledger.idOf(key) !== undefined) continue;

      const secondary = user.secondaryRoles.map(role => role.id);
      if (user.roleId !== roleId && !secondary.includes(roleId)) {
        // The first role shows next to their name, so it replaces the default
        // one and nothing else.
        const first = user.roleId === defaultRole;
        await this.admin.send(`/admin/users/${String(user.id)}`, {
          body: first
            ? { roleId }
            : { secondaryRoleIds: [...secondary, roleId] },
          method: "PATCH",
          what: `role of ${member}`,
        });
        this.users.set(member.toLowerCase(), {
          ...user,
          ...(first
            ? { roleId }
            : { secondaryRoles: [...user.secondaryRoles, { id: roleId }] }),
        });
        added.push(user.name);
      }
      await this.ledger.remember(key, user.id);
    }
    if (added.length > 0)
      this.report.note(`${name}: added ${added.join(", ")}`);
  }

  /** Gives the role each permission once. One staff took away stays away. */
  private async grant(
    roleId: number,
    { name, permissions: wanted }: SetupModeratorRole,
    entry: StaffEntry | undefined,
  ): Promise<void> {
    const entryKey = [CORE_PLUGIN, "moderator", roleId];
    const known = this.ledger.idOf(entryKey) !== undefined;
    if (!entry && known) {
      this.report.skip(
        `permissions of ${name}: staff took its moderator access away on the site`,
      );

      return;
    }

    const grants = wanted === "all" ? [] : wanted;
    const keyOf = ({ module, permission, plugin }: PermissionsStaffArgs) => [
      CORE_PLUGIN,
      "grant",
      roleId,
      plugin,
      module,
      permission,
    ];
    const fresh = grants.filter(
      grant => this.ledger.idOf(keyOf(grant)) === undefined,
    );
    const write = async (
      id: number,
      body: { permissions: PermissionsStaffArgs[]; unrestricted: boolean },
    ) => {
      await this.admin.send(`/admin/staff/entry/moderator/${String(id)}`, {
        body,
        method: "PATCH",
        what: `permissions of ${name}`,
      });
    };

    let entryId = entry?.id;
    if (entryId === undefined) {
      ({ id: entryId } = await this.admin.send<{ id: number }>(
        "/admin/staff/entry/moderator",
        { body: { roleId }, what: `permissions of ${name}` },
      ));
      await write(entryId, {
        permissions: grants,
        unrestricted: wanted === "all",
      });
    } else if (fresh.length > 0 && !entry?.unrestricted) {
      const { permissions } = await this.admin.send<{
        permissions: PermissionsStaffArgs[];
      }>(`/admin/staff/entry/moderator/${String(entryId)}`);
      const missing = missingGrants(permissions, fresh);
      if (missing.length > 0) {
        await write(entryId, {
          permissions: [...permissions, ...missing],
          unrestricted: false,
        });
        this.report.note(
          `${name}: can now also ${missing
            .map(
              ({ module, permission }) =>
                `${module}.${permission.replace(/^can_/, "")}`,
            )
            .join(", ")}`,
        );
      }
    }

    await this.ledger.remember(entryKey, entryId);
    for (const grant of fresh) {
      await this.ledger.remember(keyOf(grant), entryId);
    }
  }
}

const memberKey = (email: string) => [CORE_PLUGIN, "member", email];

const roleKey = (name: string) => [CORE_PLUGIN, "role", name];

const nameOf = (role: SiteRole): string =>
  role.name[0]?.name ?? String(role.id);

const findRole = (
  roles: readonly SiteRole[],
  name: string,
): SiteRole | undefined =>
  roles.find(role => role.name.some(entry => same(entry.name, name)));
