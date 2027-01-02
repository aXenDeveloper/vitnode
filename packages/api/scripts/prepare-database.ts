/* oxlint-disable no-console */
import { count, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { createJiti } from "jiti";
import { existsSync, readdirSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import postgres from "postgres";

import { core_admin_permissions } from "@/database/admins.js";
import { core_languages, core_languages_words } from "@/database/languages.js";
import { core_moderation_report_reasons } from "@/database/moderation.js";
import { core_moderators_permissions } from "@/database/moderators.js";
import { core_reactions } from "@/database/reactions.js";
import { core_roles } from "@/database/roles.js";
import { SEARCH_TEXT_CONFIGS } from "@/database/search.js";
import { ownPgErrorCode } from "@/lib/api/pg-error.js";
import { MODERATION_DEFAULT_REPORT_REASONS } from "@/lib/moderation/const.js";
import { REACTIONS_DEFAULT } from "@/lib/reactions/const.js";

import type { VitNodeApiI18nConfig } from "../src/lib/i18n/types.js";
import type { VitNodeApiConfig } from "../src/vitnode.config.js";

import { appendFeatureSeeds } from "./cli/db/feature-seed.js";
import { restoreMissingIndexes } from "./cli/db/missing-indexes.js";
import { ConfigError, errorMessage, RuntimeError } from "./cli/errors.js";
import { resolveBin } from "./cli/project/packages.js";
import { runProcess } from "./cli/project/processes.js";
import { findDrizzleConfig } from "./cli/project/project.js";
import { getConfig } from "./get-config.js";

/**
 * Names the project's Drizzle config explicitly - `.mts`, `.js` or `.mjs` as
 * much as `.ts` - so drizzle-kit and the CLI never read two different files.
 */
export const withConfigFlag = (
  args: readonly string[],
  root: string,
): string[] => {
  const config = findDrizzleConfig(root);
  if (config === null || args.includes("--config") || args.length === 0) {
    return [...args];
  }

  const [command, ...rest] = args;

  return [command, "--config", relative(root, config), ...rest];
};

const entriesOf = (folder: string): string[] =>
  existsSync(folder) ? readdirSync(folder) : [];

/**
 * Runs the project's own `drizzle-kit` with Node, without a shell or an npm
 * script in between - the app needs `drizzle-kit` installed, not a
 * `"drizzle-kit"` entry in its `package.json`. A migration it generates also
 * gets the starting rows of the app's features, see {@link appendFeatureSeeds}.
 */
export const runDrizzleKit = async (
  args: readonly string[],
  {
    capture = false,
    root = process.cwd(),
  }: { capture?: boolean; root?: string } = {},
) => {
  const migrationsFolder =
    args[0] === "generate" && !args.includes("--explain")
      ? (await readDrizzleConfig(root)).migrationsFolder
      : null;
  const before = new Set(migrationsFolder ? entriesOf(migrationsFolder) : []);
  const result = await runProcess({
    args: [resolveBin(root, "drizzle-kit"), ...withConfigFlag(args, root)],
    capture,
    command: process.execPath,
    cwd: root,
    // `--output json` prints the whole plan as one line; cut, it cannot be read.
    maxOutput: Number.POSITIVE_INFINITY,
  });
  if (migrationsFolder !== null && result.code === 0) {
    await appendFeatureSeeds({
      folders: entriesOf(migrationsFolder).filter(entry => !before.has(entry)),
      migrationsFolder,
      root,
    });
  }

  return result;
};

/**
 * `drizzle-kit up` then `drizzle-kit generate`, attached to the terminal so
 * drizzle-kit can ask whether a changed column is a rename.
 */
export const generateDatabaseMigrations = async ({
  root = process.cwd(),
}: { root?: string } = {}) => {
  for (const command of ["up", "generate"]) {
    // `generate` compares with the migrations `up` has upgraded.
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    const { code } = await runDrizzleKit([command], { root });

    if (code !== 0) {
      throw new RuntimeError(
        `drizzle-kit ${command} exited with code ${String(code)}.`,
      );
    }
  }
};

export interface DrizzleProjectConfig {
  dialect: null | string;
  /** Where `drizzle-kit generate` writes migrations - `out`. */
  migrationsFolder: string;
  migrationsSchema: string;
  migrationsTable: string;
  /** Schema files and globs, when the config loaded and names any. */
  schema?: string[];
}

/** The package an import could not find, or `null` for any other failure - a missing local file included. */
const missingPackageOf = (error: unknown): null | string => {
  const specifier = /^Cannot find (?:module|package) '([^']+)'/.exec(
    errorMessage(error),
  )?.[1];

  return specifier === undefined ||
    specifier.startsWith(".") ||
    isAbsolute(specifier)
    ? null
    : specifier;
};

