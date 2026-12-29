/**
 * Fills a running VitNode install with demo content that reads like a real
 * community: people with profiles, avatars and covers (`profiles.ts`),
 * roles (`roles.ts`), custom profile fields (`profile-fields.ts`), temporary
 * roles and promotion rules (`role-automation.ts`), and per area (forum, blog)
 * the conversations they have, with the reports and warnings (`warnings.ts`)
 * moderators deal with and the word filters (`filters.ts`) some posts run into.
 * Everything goes through the same HTTP APIs the site uses, so events,
 * notifications, search and caches behave as they would for real members.
 *
 *   bun run demo:seed                    # every module, localhost:3000
 *   bun run demo:seed --only forum
 *   bun run demo:seed --analytics-showcase --days 120
 *   bun run demo:seed --cleanup last     # or --cleanup <runId>
 *
 * The APIs stamp everything "now", so afterwards the run moves its content
 * back over `--days` (default 42) straight in Postgres - posts, edits,
 * reactions, follows, notifications, join dates - and clears the Redis caches
 * that held the old dates. The posts' saved translations go in the same way
 * (`lib/translations.ts`), and automatic translation is off until they are
 * saved, so a run never calls the AI model. Connection settings come from the environment or
 * `apps/api/.env` (POSTGRES_URL, REDIS_URL, REDIS_PASSWORD).
 *
 * In the same transaction it writes the history Advanced Analytics reports on
 * (`analytics/`): the days members came back and the views per day. With
 * `--analytics-showcase` a few hundred more members join over 120 days, with
 * threads, comments and reports of their own, inserted directly.
 *
 * What a run creates is recorded in `runs/<runId>.json` for `--cleanup`.
 * Every demo account signs in with the password in `people.ts`.
 */
import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";

import type { DemoPersona } from "./analytics/members";
import type { AnalyticsState } from "./analytics/state";
import type {
  DemoContext,
  DemoMember,
  DemoModule,
  DemoPublicReader,
} from "./types";

import { dayOf } from "./analytics/calendar";
import {
  cleanupDemoFacts,
  cleanupDemoReactions,
  cleanupDemoReports,
  cleanupDemoStory,
  waitingDays,
} from "./analytics/cleanup";
import { type AnalyticsSummary, enrichDemoHistory } from "./analytics/enrich";
import { refreshAnalytics } from "./analytics/refresh";
import { blogDemo } from "./blog";
import { cleanupDemoWordFilters, seedDemoWordFilters } from "./filters";
import { forumDemo } from "./forum";
import { legalDemo } from "./legal";
import { answerOf, api, Client, CORE_PLUGIN } from "./lib/client";
import { loadDemoEnv, purgeDemoCache, withDemoDatabase } from "./lib/database";
import { DemoImageStore } from "./lib/images";
import { seededRandom } from "./lib/random";
import { pauseAutoTranslation } from "./lib/translations";
import { DemoVideoStore } from "./lib/videos";
import { DEMO_PASSWORD, DEMO_PEOPLE, demoEmail } from "./people";
import {
  cleanupDemoProfileFields,
  type CreatedProfileField,
  seedDemoProfileFields,
} from "./profile-fields";
import { seedDemoProfileImages } from "./profiles";
import { roleAutomationDemo } from "./role-automation";
import { cleanupDemoRoles, seedDemoRoles } from "./roles";
import { cleanupDemoWarningReasons, seedDemoWarningReasons } from "./warnings";

/**
 * In the order they run. Later modules can reuse what earlier ones made. The
 * casts widen each module's state type: the runner only ever hands a module
 * the state its own `initialState` made.
 */
const MODULES: DemoModule[] = [
  forumDemo as DemoModule,
  blogDemo as DemoModule,
  // After the modules that post: promotion rules look at what members wrote.
  roleAutomationDemo as DemoModule,
  // Last: once a Terms version requiring acceptance is in effect, members who
  // have not accepted it cannot post.
  legalDemo as DemoModule,
];

