import type { VitNodeApiConfig } from "@/vitnode.config";

import { core_users } from "@/database/users";
import { prepareApiPlugins } from "@/lib/api-plugins";
import { closeDatabase } from "@/lib/close-database";
import { normalizePermissionStaffModules } from "@/lib/permission-staff";

import type { SetupSection } from "./define";
import type { InstalledSection, ReadSetupOptions, SetupPlan } from "./file";
import type { ModeratorPermission } from "./permissions";

import { SetupAccounts } from "./accounts.server";
import { createSetupApi, SetupSession } from "./client.server";
import { SetupError } from "./errors";
import { readSetupFile, SETUP_BASE_KEYS, suggestPassword } from "./file";
import { SetupLedger } from "./ledger.server";
import {
  describeModeratorPermissions,
  listModeratorPermissions,
} from "./permissions";
import { SetupReport } from "./report";
import { createSetupSite } from "./site.server";

/** What `vitnode setup` runs with, from the app it runs in. */
export interface SetupEngineOptions extends Pick<
  ReadSetupOptions,
  "iconName" | "sections"
> {
  config: VitNodeApiConfig;
  /** Permission labels keyed like the plugins' locale files. */
  labels?: Readonly<Record<string, string>>;
}

export interface SetupEngine {
  /** Closes the app's database connection. */
  close: () => Promise<void>;
  /** A short valid file for the plugins of this site. */
  example: () => string;
  /** The keys the file takes and what each holds. */
  keys: () => [key: string, description: string][];
  /** The names `can:` takes, one line each. */
  permissions: () => string[];
  /** Checks the file without touching the site. */
  read: (
    options: Pick<
      ReadSetupOptions,
      "authors" | "env" | "file" | "label" | "source"
    >,
  ) => SetupPlan;
  /** Writes what the site lacks. The database has to be migrated. */
  run: (plan: SetupPlan, options: { label: string }) => Promise<SetupReport>;
}

const exampleOf = (sections: readonly InstalledSection[]): string =>
  [
    `admin: { name: Ada, email: ada@example.com, password: ${suggestPassword()} }`,
    `password: ${suggestPassword()} # of every member below`,
    "moderators:",
    "  Moderator: [Maya]",
    ...sections.map(({ section }) => section.example.trim()),
  ].join("\n") + "\n";

const checkReactions = async (
  session: SetupSession,
  codes: readonly string[],
): Promise<void> => {
  if (codes.length === 0) return;
  const { items } = await session.send<{
    items: { code: string }[];
  }>("/reactions/catalog");
  const known = items.map(item => item.code);
  const unknown = codes.filter(code => !known.includes(code));
  if (unknown.length > 0) {
    throw new SetupError(
      `This site has no reaction called ${unknown.join(", ")}. Use one of: ${known.join(", ")}.`,
    );
  }
};

/**
 * Loads what a setup needs from the app: its plugins' sections and moderator
 * permissions. Opens no connection until {@link SetupEngine.run}.
 */
export const createSetupEngine = ({
  config,
  iconName,
  labels,
  sections,
}: SetupEngineOptions): SetupEngine => {
  const permissions: readonly ModeratorPermission[] = listModeratorPermissions(
    prepareApiPlugins(config).plugins.map(({ permissionStaff, pluginId }) => ({
      moderator: normalizePermissionStaffModules(permissionStaff?.moderator),
      pluginId,
    })),
    labels,
  );

  return {
    close: async () => {
      await closeDatabase(config.dbProvider);
    },
    example: () => exampleOf(sections),
    keys: () => [
      ...Object.entries(SETUP_BASE_KEYS),
      ...sections.map(({ section }): [string, string] => [
        section.key,
        section.description,
      ]),
    ],
    permissions: () => describeModeratorPermissions(permissions),
    read: options =>
      readSetupFile({
        ...options,
        ...(iconName ? { iconName } : {}),
        permissions,
        sections,
        storage: config.storage !== undefined,
      }),
    run: async (plan, { label }) => {
      const api = createSetupApi(config);
      const report = new SetupReport();
      plan.notes.forEach(line => {
        report.note(line);
      });
      const ledger = await SetupLedger.open(config.dbProvider);
      const accounts = new SetupAccounts({
        api,
        label,
        ledger,
        plan,
        report,
      });
      const locale = config.i18n?.defaultLocale ?? "en";

      try {
        await checkReactions(new SetupSession(api), plan.reactions);
        const [anybody] = await config.dbProvider
          .select({ id: core_users.id })
          .from(core_users)
          .limit(1);
        await accounts.openAdmin({ newSite: anybody === undefined });
        await accounts.checkModerators();
        await accounts.openMembers();
        await accounts.writeModerators(locale);

        for (const { pluginId, section, value } of plan.sections) {
          await section.run(
            createSetupSite({ accounts, ledger, locale, pluginId, report }),
            value,
          );
        }

        return report;
      } finally {
        await accounts.close();
        await api.settle();
      }
    },
  };
};

export type { InstalledSection, SetupSection };