/**
 * The parts of the app's `drizzle.config.ts` the migrator and status need,
 * with drizzle's own defaults: `./migrations`, and `drizzle.__drizzle_migrations`
 * for the journal table.
 *
 * A production image may leave out `drizzle-kit`, which the config imports, so
 * a package that is not installed warns and keeps the defaults.
 *
 * @throws ConfigError when the config fails to load for any other reason: the
 * defaults could name another journal table than the one the app migrates with.
 */
export const readDrizzleConfig = async (
  root: string = process.cwd(),
): Promise<DrizzleProjectConfig> => {
  const configPath = findDrizzleConfig(root);
  const config: DrizzleProjectConfig = {
    dialect: null,
    migrationsFolder: join(root, "migrations"),
    migrationsSchema: "drizzle",
    migrationsTable: "__drizzle_migrations",
  };

  if (configPath === null) return config;

  let loaded: Record<string, unknown> & { default?: Record<string, unknown> };
  try {
    const jiti = createJiti(import.meta.url, {
      alias: { "@/": `${join(root, "src")}/` },
      interopDefault: true,
    });
    loaded = await jiti.import(configPath);
  } catch (error) {
    const missing = missingPackageOf(error);
    if (missing === null) {
      throw new ConfigError(`Failed to load ${configPath}`, {
        cause: error,
        details: [errorMessage(error)],
      });
    }
    console.warn(
      `[VitNode] Could not load ${relative(root, configPath)}: "${missing}" is not installed. Using the default ./migrations folder and "drizzle.__drizzle_migrations" table.`,
    );

    return config;
  }

  const declared = loaded.default ?? loaded;
  const migrations = (declared.migrations ?? {}) as {
    schema?: unknown;
    table?: unknown;
  };

  if (typeof declared.out === "string" && declared.out.length > 0) {
    config.migrationsFolder = resolve(root, declared.out);
  }
  if (typeof declared.dialect === "string") config.dialect = declared.dialect;
  if (typeof migrations.table === "string") {
    config.migrationsTable = migrations.table;
  }
  if (typeof migrations.schema === "string") {
    config.migrationsSchema = migrations.schema;
  }
  const schema = (
    Array.isArray(declared.schema) ? declared.schema : [declared.schema]
  ).filter((pattern): pattern is string => typeof pattern === "string");
  if (schema.length > 0) config.schema = schema;

  return config;
};

const isAlreadyCreatedError = (error: unknown): boolean => {
  const TOLERATED = new Set([
    "23505", // unique_violation - lost the insert race
    "42710", // duplicate_object - lost the create race
  ]);

  for (let current = error, depth = 0; current != null && depth < 5; depth++) {
    const code =
      typeof current === "object" ? ownPgErrorCode(current) : undefined;

    if (code && TOLERATED.has(code)) return true;

    current = (current as { cause?: unknown }).cause;
  }

  return false;
};