const SCRIPT_DIR = dirname(resolve(process.argv[1] ?? "."));
const RUNS_DIR = join(SCRIPT_DIR, "runs");
const REPO_ROOT = resolve(SCRIPT_DIR, "../..");
/** Pages cached by the SSR page cache, whichever module rendered them. */
const PAGE_CACHE_PREFIX = "vitnode:page-cache:";
const HOUR = 3_600_000;
/** `--now` must leave what is scheduled for later still ahead of us. */
const OLDEST_NOW = 48 * HOUR;
const ANALYTICS_REPORTS = [
  "overview",
  "members",
  "retention",
  "content",
  "forum",
  "moderation",
] as const;

/** How often the people of `people.ts` come by; the others are regulars. */
const PERSONAS: Readonly<Record<string, DemoPersona | null>> = {
  // Signed up to advertise, and only ever did that.
  deals: null,
  hana: "casual",
  ines: "casual",
  leo: "casual",
  maya: "contributor",
  sofia: "contributor",
  tomasz: "contributor",
};

const { values: args } = parseArgs({
  options: {
    "admin-email": { default: "test@test.com", type: "string" },
    "admin-password": { default: "Test123!", type: "string" },
    "allow-remote": { default: false, type: "boolean" },
    "analytics-showcase": { default: false, type: "boolean" },
    api: { type: "string" },
    base: { default: "http://localhost:3000", type: "string" },
    cleanup: { type: "string" },
    "database-url": { type: "string" },
    days: { type: "string" },
    help: { default: false, short: "h", type: "boolean" },
    "no-backdate": { default: false, type: "boolean" },
    now: { type: "string" },
    only: { type: "string" },
    "redis-url": { type: "string" },
    seed: { default: "vitnode-demo", type: "string" },
  },
});

if (args.help) {
  console.log(`Usage: bun run demo:seed [options]

  --only <ids>            Comma-separated modules to run (${MODULES.map(m => m.id).join(", ")})
  --base <url>            Install to fill (default http://localhost:3000)
  --api <url>             Its API, when it runs separately (default VITNODE_API_URL, from apps/api/.env, else localhost:8000 for the local demo)
  --admin-email <email>   Admin that creates accounts and structure (default test@test.com)
  --admin-password <pw>   (default Test123!)
  --seed <text>           Changes who reacts to what (default vitnode-demo)
  --days <n>              How far back the content goes, 1-365 (default 42, 120 for the showcase)
  --analytics-showcase    Add a few hundred members with visits, threads and reports for Advanced Analytics
  --now <iso>             End the timeline here instead of now, at most 48 hours ago (to compare two runs)
  --no-backdate           Leave everything dated now, unviewed and without saved translations (no database access, no analytics history)
  --database-url <url>    Postgres for backdating and translations (default POSTGRES_URL, from apps/api/.env)
  --redis-url <url>       Redis to clear after backdating (default REDIS_URL)
  --cleanup <runId|last>  Delete everything a run created, then exit
  --allow-remote          Allow a --base or --api other than localhost

Modules:
${MODULES.map(m => `  ${m.id.padEnd(10)} ${m.description}`).join("\n")}`);
  process.exit(0);
}

const base = new URL(args.base);
// The site's pages read from VITNODE_API_URL when it names a separate API
// server, so content and uploads go there too, or the site would not find the
// files.
let apiBase = base;
const resolveApi = async () => {
  apiBase = new URL(
    args.api ??
      (await loadDemoEnv(REPO_ROOT)).VITNODE_API_URL ??
      (base.origin === "http://localhost:3000"
        ? "http://localhost:8000"
        : base.href),
  );
  for (const url of [base, apiBase]) {
    if (
      !["localhost", "127.0.0.1", "::1"].includes(url.hostname) &&
      !args["allow-remote"]
    ) {
      throw new Error(
        `Refusing to fill ${url.origin}: it is not localhost. Pass --allow-remote if you mean it.`,
      );
    }
  }
};

