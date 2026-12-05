/**
 * Fills a running VitNode install with demo content that reads like a real
 * community: people with profiles, and per area (forum for now) the
 * conversations they have. Everything goes through the same HTTP APIs the
 * site uses, so events, notifications, search and caches behave as they would
 * for real members.
 *
 *   pnpm demo:seed                    # every module, localhost:3000
 *   pnpm demo:seed --only forum
 *   pnpm demo:seed --cleanup last     # or --cleanup <runId>
 *
 * The APIs stamp everything "now", so afterwards the run moves its content
 * back over `--days` (default 42) straight in Postgres - posts, edits,
 * reactions, follows, notifications, join dates - and clears the Redis caches
 * that held the old dates. Connection settings come from the environment or
 * `apps/web/.env` (POSTGRES_URL, REDIS_URL, REDIS_PASSWORD).
 *
 * What a run creates is recorded in `runs/<runId>.json` for `--cleanup`.
 * Every demo account signs in with the password in `people.ts`.
 */
import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";

import type { DemoContext, DemoMember, DemoModule } from "./types";

import { forumDemo } from "./forum";
import { api, Client, CORE_PLUGIN } from "./lib/client";
import { loadDemoEnv, purgeDemoCache, withDemoDatabase } from "./lib/database";
import { DemoImageStore } from "./lib/images";
import { DemoVideoStore } from "./lib/videos";
import { DEMO_PASSWORD, DEMO_PEOPLE, demoEmail } from "./people";

/** In the order they run. Later modules can reuse what earlier ones made. */
const MODULES: DemoModule[] = [forumDemo as DemoModule];

const SCRIPT_DIR = dirname(resolve(process.argv[1] ?? "."));
const RUNS_DIR = join(SCRIPT_DIR, "runs");
const REPO_ROOT = resolve(SCRIPT_DIR, "../..");
/** Pages cached by the SSR page cache, whichever module rendered them. */
const PAGE_CACHE_PREFIX = "vitnode:page-cache:";
const HOUR = 3_600_000;

const { values: args } = parseArgs({
  options: {
    "admin-email": { default: "test@test.com", type: "string" },
    "admin-password": { default: "Test123!", type: "string" },
    "allow-remote": { default: false, type: "boolean" },
    base: { default: "http://localhost:3000", type: "string" },
    cleanup: { type: "string" },
    "database-url": { type: "string" },
    days: { default: "42", type: "string" },
    help: { default: false, short: "h", type: "boolean" },
    "no-backdate": { default: false, type: "boolean" },
    only: { type: "string" },
    "redis-url": { type: "string" },
    seed: { default: "vitnode-demo", type: "string" },
  },
});

if (args.help) {
  console.log(`Usage: pnpm demo:seed [options]

  --only <ids>            Comma-separated modules to run (${MODULES.map(m => m.id).join(", ")})
  --base <url>            Install to fill (default http://localhost:3000)
  --admin-email <email>   Admin that creates accounts and structure (default test@test.com)
  --admin-password <pw>   (default Test123!)
  --seed <text>           Changes who reacts to what (default vitnode-demo)
  --days <n>              How far back the content goes (default 42)
  --no-backdate           Leave everything dated now (no database access)
  --database-url <url>    Postgres for backdating (default POSTGRES_URL, from apps/web/.env)
  --redis-url <url>       Redis to clear after backdating (default REDIS_URL)
  --cleanup <runId|last>  Delete everything a run created, then exit
  --allow-remote          Allow a --base other than localhost

Modules:
${MODULES.map(m => `  ${m.id.padEnd(10)} ${m.description}`).join("\n")}`);
  process.exit(0);
}

const base = new URL(args.base ?? "http://localhost:3000");
if (
  !["localhost", "127.0.0.1", "::1"].includes(base.hostname) &&
  !args["allow-remote"]
) {
  throw new Error(
    `Refusing to fill ${base.origin}: it is not localhost. Pass --allow-remote if you mean it.`,
  );
}

const log = (line: string) => {
  console.log(`  ${line}`);
};