// Every `regconfig` literal referenced by the generated `search_vector` column
// (see SEARCH_TEXT_CONFIGS) has to exist on the target database before the
// column is created - Postgres resolves all branches of the `CASE`, even ones no
// row will hit, at column-creation time. The Snowball configs (english, german,
// ...) ship with every Postgres, but `polish` is a hunspell dictionary only
// VitNode's Docker image bakes in. On managed hosts (e.g. Supabase) those
// dictionary files can't be installed, so we register a `COPY = simple` fallback
// for any missing config: search still tokenizes and matches, it just skips
// stemming. Configs that already exist (including a real dictionary) are left
// untouched.
const ensureSearchTextConfigs = async (
  dbClient: VitNodeApiConfig["dbProvider"],
): Promise<void> => {
  const wanted = [...new Set(Object.values(SEARCH_TEXT_CONFIGS))];
  if (wanted.length === 0) return;

  const existing = (await dbClient.execute(
    sql`SELECT cfgname FROM pg_ts_config`,
  )) as unknown as { cfgname: string }[];
  const have = new Set(existing.map(row => row.cfgname));
  const missing = wanted.filter(name => !have.has(name));
  if (missing.length === 0) return;

  console.log(
    `\x1b[33m[VitNode]\x1b[0m No dictionary installed for text-search config(s) [${missing.join(
      ", ",
    )}] - registering a "COPY = simple" fallback (search works, stemming is skipped).`,
  );

  for (const name of missing) {
    try {
      // `name` is a hard-coded value from SEARCH_TEXT_CONFIGS, never user input,
      // and Postgres has no `CREATE ... IF NOT EXISTS` for text-search configs.
      await dbClient.execute(
        sql.raw(`CREATE TEXT SEARCH CONFIGURATION "${name}" (COPY = simple)`),
      );
    } catch (err) {
      // Another process created it first, which is fine - see
      // `isAlreadyCreatedError` for why this needs two SQLSTATEs and a walk down
      // the cause chain. `withMigrationLock` makes the race rare rather than
      // impossible, so the tolerance is worth having correct.
      if (!isAlreadyCreatedError(err)) {
        throw err;
      }
    }
  }
};

/** Every field Postgres attaches to an error, as lines a person can read. */
export const describePostgresError = (err: unknown): string[] => {
  const e = err as {
    detail?: string;
    hint?: string;
    message?: string;
    position?: string;
    query?: string;
    severity?: string;
    where?: string;
  };

  // postgres.js puts the SQLSTATE in `code`, Bun.SQL in `errno`.
  const code =
    typeof err === "object" && err !== null ? ownPgErrorCode(err) : undefined;

  return [
    ...(e.severity ? [`Severity:  ${e.severity}`] : []),
    ...(code ? [`SQLSTATE:  ${code}`] : []),
    `Message:   ${e.message ?? String(err)}`,
    ...(e.detail ? [`Detail:    ${e.detail}`] : []),
    ...(e.hint ? [`Hint:      ${e.hint}`] : []),
    ...(e.where ? [`Where:     ${e.where}`] : []),
    ...(e.position ? [`Position:  ${e.position}`] : []),
    ...(e.query ? ["Failing SQL:", e.query] : []),
  ];
};

export const runMigrations = async ({
  config: given,
  drizzle,
  log = message => {
    console.log(`[VitNode] ${message}`);
  },
  root = process.cwd(),
}: {
  config?: VitNodeApiConfig;
  drizzle?: DrizzleProjectConfig;
  log?: (message: string) => void;
  root?: string;
} = {}) => {
  const config = given ?? (await getConfig({ type: "api.config" }));

  // Provision any missing text-search configs before applying migrations, so the
  // generated `search_vector` column can resolve every `regconfig`.
  await ensureSearchTextConfigs(config.dbProvider);

  const { migrationsFolder, migrationsSchema, migrationsTable, schema } =
    drizzle ?? (await readDrizzleConfig(root));

  try {
    // Run migrations in-process instead of shelling out to `drizzle-kit migrate`:
    // that CLI swallows the underlying Postgres error and just exits 1, which
    // makes failures impossible to diagnose. The in-process migrator throws the
    // real error. Both use the journal table `drizzle.config.ts` names, so this
    // resumes exactly where `drizzle-kit` left off.
    await migrate(config.dbProvider, {
      migrationsFolder,
      migrationsSchema,
      migrationsTable,
    });
  } catch (err) {
    // The in-process migrator throws Postgres' own error, with every field
    // that explains it - kept whole rather than squashed into one line.
    throw new RuntimeError("Database migration failed.", {
      cause: err,
      details: describePostgresError(err),
    });
  }

  try {
    await restoreMissingIndexes({
      log,
      migrationsFolder,
      query: async text => await config.dbProvider.execute(sql.raw(text)),
      root,
      schema: schema ?? [],
    });
  } catch (err) {
    throw new RuntimeError("Restoring missing indexes failed.", {
      cause: err,
      details: describePostgresError(err),
    });
  }
};