const log = (line: string) => {
  console.log(`  ${line}`);
};

// Seeded, so the same --seed gives the same reactions.
const random = seededRandom(args.seed);

/** How many days the run spans, checked before anything is created. */
const timelineDays = (): number => {
  const days = Number(args.days ?? (args["analytics-showcase"] ? 120 : 42));
  if (!(days >= 1 && days <= 365)) throw new Error("--days must be 1-365.");

  return days;
};

/** The one clock of the run: every date is counted back from here. */
const timelineEnd = (): Date => {
  const actual = new Date();
  if (args.now === undefined) return actual;
  const now = new Date(args.now);
  const age = actual.getTime() - now.getTime();
  if (!(age >= 0 && age <= OLDEST_NOW)) {
    throw new Error("--now must be an ISO date within the last 48 hours.");
  }

  return now;
};

interface Manifest {
  /** The history written for Advanced Analytics. Missing in older runs. */
  analytics?: AnalyticsState;
  base: string;
  modules: Record<string, object>;
  /** Custom profile fields this run created; reused ones are left alone on cleanup. */
  profileFields?: CreatedProfileField[];
  /** Roles this run created; reused ones are left alone on cleanup. */
  roles?: number[];
  runId: string;
  startedAt: string;
  /** Accounts this run created; reused ones are left alone on cleanup. */
  users: number[];
  /** Warning reasons this run created or turned on; turned off on cleanup. */
  warningReasons?: number[];
  /** Word filters this run added; deleted on cleanup. */
  wordFilters?: number[];
}