// ---------------------------------------------------------------------------
// Seeded random, so the same --seed gives the same reactions
// ---------------------------------------------------------------------------

let state = [...(args.seed ?? "")].reduce(
  (hash, char) => Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0,
  2166136261,
);
const random = (): number => {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// ---------------------------------------------------------------------------
// Manifest
// ---------------------------------------------------------------------------

interface Manifest {
  base: string;
  modules: Record<string, object>;
  runId: string;
  startedAt: string;
  /** Accounts this run created; reused ones are left alone on cleanup. */
  users: number[];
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
  const client = new Client(base, label);
  const result = await client.request(api(CORE_PLUGIN, "/users/sign_in"), {
    body: { email, password, ...(isAdmin ? { isAdmin: true } : {}) },
    method: "POST",
  });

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
    args["admin-email"] ?? "",
    args["admin-password"] ?? "",
    true,
  );
  if (!admin) {
    throw new Error(
      `Admin sign-in failed. Is the app running at ${base.origin}, and are --admin-email/--admin-password right?`,
    );
  }

  return admin;
};

// ---------------------------------------------------------------------------
// Seed
// ---------------------------------------------------------------------------

const seed = async () => {
  const only = args.only?.split(",").map(id => id.trim());
  const modules = only ? MODULES.filter(m => only.includes(m.id)) : MODULES;
  const unknown = only?.filter(id => !MODULES.some(m => m.id === id)) ?? [];
  if (unknown.length > 0)
    throw new Error(`Unknown module: ${unknown.join(", ")}`);

  const runId = `demo-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")}`;
  const manifest: Manifest = {
    base: base.origin,
    modules: {},
    runId,
    startedAt: new Date().toISOString(),
    users: [],
  };
  console.log(`Demo run ${runId} against ${base.origin}`);
  const admin = await signInAdmin();

  // The admin's own user session posts as the site's staff.
  const staffClient = await signIn(
    "staff",
    args["admin-email"] ?? "",
    args["admin-password"] ?? "",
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

  // People ------------------------------------------------------------------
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
    }

    const client = await signIn(person.handle, email, DEMO_PASSWORD);
    const user = client ? await sessionOf(client) : null;
    if (!client || !user) {
      throw new Error(
        `Could not create or sign in "${person.name}" (${String(created.status)} ${JSON.stringify(created.data).slice(0, 300)}). A user with that name may already exist; clean up the earlier run first.`,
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

  const days = Number(args.days);
  if (!(days >= 1 && days <= 365)) throw new Error("--days must be 1-365.");
  const now = new Date();
  const activity = new Map<number, { first: Date; last: Date }>();

  const byHandle = new Map(members.map(m => [m.handle, m]));
  const context: DemoContext = {
    activity: (userId, at) => {
      const known = activity.get(userId);
      activity.set(userId, {
        first: !known || at < known.first ? at : known.first,
        last: !known || at > known.last ? at : known.last,
      });
    },
    admin,
    base,
    days,
    images: new DemoImageStore(join(SCRIPT_DIR, ".cache/images"), log),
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
    save: async () => {
      await saveManifest(manifest);
    },
    videos: new DemoVideoStore(join(SCRIPT_DIR, ".cache/videos"), log),
  };

  for (const module of modules) {
    console.log(`\n${module.id}`);
    const moduleState = module.initialState();
    manifest.modules[module.id] = moduleState;
    await module.seed(context, moduleState);
    await saveManifest(manifest);
  }

  if (args["no-backdate"]) {
    log("\nLeft dated now (--no-backdate).");
  } else {
    await backdate({ activity, days, manifest, members, modules, now });
  }

  console.log(`
Done. Open ${base.origin}/forum
Sign in as any member: <handle>@demo.example.com / ${DEMO_PASSWORD}
  (${DEMO_PEOPLE.map(p => p.handle).join(", ")})
Remove it again: pnpm demo:seed --cleanup ${runId}`);
};

// ---------------------------------------------------------------------------
// Backdate
// ---------------------------------------------------------------------------

const backdate = async ({
  activity,
  days,
  manifest,
  members,
  modules,
  now,
}: {
  activity: Map<number, { first: Date; last: Date }>;
  days: number;
  manifest: Manifest;
  members: DemoMember[];
  modules: DemoModule[];
  now: Date;
}) => {
  console.log(`\nbackdating over ${String(days)} days`);
  const env = await loadDemoEnv(REPO_ROOT);
  const databaseUrl = args["database-url"] ?? env.POSTGRES_URL;
  if (!databaseUrl) {
    log(
      "No POSTGRES_URL (environment, apps/web/.env or --database-url): everything stays dated now.",
    );

    return;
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

    return [
      {
        id: member.id,
        joined: new Date(joined).toISOString(),
        lastSeen: new Date(lastSeen).toISOString(),
      },
    ];
  });

  try {
    await withDemoDatabase(REPO_ROOT, databaseUrl, async sql => {
      for (const module of modules) {
        const state = manifest.modules[module.id];
        if (module.backdate && state) await module.backdate(sql, state);
      }
      for (const user of users) {
        await sql(
          `update core_users set "createdAt" = $1::timestamp, "lastSeenAt" = $2::timestamp where id = $3`,
          [user.joined, user.lastSeen, user.id],
        );
      }
    });
  } catch (error) {
    log(
      `Backdating failed, nothing was changed: ${error instanceof Error ? error.message : String(error)}`,
    );

    return;
  }
  log(
    `moved ${modules.map(m => m.id).join(", ")} and ${String(users.length)} members into the past`,
  );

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

// ---------------------------------------------------------------------------
// Cleanup
// ---------------------------------------------------------------------------

const cleanup = async (which: string) => {
  let runId = which;
  if (which === "last") {
    const runs = (await readdir(RUNS_DIR).catch(() => []))
      .filter(name => name.endsWith(".json"))
      .sort();
    const last = runs.at(-1);
    if (!last) throw new Error("No demo run to clean up.");
    runId = last.replace(/\.json$/, "");
  }
  const manifest = JSON.parse(
    await readFile(manifestPath(runId), "utf8"),
  ) as Manifest;
  const admin = await signInAdmin();
  console.log(`Cleaning up ${runId}`);

  for (const module of [...MODULES].reverse()) {
    const moduleState = manifest.modules[module.id];
    if (!moduleState) continue;
    console.log(`\n${module.id}`);
    await module.cleanup(admin, moduleState, log);
  }

  const env = await loadDemoEnv(REPO_ROOT);
  const databaseUrl = args["database-url"] ?? env.POSTGRES_URL;
  const withDatabase = MODULES.filter(
    m => m.cleanupDatabase && manifest.modules[m.id],
  );
  if (databaseUrl && withDatabase.length > 0) {
    await withDemoDatabase(REPO_ROOT, databaseUrl, async sql => {
      for (const module of withDatabase) {
        const moduleState = manifest.modules[module.id];
        if (moduleState) await module.cleanupDatabase?.(sql, moduleState);
      }
    });
  } else if (withDatabase.length > 0) {
    log(
      "No POSTGRES_URL: deleted topics keep their slugs, so the next run may hit CONTENT_DELIVERY_SLUG_RESERVED.",
    );
  }

  // One at a time, with one retry: erasing accounts that replied to and
  // reacted to each other can fail with a 409 when run in parallel.
  for (const id of manifest.users) {
    const erase = async () =>
      await admin.request(api(CORE_PLUGIN, `/admin/users/${String(id)}`), {
        body: { immediately: true },
        method: "DELETE",
      });
    let result = await erase();
    if (result.status === 409) result = await erase();
    if (!result.ok && result.status !== 404) {
      log(
        `account ${String(id)}: ${String(result.status)} ${JSON.stringify(result.data).slice(0, 300)}`,
      );
    }
  }
  log(`accounts deleted: ${String(manifest.users.length)}`);

  await rename(
    manifestPath(runId),
    join(RUNS_DIR, `${runId}.cleaned.json.bak`),
  );
  console.log(`\n${runId} is cleaned up.`);
};

(args.cleanup ? cleanup(args.cleanup) : seed()).catch((error: unknown) => {
  console.error(`\n${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