/**
 * The advisory-lock key every VitNode bootstrap serialises on.
 *
 * Arbitrary, and stable forever: it identifies "somebody is preparing this
 * database" and nothing else. Postgres advisory locks live in a single
 * cluster-wide namespace keyed by number, so the only property that matters is
 * that VitNode always picks the same one.
 */
const MIGRATION_LOCK_KEY = 4_675_309;

/** How long to wait for another bootstrap before giving up. */
const MIGRATION_LOCK_WAIT_MS = 120_000;

const MIGRATION_LOCK_POLL_MS = 250;

/**
 * A dedicated Postgres session that does nothing but hold the migration lock.
 *
 * Three calls, and the third is the one that makes the shape worth naming:
 * `close` exists because this session is *not* the application's. It is opened
 * for the bootstrap and shut when the bootstrap ends.
 */
interface MigrationLock {
  close: () => Promise<void>;
  tryLock: () => Promise<boolean>;
  unlock: () => Promise<void>;
}

/**
 * `application_name` for the lock connection, so `pg_stat_activity` says what
 * the idle session holding an advisory lock is for.
 */
const MIGRATION_LOCK_APPLICATION_NAME = "vitnode-migration-lock";

/**
 * Opens the connection the migration lock is held on, or `null`.
 *
 * ## Why this is a connection of its own
 *
 * An advisory lock belongs to a *session*, so the lock has to be taken and
 * released on one connection that stays open for the whole bootstrap.
 * `postgres`' own `reserve()` pins one out of the application's pool, and that
 * deadlocks.
 *
 * The pool has a size. `drizzle({ connection })` passes an app's options through
 * to `postgres`, so `max: 1` is a configuration a VitNode app is entitled to
 * have - a serverless function or a small container has every reason to. With
 * `max: 1`, `reserve()` takes the only connection there is; `runMigrations` then
 * asks the same pool for one to migrate on, and waits for a connection that
 * cannot be returned until the migration it is blocking has finished. Nothing
 * times out and nothing errors: the terminal simply stops.
 *
 * So the lock gets a connection the pool does not know about, and every pooled
 * connection stays available for the work being serialised. The bootstrap then
 * needs exactly one application connection, which is the smallest pool anybody
 * can configure.
 *
 * ## Why it is built from the app's own options
 *
 * `sql.options` is `postgres`' parsed connection configuration and part of its
 * public surface (`Sql.options: ParsedOptions`). Handing it back to `postgres()`
 * is supported by construction - `parseOptions` returns an already-parsed object
 * untouched - so the lock connects to the same database, as the same user, with
 * the same TLS settings and the same custom socket as the application, without
 * this code knowing what any of those are. Nothing is re-derived from an
 * environment variable, which is what would break the moment an app built its
 * `dbProvider` from something other than `POSTGRES_URL`.
 *
 * Four fields are overridden, and each is about this connection being
 * short-lived and solitary: one connection, no idle recycling while the lock is
 * held, its own server-parameter and type caches rather than the application's,
 * and a recognisable `application_name`.
 *
 * ## When there is no lock
 *
 * A driver whose client carries no such options runs unlocked rather than
 * failing. VitNode supports whatever `dbProvider` an app configures, and
 * refusing to migrate on one this cannot introspect would be a worse outcome
 * than the race it avoids - which, for the single-process case that every
 * non-monorepo app has, does not exist anyway.
 */