const manifestPath = (runId: string) => join(RUNS_DIR, `${runId}.json`);
const saveManifest = async (manifest: Manifest) => {
  await mkdir(RUNS_DIR, { recursive: true });
  await writeFile(
    manifestPath(manifest.runId),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
};

const signIn = async (
  label: string,
  email: string,
  password: string,
  isAdmin = false,
): Promise<Client | null> => {
  const client = new Client(base, label, apiBase);
  const result = await client.request<{
    challengeToken?: string;
    error?: string;
  }>(api(CORE_PLUGIN, "/users/sign_in"), {
    body: { email, password, ...(isAdmin ? { isAdmin: true } : {}) },
    method: "POST",
  });

  if (
    result.status === 401 &&
    result.data?.error === "mfa_required" &&
    result.data.challengeToken
  ) {
    if (!process.stdin.isTTY)
      throw new Error(
        "Run the demo in a terminal to enter the authenticator code.",
      );
    const terminal = createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    try {
      const code = await terminal.question(
        `Enter a fresh authenticator code for ${label}: `,
      );
      if (!/^\d{6}$/.test(code.trim())) throw new Error("Expected six digits.");
      const verified = await client.request(
        api(CORE_PLUGIN, "/users/sign_in/mfa"),
        {
          body: {
            challengeToken: result.data.challengeToken,
            code: code.trim(),
          },
          method: "POST",
        },
      );
      if (!verified.ok)
        throw new Error(
          "Authenticator code rejected. Use a fresh code for each session.",
        );
      return client;
    } finally {
      terminal.close();
    }
  }
  return result.ok ? client : null;
};

const sessionOf = async (client: Client) =>
  (
    await client.send<{ user: { id: number; name: string } | null }>(
      api(CORE_PLUGIN, "/users/session"),
    )
  ).user;

const signInAdmin = async (): Promise<Client> => {
  const admin = await signIn(
    "admin",
    args["admin-email"],
    args["admin-password"],
    true,
  );
  if (!admin) {
    throw new Error(
      `Admin sign-in failed. Is the app running at ${base.origin}, and are --admin-email/--admin-password right?`,
    );
  }

  return admin;
};

/**
 * Accepts the Terms version in effect for every member who still has to, so
 * an earlier run's legal documents never stop this run from posting.
 */
const acceptCurrentTerms = async (members: DemoMember[]) => {
  let accepted = 0;
  for (const member of members) {
    const state = await member.client.request<{
      effective: { languageCode: string; version: number } | null;
      standing: { status: string };
    }>(api(CORE_PLUGIN, "/legal/terms/acceptance"));
    if (
      !state.ok ||
      state.data.standing.status !== "required" ||
      !state.data.effective
    )
      continue;
    await member.client.send(api(CORE_PLUGIN, "/legal/terms/accept"), {
      body: {
        accepted: true,
        languageCode: state.data.effective.languageCode,
        version: state.data.effective.version,
      },
      method: "POST",
    });
    accepted++;
  }
  if (accepted > 0) log(`terms accepted for ${String(accepted)} members`);
};

/** Named after the minute; a second run in the same one gets a letter. */
const newRunId = async (): Promise<string> => {
  const minute = `demo-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")}`;
  const names = await readdir(RUNS_DIR).catch(() => []);
  const free = ["", ..."bcdefghijklmnopqrstuvwxyz"].find(
    suffix => !names.some(name => name.startsWith(`${minute}${suffix}.`)),
  );
  if (free === undefined) throw new Error("Too many runs in one minute.");

  return `${minute}${free}`;
};

/** The manifests of runs not cleaned up yet, oldest first. */
const runFiles = async (): Promise<string[]> =>
  (await readdir(RUNS_DIR).catch(() => []))
    .filter(name => name.endsWith(".json"))
    .sort();

/** Runs recorded for this install and not cleaned up yet, oldest first. */
const activeRuns = async (): Promise<Manifest[]> => {
  const names = await runFiles();
  const runs = await Promise.all(
    names.map(
      async name =>
        JSON.parse(await readFile(join(RUNS_DIR, name), "utf8")) as Manifest,
    ),
  );

  return runs.filter(run => run.base === base.origin);
};

/** Stops before anything is created when an earlier run's content is in the way. */
const assertNoConflicts = async (admin: Client, modules: DemoModule[]) => {
  const runs = await activeRuns();
  for (const module of modules) {
    const conflict = await module.conflict?.(
      admin,
      runs.flatMap(({ modules: states, runId }) => {
        const state = states[module.id];

        return state ? [{ runId, state }] : [];
      }),
    );
    if (!conflict) continue;
    const { runId: owner, what } = conflict;
    const others = MODULES.filter(m => m.id !== module.id).map(m => m.id);
    // Later runs reuse the accounts of earlier ones, so they go first.
    const steps = owner
      ? `Clean up the earlier demo first, newest run first:\n${runs
          .filter(run => run.runId >= owner)
          .reverse()
          .map(run => `  bun run demo:seed --cleanup ${run.runId}`)
          .join("\n")}`
      : "No recorded demo run made them, so rename or delete them in the AdminCP.";
    throw new Error(
      `Nothing was created: ${what}.\n${steps}\nOr leave ${module.id} out: bun run demo:seed --only ${others.join(",")}`,
    );
  }
};

const seed = async () => {
  const only = args.only?.split(",").map(id => id.trim());
  const modules = only ? MODULES.filter(m => only.includes(m.id)) : MODULES;
  const unknown = only?.filter(id => !MODULES.some(m => m.id === id)) ?? [];
  if (unknown.length > 0)
    throw new Error(`Unknown module: ${unknown.join(", ")}`);

  const days = timelineDays();
  const now = timelineEnd();
  const runId = await newRunId();
  const manifest: Manifest = {
    base: base.origin,
    modules: {},
    profileFields: [],
    roles: [],
    runId,
    startedAt: new Date().toISOString(),
    users: [],
    warningReasons: [],
    wordFilters: [],
  };
  console.log(
    `Demo run ${runId} against ${base.origin}${apiBase.origin === base.origin ? "" : ` (API ${apiBase.origin})`}`,
  );
  const admin = await signInAdmin();
  await assertNoConflicts(admin, modules);

  // The admin's own user session posts as the site's staff.
  const staffClient = await signIn(
    "staff",
    args["admin-email"],
    args["admin-password"],
  );
  const staffUser = staffClient ? await sessionOf(staffClient) : null;
  if (!staffClient || !staffUser)
    throw new Error("The admin could not sign in to the site.");
  const members: DemoMember[] = [
    {
      client: staffClient,
      handle: "staff",
      id: staffUser.id,
      name: staffUser.name,
    },
  ];

  let reused = 0;
  for (const person of DEMO_PEOPLE) {
    const email = demoEmail(person.handle);
    const created = await admin.request<{ id?: number }>(
      api(CORE_PLUGIN, "/admin/users/create"),
      {
        body: { email, name: person.name, password: DEMO_PASSWORD },
        method: "POST",
      },
    );
    if (created.ok && typeof created.data.id === "number") {
      manifest.users.push(created.data.id);
      await saveManifest(manifest);
      // An install with email set up refuses sign-in until the address is
      // verified; demo addresses never receive the email.
      await admin.send(
        api(
          CORE_PLUGIN,
          `/admin/users/${String(created.data.id)}/verify-email`,
        ),
        { method: "POST" },
      );
    }

    const client = await signIn(person.handle, email, DEMO_PASSWORD);
    const user = client ? await sessionOf(client) : null;
    if (!client || !user) {
      throw new Error(
        `Could not create or sign in "${person.name}" (${answerOf(created)}). A user with that name may already exist; clean up the earlier run first.`,
      );
    }
    if (created.ok) {
      await client.send(api(CORE_PLUGIN, "/users/me"), {
        body: { headline: person.headline },
        method: "PATCH",
      });
    } else {
      reused++;
    }
    members.push({
      client,
      handle: person.handle,
      id: user.id,
      name: person.name,
    });
  }
  log(
    `people: ${String(DEMO_PEOPLE.length)} (${String(reused)} already existed)`,
  );
  await acceptCurrentTerms(members);

  const images = new DemoImageStore(join(SCRIPT_DIR, ".cache/images"), log);
  await seedDemoProfileImages({ images, log, members });

  const roleIds = await seedDemoRoles({
    admin,
    log,
    members,
    onCreated: async id => {
      manifest.roles?.push(id);
      await saveManifest(manifest);
    },
  });

  await seedDemoProfileFields({
    admin,
    log,
    members,
    onCreated: async field => {
      manifest.profileFields?.push(field);
      await saveManifest(manifest);
    },
    roleIds,
  });

  const warningReasons = await seedDemoWarningReasons({
    admin,
    log,
    onEnabled: async id => {
      manifest.warningReasons?.push(id);
      await saveManifest(manifest);
    },
  });

  // Before the forum, whose filtered posts are written to meet them.
  await seedDemoWordFilters({
    admin,
    log,
    onCreated: async ids => {
      manifest.wordFilters?.push(...ids);
      await saveManifest(manifest);
    },
  });

  const activity: Activity = new Map();

  const byHandle = new Map(members.map(m => [m.handle, m]));
  const context: DemoContext = {
    activity: (userId, at) => {
      const known = activity.get(userId);
      const seenOn = known?.days ?? new Set<string>();
      activity.set(userId, {
        // What is planned for later is not a visit yet.
        days: at > now ? seenOn : seenOn.add(dayOf(at)),
        first: !known || at < known.first ? at : known.first,
        last: !known || at > known.last ? at : known.last,
      });
    },
    admin,
    days,
    images,
    log,
    member: handle => {
      const found = byHandle.get(handle);
      if (!found) throw new Error(`No demo member "${handle}".`);

      return found;
    },
    members,
    mention: handle => {
      const found = byHandle.get(handle);

      return found ? { id: found.id, label: found.name } : undefined;
    },
    now,
    random,
    role: key => {
      const id = roleIds.get(key);
      if (id === undefined) throw new Error(`No demo role "${key}".`);

      return id;
    },
    save: async () => {
      await saveManifest(manifest);
    },
    videos: new DemoVideoStore(join(SCRIPT_DIR, ".cache/videos"), log),
    warningReasons,
  };

  const resumeAutoTranslation = await pauseAutoTranslation(admin, log);
  const stop = () => {
    void resumeAutoTranslation().finally(() => process.exit(130));
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  let analytics: AnalyticsSummary | null = null;
  try {
    for (const module of modules) {
      console.log(`\n${module.id}`);
      const moduleState = module.initialState();
      manifest.modules[module.id] = moduleState;
      await module.seed(context, moduleState);
      await saveManifest(manifest);
    }

    if (args["no-backdate"]) {
      log(
        "\nLeft dated now (--no-backdate). Skipped the analytics history: it is written to the database along with the old dates.",
      );
    } else {
      analytics = await backdate({
        activity,
        admin,
        days,
        manifest,
        members,
        modules,
        now,
      });
    }
  } finally {
    // After `backdate`, which saves the translations.
    await resumeAutoTranslation();
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
  }

  console.log(`
Done. Run ${runId}. Open ${modules.map(m => `${base.origin}${m.path ?? `/${m.id}`}`).join(" or ")}
Sign in as any member: <handle>@demo.example.com / ${DEMO_PASSWORD}
  (${DEMO_PEOPLE.map(p => p.handle).join(", ")})${
    analytics
      ? `

Advanced Analytics:
${ANALYTICS_REPORTS.map(report => `  ${base.origin}/admin/core/analytics/${report}`).join("\n")}
`
      : ""
  }
Remove it again: bun run demo:seed --cleanup ${runId}`);
};

/** What each member did: the first and last moment, and every day of it. */
type Activity = Map<number, { days: Set<string>; first: Date; last: Date }>;

const backdate = async ({
  activity,
  admin,
  days,
  manifest,
  members,
  modules,
  now,
}: {
  activity: Activity;
  admin: Client;
  days: number;
  manifest: Manifest;
  members: DemoMember[];
  modules: DemoModule[];
  now: Date;
}): Promise<AnalyticsSummary | null> => {
  console.log(`\nbackdating over ${String(days)} days`);
  const env = await loadDemoEnv(REPO_ROOT);
  const databaseUrl = args["database-url"] ?? env.POSTGRES_URL;
  if (!databaseUrl) {
    log(
      "No POSTGRES_URL (environment, apps/api/.env or --database-url): everything stays dated now, and there is no analytics history.",
    );

    return null;
  }

  // Regulars joined around the opening, newcomers just before their first post.
  const opened = now.getTime() - (days * 24 + 20) * HOUR;
  const created = new Set(manifest.users);
  const users = members.flatMap(member => {
    const seen = activity.get(member.id);
    if (!created.has(member.id) || !seen) return [];
    const person = DEMO_PEOPLE.find(p => p.handle === member.handle);
    const latestJoin = seen.first.getTime() - HOUR;
    const joined =
      person?.joined === undefined
        ? Math.min(opened + random() * 36 * HOUR, latestJoin)
        : seen.first.getTime() - person.joined * 24 * HOUR;
    const lastSeen = Math.min(
      seen.last.getTime() + (5 + random() * 85) * 60_000,
      now.getTime(),
    );
    const persona = PERSONAS[member.handle];

    return [
      {
        activeDays: seen.days,
        id: member.id,
        joinedAt: new Date(joined),
        lastSeen: new Date(lastSeen).toISOString(),
        name: member.name,
        persona: persona === undefined ? ("regular" as const) : persona,
      },
    ];
  });

  const guest = new Client(base, "guest", apiBase);
  const readPublic: DemoPublicReader = async path => {
    const result = await guest.request<Record<string, unknown>>(path);

    return result.ok ? result.data : null;
  };

  let analytics: AnalyticsSummary | null = null;
  try {
    await withDemoDatabase(REPO_ROOT, databaseUrl, async sql => {
      for (const module of modules) {
        const state = manifest.modules[module.id];
        if (module.backdate && state) {
          await module.backdate(sql, state, readPublic);
        }
      }
      for (const user of users) {
        await sql(
          `update core_users set "createdAt" = $1::timestamp, "lastSeenAt" = $2::timestamp where id = $3`,
          [user.joinedAt.toISOString(), user.lastSeen, user.id],
        );
      }
      analytics = await enrichDemoHistory(sql, {
        days,
        facts: modules.flatMap(module => {
          const state = manifest.modules[module.id];

          return module.analytics && state ? [module.analytics(state)] : [];
        }),
        members: users,
        now,
        runId: manifest.runId,
        save: async state => {
          manifest.analytics = state;
          await saveManifest(manifest);
        },
        seed: args.seed,
        showcase: args["analytics-showcase"],
        staffId: members[0]?.id ?? 0,
        startsAt: new Date(opened),
      });
    });
  } catch (error) {
    delete manifest.analytics;
    await saveManifest(manifest);
    log(
      `Backdating failed, nothing was changed: ${error instanceof Error ? error.message : String(error)}`,
    );

    return null;
  }
  log(
    `moved ${modules.map(m => m.id).join(", ")} and ${String(users.length)} members into the past`,
  );

  await purgeCaches(modules);
  await reportAnalytics(admin, databaseUrl, analytics);

  return analytics;
};

/** Prints what the history holds and has the site count it. */
const reportAnalytics = async (
  admin: Client,
  databaseUrl: string,
  analytics: AnalyticsSummary | null,
) => {
  if (!analytics) return;
  console.log("\nanalytics history");
  log(`covered: ${analytics.coverage}`);
  for (const line of analytics.inserted) log(line);
  for (const line of analytics.skipped) log(`skipped: ${line}`);
  if (analytics.others > 0) {
    log(
      `careful: ${String(analytics.others)} accounts of your own were here before today. Reports show them as inactive on the seeded days until you clean up.`,
    );
  }
  for (const { label, ok, value } of analytics.checks) {
    log(`${ok ? "ok    " : "FAILED"} ${label} (${value})`);
    if (!ok) process.exitCode = 1;
  }
  if (await refreshHistory(admin, databaseUrl)) {
    log("active members are counted for every finished day");
  }
};

const refreshHistory = async (
  admin: Client,
  databaseUrl: string,
): Promise<boolean> =>
  await refreshAnalytics(admin, {
    log,
    waiting: async () => {
      let waiting = 0;
      await withDemoDatabase(REPO_ROOT, databaseUrl, async sql => {
        waiting = await waitingDays(sql);
      });

      return waiting;
    },
  });

/** Drops the pages and stats cached before the database was changed directly. */
const purgeCaches = async (modules: readonly DemoModule[]) => {
  const env = await loadDemoEnv(REPO_ROOT);
  const redisUrl = args["redis-url"] ?? env.REDIS_URL;
  if (!redisUrl) return;
  try {
    const deleted = await purgeDemoCache(
      REPO_ROOT,
      { password: env.REDIS_PASSWORD, url: redisUrl },
      [PAGE_CACHE_PREFIX, ...modules.flatMap(m => m.cachePrefixes ?? [])],
    );
    log(`cleared ${String(deleted)} cached entries`);
  } catch (error) {
    log(
      `Could not clear the cache (${error instanceof Error ? error.message : String(error)}). Pages may show the old dates for a few minutes.`,
    );
  }
};

const cleanup = async (which: string) => {
  let runId = which;
  if (which === "last") {
    const last = (await runFiles()).at(-1);
    if (!last) throw new Error("No demo run to clean up.");
    runId = last.replace(/\.json$/, "");
  }
  const manifest = JSON.parse(
    await readFile(manifestPath(runId), "utf8"),
  ) as Manifest;
  const admin = await signInAdmin();
  console.log(`Cleaning up ${runId}`);
  const env = await loadDemoEnv(REPO_ROOT);
  const databaseUrl = args["database-url"] ?? env.POSTGRES_URL;
  const { analytics } = manifest;

  // Showcase accounts the API has to erase; all of them without a database.
  let showcaseUsers = analytics?.users ?? [];
  const posts = MODULES.flatMap(module => {
    const state = manifest.modules[module.id];

    return state ? (module.posts?.(state) ?? []) : [];
  });
  if (databaseUrl) {
    await withDemoDatabase(REPO_ROOT, databaseUrl, async sql => {
      await cleanupDemoReports(sql, manifest.users, posts);
      if (analytics) showcaseUsers = await cleanupDemoStory(sql, analytics);
    });
    if (analytics) {
      log(
        `showcase deleted: ${String(analytics.users.length)} members, ${String(analytics.topics.length)} topics, ${String(analytics.reports.length)} reports`,
      );
    }
  }

  for (const module of [...MODULES].reverse()) {
    const moduleState = manifest.modules[module.id];
    if (!moduleState) continue;
    console.log(`\n${module.id}`);
    await module.cleanup(admin, moduleState, log);
  }

  const withDatabase = MODULES.filter(
    m => m.cleanupDatabase && manifest.modules[m.id],
  );
  if (databaseUrl) {
    await withDemoDatabase(REPO_ROOT, databaseUrl, async sql => {
      for (const module of withDatabase) {
        const moduleState = manifest.modules[module.id];
        if (moduleState) await module.cleanupDatabase?.(sql, moduleState);
      }
      await cleanupDemoReactions(sql, posts);
    });
  } else if (withDatabase.length > 0) {
    log(
      "No POSTGRES_URL: deleted topics keep their slugs, so the next run may hit CONTENT_DELIVERY_SLUG_RESERVED.",
    );
  }

  // One at a time, with one retry: erasing accounts that replied to and
  // reacted to each other can fail with a 409 when run in parallel.
  for (const id of [...showcaseUsers, ...manifest.users]) {
    const erase = async () =>
      await admin.request(api(CORE_PLUGIN, `/admin/users/${String(id)}`), {
        body: { immediately: true },
        method: "DELETE",
      });
    let result = await erase();
    if (result.status === 409) result = await erase();
    if (!result.ok && result.status !== 404) {
      log(`account ${String(id)}: ${answerOf(result)}`);
    }
  }
  log(`accounts deleted: ${String(manifest.users.length)}`);

  // After the accounts, so few members still hold a demo role.
  await cleanupDemoProfileFields(admin, manifest.profileFields ?? [], log);
  await cleanupDemoRoles(admin, manifest.roles ?? [], log);
  await cleanupDemoWarningReasons(admin, manifest.warningReasons ?? [], log);
  await cleanupDemoWordFilters(admin, manifest.wordFilters ?? [], log);

  if (analytics && databaseUrl) {
    await withDemoDatabase(REPO_ROOT, databaseUrl, async sql => {
      await cleanupDemoFacts(sql, analytics);
    });
    await purgeCaches(MODULES);
    if (await refreshHistory(admin, databaseUrl)) {
      log("analytics history removed, active members counted again");
    }
  } else if (analytics) {
    // Keep the manifest: it is the only record of what is left.
    throw new Error(
      "No POSTGRES_URL: the analytics coverage is still there. Run the cleanup again with --database-url.",
    );
  }

  await rename(
    manifestPath(runId),
    join(RUNS_DIR, `${runId}.cleaned.json.bak`),
  );
  console.log(`\n${runId} is cleaned up.`);
};

resolveApi()
  .then(async () => await (args.cleanup ? cleanup(args.cleanup) : seed()))
  .catch((error: unknown) => {
    console.error(
      `\n${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
  });