export const openMigrationLock = (
  dbClient: VitNodeApiConfig["dbProvider"],
): MigrationLock | null => {
  const options = (
    dbClient.$client as unknown as {
      options?: Record<string, unknown>;
    }
  ).options;

  // `shared` is how `postgres` itself recognises an options object it has
  // already parsed, and the reason handing one back is safe. Its absence means
  // this is not a postgres.js client.
  if (
    typeof options !== "object" ||
    options === null ||
    !("shared" in options)
  ) {
    return null;
  }

  const client = postgres({
    ...options,
    connection: {
      ...(options.connection as Record<string, unknown> | undefined),
      application_name: MIGRATION_LOCK_APPLICATION_NAME,
    },
    idle_timeout: null,
    max: 1,
    parameters: {},
    shared: { retries: 0, typeArrayMap: {} },
    // The app's parsed options carry fields `postgres`' public `Options` type
    // does not name - it is the input type, and this is an output object. The
    // runtime contract is the one above: `parseOptions` short-circuits on
    // `shared` and returns it as it stands.
  } as unknown as Parameters<typeof postgres>[0]);

  return {
    close: async () => {
      await client.end({ timeout: 5 });
    },
    tryLock: async () => {
      const [row] =
        await client`SELECT pg_try_advisory_lock(${MIGRATION_LOCK_KEY}) AS locked`;

      return row.locked === true;
    },
    unlock: async () => {
      await client`SELECT pg_advisory_unlock(${MIGRATION_LOCK_KEY})`;
    },
  };
};

/**
 * Runs `run` with the migration lock held, given a lock to hold it on.
 *
 * The decisions, separated from the connection so they can be stated without a
 * database: acquire or wait, wait with a deadline, say so once, release in a
 * `finally`, and close the session whether or not the lock was ever taken.
 * `sleep` is injected for the same reason - a test for the deadline should not
 * spend two minutes proving it.
 *
 * `pg_try_advisory_lock` in a loop rather than the blocking `pg_advisory_lock`,
 * because a blocking wait cannot say why it is waiting. This one says so once,
 * and gives up after two minutes rather than hanging a developer's terminal
 * forever.
 *
 * A `null` lock runs `run` unlocked - see {@link openMigrationLock}.
 *
 * Exported for `./database-bootstrap.test.ts`, which drives it with a fake lock
 * and a fake single-connection pool. That is the only way to state the property
 * this layer exists for - that holding the lock costs the application pool
 * nothing - without a Postgres.
 */
export const runWithMigrationLock = async ({
  initMessage = "[VitNode]",
  lock,
  log = message => {
    console.log(`${initMessage} ${message}`);
  },
  run,
  sleep = async ms => {
    await new Promise(resolve => setTimeout(resolve, ms));
  },
}: {
  initMessage?: string;
  lock: MigrationLock | null;
  /** Where the one "waiting for another process" notice goes. */
  log?: (message: string) => void;
  run: () => Promise<void>;
  sleep?: (ms: number) => Promise<void>;
}): Promise<void> => {
  if (lock === null) {
    await run();

    return;
  }

  const deadline = Date.now() + MIGRATION_LOCK_WAIT_MS;
  let held = false;
  let announced = false;

  try {
    while (!held) {
      held = await lock.tryLock();

      if (held) break;

      if (Date.now() > deadline) {
        throw new Error(
          `Timed out after ${String(
            MIGRATION_LOCK_WAIT_MS / 1000,
          )}s waiting for another process to finish preparing this database. If nothing else is running, a previous run was killed mid-migration - reconnect and retry, or check for a stuck session with "SELECT * FROM pg_locks WHERE locktype = 'advisory'".`,
        );
      }

      if (!announced) {
        log(
          "Another process is preparing this database - waiting for it to finish...",
        );
        announced = true;
      }

      await sleep(MIGRATION_LOCK_POLL_MS);
    }

    await run();
  } finally {
    if (held) {
      try {
        await lock.unlock();
      } catch {
        // The connection is already gone, which released the lock with it.
      }
    }

    try {
      await lock.close();
    } catch {
      // Nothing left to close, which is the state this wanted anyway.
    }
  }
};

/**
 * Runs a bootstrap with the database's migration lock held.
 *
 * Because more than one process legitimately wants to prepare the same database
 * at the same time. Every app that *reads* the schema gates its `dev` script on
 * the bootstrap - the API, and any single app that mounts the API in-process -
 * so a monorepo `turbo dev` starts two of them at once. Without a lock they
 * both call `migrate()` on one database: at best one fails with "relation
 * already exists", at worst two `drizzle-kit generate` runs each write a
 * migration directory for the same schema change and the history forks.
 *
 * With it, the first process does the work and the second waits, then finds
 * nothing pending and starts. That is what makes "gate every runtime" safe
 * rather than merely well intentioned, and it is the same reason a horizontally
 * scaled deployment could run this without its replicas racing.
 *
 * The lock is held on a connection of its own, so the application pool is left
 * entirely to the work being serialised - see {@link openMigrationLock}.
 */
export const withMigrationLock = async (
  dbClient: VitNodeApiConfig["dbProvider"],
  initMessage: string,
  run: () => Promise<void>,
  log?: (message: string) => void,
): Promise<void> => {
  await runWithMigrationLock({
    initMessage,
    lock: openMigrationLock(dbClient),
    log,
    run,
  });
};

/**
 * One row of `core_languages`, as the seed writes it.
 *
 * Named because it is the whole output of the pure function below - the shape a
 * test can assert without a Postgres.
 */
export interface SeedLanguage {
  code: string;
  default: boolean;
  name: string;
  protected: boolean;
  timezone: string;
}

/**
 * The languages a fresh database is seeded with, when the API declares none.
 *
 * `en` alone, and the one place in VitNode where a timezone is guessed rather
 * than configured - which is why this is the *fallback* and `i18n.timeZone` wins
 * whenever an app has one.
 */
const DEFAULT_SEED_LANGUAGES: SeedLanguage[] = [
  {
    code: "en",
    default: true,
    name: "English (USA)",
    protected: true,
    timezone: "America/New_York",
  },
];

/**
 * The `core_languages` rows an API config asks for.
 *
 * Read from the API config, never from a frontend's: the web app is a sibling
 * this command cannot find from the app that owns the schema.
 *
 * ## The rules
 *
 * - No `i18n`, or no locales: {@link DEFAULT_SEED_LANGUAGES}. The API's own
 *   locale list is derived from what the installed packages ship when it has no
 *   block, which is not a statement about what the *site* offers - so seeding
 *   from it would write a language row per installed translation.
 * - `enabled: false` is dropped, matching `localeRoutingFromConfig`: a language
 *   the app has switched off should 404 rather than get a row that makes it
 *   selectable in the AdminCP. If that leaves nothing, the default list stands.
 * - `default` and `protected` mark `defaultLocale`, which falls back to `"en"`
 *   exactly as the API runtime's does, and then to the first configured locale
 *   when the app does not serve `en` at all - a database with no default
 *   language is not a state anything downstream can read.
 * - `timeZone` is the installation's, for every row.
 */
export const languagesFromApiConfig = (
  i18n: undefined | VitNodeApiI18nConfig,
): SeedLanguage[] => {
  const locales = (i18n?.locales ?? []).filter(
    locale => locale.enabled !== false,
  );

  if (locales.length === 0) return DEFAULT_SEED_LANGUAGES;

  const declared = i18n?.defaultLocale ?? "en";
  const defaultLocale = locales.some(locale => locale.code === declared)
    ? declared
    : locales[0].code;
  const timezone = i18n?.timeZone ?? "UTC";

  return locales.map(locale => ({
    code: locale.code,
    default: locale.code === defaultLocale,
    name: locale.name,
    protected: locale.code === defaultLocale,
    timezone,
  }));
};

export const initialDataForDatabase = async (given?: VitNodeApiConfig) => {
  const config = given ?? (await getConfig({ type: "api.config" }));
  const dbClient = config.dbProvider;

  const [roleCount] = await dbClient
    .select({
      count: count(),
    })
    .from(core_roles)
    .limit(1);

  const languages = languagesFromApiConfig(config.i18n);
  const { code: defaultLanguageCode } =
    languages.find(language => language.default) ?? languages[0];

  // Idempotent by `code`, which is what lets a locale be added to the config and
  // picked up by the next `db:prepare` without touching the rows already there.
  await dbClient
    .insert(core_languages)
    .values(languages)
    .onConflictDoNothing({ target: core_languages.code });

  if (roleCount.count === 0) {
    const roles = await dbClient
      .insert(core_roles)
      .values([
        {
          protected: true,
          guest: true,
          allowReact: false,
          allowMentions: false,
          allowUploadFiles: false,
        },
        {
          protected: true,
          default: true,
        },
        {
          protected: true,
          color: "hsl(122, 80%, 45%)",
        },
        {
          protected: true,
          root: true,
          color: "hsl(0, 100%, 50%)",
        },
      ])
      .returning({ id: core_roles.id });

    /**
     * Role names, in the installation's default language and no other.
     *
     * Deliberately not one row per configured locale: these are four English
     * words a `pl` installation would then see twice, once as a translation
     * nobody wrote. VitNode's own fallback already covers the gap - a role with
     * no row for the reader's language renders the default language's - so a
     * missing translation is a missing translation rather than a wrong one.
     * Renaming a role in the AdminCP is how a real name gets there.
     *
     * The *code* has to be a language that exists, though: `languageCode`
     * references `core_languages.code`, and an installation need not serve `en`.
     */
    await dbClient.insert(core_languages_words).values(
      [
        { role: roles[0].id, value: "Guest" },
        { role: roles[1].id, value: "Member" },
        { role: roles[2].id, value: "Moderator" },
        { role: roles[3].id, value: "Administrator" },
      ].map(({ role, value }) => ({
        itemId: role,
        languageCode: defaultLanguageCode,
        pluginCode: "core",
        tableName: "core_roles",
        value,
        variable: "name",
      })),
    );

    await dbClient.insert(core_moderators_permissions).values([
      {
        roleId: roles[2].id,
        protected: true,
        unrestricted: true,
      },
      {
        roleId: roles[3].id,
        protected: true,
        unrestricted: true,
      },
    ]);

    await dbClient.insert(core_admin_permissions).values({
      roleId: roles[3].id,
      protected: true,
      unrestricted: true,
    });
  }

  await seedReportReasons(dbClient, defaultLanguageCode);
  await seedReactions(dbClient, defaultLanguageCode);
};

/** The default reactions, once - into an empty catalog only, so a deleted one stays deleted. */
const seedReactions = async (
  dbClient: VitNodeApiConfig["dbProvider"],
  languageCode: string,
) => {
  const [reactionCount] = await dbClient
    .select({ count: count() })
    .from(core_reactions)
    .limit(1);
  if (reactionCount.count > 0) return;

  const reactions = await dbClient
    .insert(core_reactions)
    .values(
      REACTIONS_DEFAULT.map((reaction, position) => ({
        code: reaction.code,
        icon: reaction.icon,
        kind: reaction.icon.startsWith("emoji:")
          ? ("emoji" as const)
          : ("icon" as const),
        points: reaction.points,
        position,
      })),
    )
    .onConflictDoNothing({ target: core_reactions.code })
    .returning({ code: core_reactions.code, id: core_reactions.id });

  const words = reactions.flatMap(({ code, id }) => {
    const reaction = REACTIONS_DEFAULT.find(item => item.code === code);
    if (!reaction) return [];

    return [
      {
        itemId: id,
        languageCode,
        pluginCode: "core",
        tableName: "core_reactions",
        value: reaction.title,
        variable: "title",
      },
    ];
  });
  if (words.length > 0) {
    await dbClient.insert(core_languages_words).values(words);
  }
};

const seedReportReasons = async (
  dbClient: VitNodeApiConfig["dbProvider"],
  languageCode: string,
) => {
  const [reasonCount] = await dbClient
    .select({ count: count() })
    .from(core_moderation_report_reasons)
    .limit(1);
  if (reasonCount.count > 0) return;

  const reasons = await dbClient
    .insert(core_moderation_report_reasons)
    .values(
      MODERATION_DEFAULT_REPORT_REASONS.map((reason, position) => ({
        code: reason.code,
        position,
        requiresDetails: reason.requiresDetails,
      })),
    )
    .onConflictDoNothing({ target: core_moderation_report_reasons.code })
    .returning({
      code: core_moderation_report_reasons.code,
      id: core_moderation_report_reasons.id,
    });

  const words = reasons.flatMap(({ code, id }) => {
    const reason = MODERATION_DEFAULT_REPORT_REASONS.find(
      item => item.code === code,
    );
    if (!reason) return [];

    return (["title", "description"] as const).map(variable => ({
      itemId: id,
      languageCode,
      pluginCode: "core",
      tableName: "core_moderation_report_reasons",
      value: reason[variable],
      variable,
    }));
  });
  if (words.length > 0)
    await dbClient.insert(core_languages_words).values(words);
};

/**
 * One step of a database bootstrap: what it does, and what to print while it does
 * it.
 *
 * A record rather than a bare function so the *order* can be asserted without a
 * database. That is the whole reason this type is exported: the failure this
 * layer exists to prevent is not a broken migration, it is a migration that runs
 * beside the dev server instead of before it, and no amount of Postgres proves
 * the difference. `database-bootstrap.test.ts` reads this list.
 */
export interface DatabaseBootstrapStep {
  action: () => Promise<void>;
  label: string;
}

/**
 * The steps of a database bootstrap, in the order they must run - and nothing
 * else.
 *
 * Pure, and separated from the running so it can be stated as a list. Every step
 * is idempotent, which is what makes it safe to run this before *every* dev
 * server start rather than guarding it behind a marker file: `drizzle`'s own
 * `__drizzle_migrations` table decides what is pending, `initialDataForDatabase`
 * upserts the languages and only seeds roles into an empty table, and
 * `ensureSearchTextConfigs` skips configs that already exist. There is no
 * first-run state anywhere in VitNode, and there must not be - a marker file is
 * a second source of truth that a fresh clone, a wiped volume or a colleague's
 * machine immediately disagrees with.
 *
 * ## Why generation is one of the steps
 *
 * `generate` is a flag rather than an assumption because the two callers want
 * different things, but development has always wanted generation: VitNode's
 * documented workflow for adding a content type is
 * `build:plugins && db:migrate`, and the migration for a plugin's new tables
 * does not exist until `drizzle-kit generate` writes it. Dropping generation
 * from the dev bootstrap would leave that documented flow needing a command the
 * docs do not mention. It is a no-op when the schema matches the last snapshot,
 * so it costs a `drizzle-kit` round trip and nothing else.
 */
export const databaseBootstrapSteps = ({
  generate,
}: {
  generate: boolean;
}): DatabaseBootstrapStep[] => [
  ...(generate
    ? [{ action: generateDatabaseMigrations, label: "Generate migrations..." }]
    : []),
  { action: runMigrations, label: "Apply pending migrations..." },
  { action: initialDataForDatabase, label: "Ensure initial data..." },
];

/**
 * `vitnode db:prepare` - everything a database needs before anything serves a
 * request.
 *
 * Awaited to completion by whatever starts a dev server, and that sequencing is
 * the point rather than a detail. Serialised by
 * {@link withMigrationLock}, because more than one runtime legitimately gates on
 * it: the API and any single app that mounts the API both need the schema before
 * they start, and a monorepo `turbo dev` launches them at once. Run concurrently with `vite dev` or
 * `tsx watch`, a bootstrap turns every fresh checkout into a race: the first
 * requests hit a schema that is still being built, and what a developer sees is
 * an arbitrary Postgres error from a page rather than a migration log from their
 * terminal. So this resolves or it throws, and the caller starts nothing until it
 * has resolved.
 *
 * Nothing here prepares a plugin or writes a route file: a plugin's routes are
 * compiled into a literal registry by the app's own Vite plugin, on every dev
 * start and every build. See `@vitnode/core/framework/vite`. A web app that
 * talks to a separate API owns no schema, so its `dev` script does not call this.
 */
export const databaseBootstrap = async ({
  generate = true,
  initMessage = "[VitNode]",
  log = message => {
    console.log(`${initMessage} ${message}`);
  },
}: {
  generate?: boolean;
  initMessage?: string;
  /** Where progress goes - the CLI passes its own UI. */
  log?: (message: string) => void;
}): Promise<void> => {
  const config = await getConfig({ type: "api.config" });
  const steps = databaseBootstrapSteps({ generate });

  await withMigrationLock(
    config.dbProvider,
    initMessage,
    async () => {
      for (const [index, step] of steps.entries()) {
        log(`[${index + 1}/${steps.length}] ${step.label}`);

        // Each step builds on the one before.
        // react-doctor-disable-next-line react-doctor/async-await-in-loop
        await step.action();
      }
    },
    log,
  );
};
