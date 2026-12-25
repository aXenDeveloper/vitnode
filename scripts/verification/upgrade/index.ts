import { createHash } from "node:crypto";
import { appendFile, cp, readdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";

import type { Release } from "../packages/registry.ts";
import type { Result } from "../report.ts";
import type { Session, SessionOptions } from "../session.ts";
import type { Backup } from "./backup.ts";
import type { Hosting } from "./site.ts";
import type { Snapshot, Visitors } from "./snapshot.ts";
import type { Settled } from "./visit.ts";

import { expectEqual } from "../checks.ts";
import { VerificationError } from "../errors.ts";
import { createProject } from "../install.ts";
import {
  verifyInstalledTree,
  verifyLockfile,
} from "../packages/installed-tree.ts";
import { prepareProduction } from "../production.ts";
import { listMigrations } from "../project.ts";
import { MINUTE, runSession } from "../session.ts";
import { takeBackup } from "./backup.ts";
import { type Baseline, resolveBaseline } from "./baseline.ts";
import { CORE, FORUM } from "./client.ts";
import { DATA_CONTROLS, expectRefusal, runDataControl } from "./controls.ts";
import {
  baselineSession,
  digestOwnFiles,
  expectOwnFiles,
  followSetupGuides,
  makeItTheirs,
  OWN_FILES,
  PROFILE,
  PROFILE_NAME,
  RADIUS,
} from "./customer.ts";
import {
  addExtension,
  buildPlugins,
  EXTENSION,
  writeNote,
} from "./extension.ts";
import { writeReply } from "./fixture.ts";
import {
  countRows,
  type Delta,
  digestOf,
  expectDeployed,
  journalOf,
  readDelta,
  runVitnode,
  statusOf,
} from "./migrations.ts";
import { NEWCOMER, register, signIn } from "./people.ts";
import { rehearseRecovery } from "./recovery.ts";
import {
  BEFORE,
  cloneDatabase,
  DATABASE,
  openHosting,
  type Site,
  startSite,
  writeEnvironment,
} from "./site.ts";
import { expectSame, observe } from "./snapshot.ts";
import { settle, signedInAs, signEverybodyIn } from "./visit.ts";

export interface UpgradeOptions extends SessionOptions {
  /** Exact published version, or the newest one older than the candidate. */
  from?: string;
  /** Also rehearse failed migrations, restores and drift warnings. */
  recovery: boolean;
}

/** Enough to prove the comparison works; `--recovery` runs all of them. */
const QUICK_CONTROLS = ["missing-attachment", "altered-membership"];

export interface Upgraded extends Installed, Used {
  after: Snapshot;
  backup: Backup;
  delta: Delta;
  ownFiles: Record<string, string>;
  /** Signed in since the upgrade. */
  visitors: Visitors;
}

/** Points every VitNode range of the project at `version`. */
export const updateRanges = async (
  project: string,
  version: string,
): Promise<number> => {
  let changed = 0;
  const folders = ["."];
  for (const group of ["apps", "plugins"]) {
    const names = await readdir(join(project, group)).catch(() => []);
    folders.push(...names.map(name => join(group, name)));
  }
  for (const folder of folders) {
    const path = join(project, folder, "package.json");
    const text = await readFile(path, "utf8");
    // Text, not JSON: the customer's formatting and key order are theirs.
    const next = text.replaceAll(
      /("@vitnode\/[a-z-]+":\s*)"\^\d[^"]*"/g,
      (_, key: string) => {
        changed += 1;

        return `${key}"^${version}"`;
      },
    );
    if (next !== text) await writeFile(path, next);
  }

  return changed;
};

/** The compiled stylesheet of the page, to see the customer's own value. */
const servesOwnStyles = async (site: Site): Promise<boolean> => {
  const html = await (await fetch(site.origin)).text();
  const sheets = [...html.matchAll(/href="([^"]+\.css[^"]*)"/g)];
  const texts = await Promise.all(
    sheets.map(async ([, href]) =>
      (await fetch(new URL(href, site.origin))).text(),
    ),
  );
  const value = RADIUS.replace(/^0/, "0?").replace(".", "\\.");

  return texts.some(text => new RegExp(`--radius:\\s*${value}`).test(text));
};

const expectOwnStyles = async (site: Site): Promise<void> => {
  if (await servesOwnStyles(site)) return;
  throw new VerificationError(
    "upgrade-mismatch",
    "The pages are not served with the customer's own stylesheet.",
  );
};

export interface Installed {
  baseline: Baseline;
  earlier: Release;
  /** Whether the project has a plugin the customer wrote. */
  extended: boolean;
  hosting: Hosting;
  project: string;
}

/** The published release, installed, changed by the customer and deployed. */
export const installEarlierRelease = async (
  session: Session,
  options: UpgradeOptions,
) => {
  const { check, registry, stage } = session;
  const directory = join(session.artifacts, "baseline");
  const { baseline, release } = await stage(
    "resolve the baseline",
    2 * MINUTE,
    async signal => {
      const resolved = await resolveBaseline({
        candidate: session.candidate,
        directory,
        ...(options.from === undefined ? {} : { from: options.from }),
        profile: PROFILE_NAME,
        required: [...PROFILE.packages, session.candidate.target.scaffold],
        runId: session.runId,
        signal,
      });
      check(
        "baseline.published",
        `${resolved.baseline.version} (${resolved.baseline.selection}), ${String(resolved.baseline.packages.length)} packages from npm with their listed integrity`,
      );

      return resolved;
    },
  );
  const earlier: Release = { candidate: release, directory };
  await registry.serve(earlier);

  const theirs = baselineSession(session, earlier);
  const project = await createProject(theirs, PROFILE, "site", async created =>
    followSetupGuides(theirs, created),
  );
  await stage("make it the customer's own", 5 * MINUTE, async signal => {
    await makeItTheirs(session, project, signal);
    if (options.recovery) {
      await addExtension(
        theirs,
        join("site", basename(project)),
        project,
        signal,
      );
      check(
        "customer.extension",
        `a plugin of their own, ${EXTENSION}, with a table`,
      );
    }
  });

  const hosting = await stage("start PostgreSQL", 4 * MINUTE, async signal =>
    openHosting(session, signal),
  );
  await writeEnvironment(session, hosting, { database: DATABASE, project });
  await prepareProduction(theirs, {
    database: hosting.database,
    name: DATABASE,
    profile: PROFILE,
    project,
  });

  return { baseline, earlier, extended: options.recovery, hosting, project };
};

export interface Used {
  before: Snapshot;
  settled: Settled;
}

/** People and content, and everything a visitor can see of them. */
export const useEarlierRelease = async (
  session: Session,
  { extended, hosting, project }: Installed,
): Promise<Used> => {
  const app = join(project, PROFILE.appDirectory);
  const { check, stage } = session;
  const { before, settled } = await stage(
    "use the earlier release",
    4 * MINUTE,
    async signal => {
      const site = await startSite(session, {
        app,
        log: "site-earlier",
        port: hosting.port,
        signal,
      });
      const lived = await settle(session, hosting, {
        database: DATABASE,
        origin: site.origin,
      });
      if (extended) {
        lived.world.note = await writeNote(hosting, lived.world.users.member);
      }
      const facts = await observe({
        database: hosting.database,
        name: DATABASE,
        visitors: lived.visitors,
        world: lived.world,
      });
      await expectOwnStyles(site);
      await site.process.stop();
      check(
        "baseline.observed",
        `${String(Object.keys(facts).length)} facts as guest, member, crew, moderator and administrator`,
      );

      return { before: facts, settled: lived };
    },
  );
  await writeFile(
    join(session.artifacts, "before.json"),
    `${JSON.stringify(before, null, 2)}\n`,
  );
  session.evidence.push("before.json");

  return { before, settled };
};

/** Proves that the project got other bytes and not only another number. */
const expectOtherPackages = (session: Session, baseline: Baseline): void => {
  const same = baseline.packages.filter(
    ({ integrity, name }) =>
      session.candidate.packages.find(entry => entry.name === name)
        ?.integrity === integrity,
  );
  if (same.length > 0) {
    throw new VerificationError(
      "upgrade-mismatch",
      "The upgrade would install the same bytes again.",
      same.map(({ name }) => name),
    );
  }
};

/**
 * Stop, back up, update, build, migrate, start: the same project, the same
 * database and the same files, with every fact compared afterwards.
 */
export const upgradeInPlace = async (
  session: Session,
  { baseline, earlier, extended, hosting, project }: Installed,
  { before, settled }: Used,
): Promise<Upgraded> => {
  const { artifacts, candidate, check, registry, stage } = session;
  const { database } = hosting;
  const app = join(project, PROFILE.appDirectory);
  const target = {
    database,
    log: "upgrade",
    name: DATABASE,
    project,
  };

  const { backup, ownFiles } = await stage("back up", 2 * MINUTE, async () => {
    const taken = await takeBackup(session, hosting, {
      name: DATABASE,
      project,
    });
    await cloneDatabase(hosting, DATABASE, BEFORE);

    return { backup: taken, ownFiles: await digestOwnFiles(project) };
  });
  const lockfile = await readFile(join(project, "bun.lock"), "utf8");
  baseline.lockfile = {
    digest: createHash("sha256").update(lockfile).digest("hex"),
    file: "baseline.lock",
  };
  await writeFile(
    join(artifacts, "baseline.json"),
    `${JSON.stringify(baseline, null, 2)}\n`,
  );
  await writeFile(join(artifacts, "baseline.lock"), lockfile);
  session.evidence.push("baseline.json", "baseline.lock");

  await stage("update the packages", 8 * MINUTE, async signal => {
    await registry.serve();
    expectOtherPackages(session, baseline);
    const ranges = await updateRanges(project, candidate.target.version);
    await session.install({ cwd: project, log: "install-upgrade", signal });
    check(
      "upgrade.updated",
      `${String(ranges)} ranges from ${baseline.version} to ${candidate.target.version}, then bun install`,
    );
  });
  await stage("verify the updated packages", 2 * MINUTE, async () => {
    const installed = await verifyInstalledTree({
      candidate,
      checkoutRoot: session.root,
      directory: session.candidateDirectory,
      expected: PROFILE.packages,
      linkedOnly: true,
      projectRoot: project,
      temporary: session.env.TMPDIR,
    });
    check(
      "upgrade.packages",
      `the candidate's own bytes in ${installed.map(({ files, name }) => `${name} (${String(files)} files)`).join(", ")}`,
    );
    const pinned = await verifyLockfile({
      candidate,
      expected: PROFILE.packages,
      manager: PROFILE.packageManager,
      projectRoot: project,
    });
    check("upgrade.locked", `${pinned.file} ${pinned.digest}`);
  });

  const delta = await stage("prepare the upgrade", 8 * MINUTE, async signal => {
    const known = await listMigrations(project, PROFILE);
    const journal = await journalOf(database, DATABASE);
    if (extended) {
      await buildPlugins(session, project, "build-plugins", signal);
    }
    // Next to each other, as in the first release: the CLI reads the
    // packages from node_modules and never what the build writes.
    await Promise.all([
      session.run({
        args: ["run", "build"],
        command: PROFILE.packageManager,
        cwd: project,
        log: "build-upgrade",
        reason: "build-failed",
        signal,
      }),
      runVitnode(session, { ...target, signal }, [
        "db",
        "generate",
        "--name",
        "upgrade",
      ]),
    ]);
    const read = await readDelta(session, project, known);
    const status = await statusOf(session, { ...target, signal });
    expectEqual(
      "upgrade-mismatch",
      "Preparing the upgrade touched the database, or left another plan than the generated migration.",
      {
        applied: status.applied,
        drift: status.drift,
        journal: await journalOf(database, DATABASE),
        pending: status.pending,
      },
      {
        applied: known.length,
        drift: [],
        journal,
        pending: read.added.length,
      },
    );
    check(
      "upgrade.delta",
      read.added.length === 0
        ? "no schema change between the releases"
        : `${read.added.join(", ")} with ${String(read.statements)} statements, pending and not applied`,
    );

    return read;
  });

  await stage("migrate", 3 * MINUTE, async signal => {
    const digest = await digestOf(project);
    const journal = await journalOf(database, DATABASE);
    await runVitnode(session, { ...target, signal }, [
      "db",
      "migrate",
      "--yes",
    ]);
    const { applied } = await expectDeployed(
      session,
      { ...target, signal },
      delta.migrations,
    );
    expectEqual(
      "upgrade-mismatch",
      "Deploying changed the migration files, or the history before them.",
      {
        digest: await digestOf(project),
        journal: (await journalOf(database, DATABASE)).slice(0, journal.length),
      },
      { digest, journal },
    );
    check(
      "upgrade.migrated",
      `${String(applied)} applied, 0 pending, no drift, migration files and earlier history unchanged`,
    );
  });

  const observeNow = async (visitors: Visitors) =>
    observe({ database, name: DATABASE, visitors, world: settled.world });
  const start = async (log: string, signal: AbortSignal) =>
    startSite(session, { app, log, port: hosting.port, signal });

  const { after, visitors } = await stage(
    "use the upgraded site",
    4 * MINUTE,
    async signal => {
      const site = await start("site-upgraded", signal);
      const { users } = settled.world;
      expectEqual(
        "upgrade-mismatch",
        "Somebody who was signed in before the upgrade is not any more, or is somebody else.",
        await signedInAs(settled.visitors),
        { ...users, guest: null },
      );
      check("upgrade.sessions", "4 sessions from before still work");
      const again = await signEverybodyIn(site, settled.phone);
      check(
        "upgrade.accounts",
        "everybody signs in with their old password, the administrator with their old authenticator",
      );
      const facts = await observeNow(again);
      await writeFile(
        join(artifacts, "after.json"),
        `${JSON.stringify(facts, null, 2)}\n`,
      );
      session.evidence.push("after.json");
      check(
        "upgrade.data",
        expectSame("The upgrade changed what was there.", before, facts),
      );
      await expectOwnFiles(project, ownFiles);
      await expectOwnStyles(site);
      check(
        "upgrade.own-files",
        `${String(OWN_FILES.length)} files unchanged, their page, menu, text and styles still served`,
      );

      const { topics } = settled.world;
      const text = "Still nesting there after the works.";
      const reply = await writeReply(again.member, {
        parent: settled.world.replies[0],
        text,
        topic: topics.open.id,
      });
      await site.process.stop();
      const restarted = await start("site-restarted", signal);
      const { edges } = await again.guest.send<{
        edges: { author: { id: number }; body: unknown; id: number }[];
      }>(`${FORUM}/content/comments?topic=${String(topics.open.id)}`);
      const kept = edges.find(({ id }) => id === reply);
      if (
        kept?.author.id !== users.member ||
        !JSON.stringify(kept.body).includes(text)
      ) {
        throw new VerificationError(
          "upgrade-mismatch",
          "A reply written after the upgrade did not survive a restart.",
        );
      }
      expectSame(
        "Restarting the upgraded site changed something.",
        before,
        await observeNow(again),
      );
      check(
        "upgrade.new-content",
        "a new reply on the old topic is there after a restart, and so is everything else",
      );

      const newcomer = await register(restarted.origin, NEWCOMER, {
        owner: DATABASE,
        sink: hosting.mail,
      });
      const visitor = await signIn(restarted.origin, NEWCOMER);
      const { user } = await visitor.send<{
        user: { id: number; isAdmin: boolean; isModerator: boolean };
      }>(`${CORE}/users/session`);
      const crewRoom = await visitor.request(
        `${FORUM}/content/topics/${topics.crew.slug}`,
      );
      expectEqual(
        "upgrade-mismatch",
        "An account made after the upgrade has more rights than a member.",
        {
          crewRoom: crewRoom.status,
          id: user.id,
          isAdmin: user.isAdmin,
          isModerator: user.isModerator,
        },
        { crewRoom: 404, id: newcomer, isAdmin: false, isModerator: false },
      );
      check(
        "upgrade.no-bootstrap",
        "the next account is an ordinary member, not a second first administrator",
      );
      // What the controls compare with has to be the state they copy.
      const settledDown = await observeNow(again);
      await restarted.process.stop();

      return { after: settledDown, visitors: again };
    },
  );

  await stage("migrate again", 3 * MINUTE, async signal => {
    const state = async () => ({
      journal: await journalOf(database, DATABASE),
      rows: await countRows(database, DATABASE),
    });
    const settledDown = await state();
    await runVitnode(session, { ...target, signal }, [
      "db",
      "migrate",
      "--yes",
    ]);
    await expectDeployed(session, { ...target, signal }, delta.migrations);
    expectEqual(
      "upgrade-mismatch",
      "Migrating a second time added or removed something.",
      await state(),
      settledDown,
    );
    check(
      "upgrade.idempotent",
      `same journal and row counts in ${String(Object.keys(settledDown.rows).length)} tables`,
    );
  });

  return {
    after,
    backup,
    baseline,
    before,
    delta,
    earlier,
    extended,
    hosting,
    ownFiles,
    project,
    settled,
    visitors,
  };
};

export const verifyControls = async (
  session: Session,
  upgraded: Upgraded,
  ids: readonly string[],
): Promise<void> => {
  const { after, hosting, project, settled, visitors } = upgraded;
  await session.stage("control: overwritten file", MINUTE, async () => {
    const copy = join(session.work, "copies/own-files");
    for (const file of OWN_FILES) {
      await cp(
        join(project, PROFILE.appDirectory, file),
        join(copy, PROFILE.appDirectory, file),
        { recursive: true },
      );
    }
    const before = await digestOwnFiles(copy);
    await expectOwnFiles(copy, before);
    await appendFile(
      join(copy, PROFILE.appDirectory, "src/styles.css"),
      "/* from the template */\n",
    );
    await expectRefusal(session, "overwritten-file", async () =>
      expectOwnFiles(copy, before),
    );
  });
  for (const id of ids) {
    await session.stage(`control: ${id}`, 2 * MINUTE, async signal =>
      runDataControl(
        session,
        {
          app: join(project, PROFILE.appDirectory),
          database: DATABASE,
          facts: after,
          hosting,
          visitors,
          world: settled.world,
        },
        id,
        signal,
      ),
    );
  }
};

/**
 * The upgrade of a customer's site: an earlier release as npm has it, used in
 * production by several people, then updated in place to the candidate. Every
 * fact about it is compared before and after.
 */
export const runUpgrade = async (options: UpgradeOptions): Promise<Result> =>
  runSession(
    {
      ...options,
      kind: "upgrade",
      profile: PROFILE_NAME,
      title: options.recovery ? "Upgrade and recovery" : "Upgrade",
    },
    async session => {
      const installed = await installEarlierRelease(session, options);
      const upgraded = await upgradeInPlace(
        session,
        installed,
        await useEarlierRelease(session, installed),
      );
      await verifyControls(
        session,
        upgraded,
        options.recovery ? Object.keys(DATA_CONTROLS) : QUICK_CONTROLS,
      );
      // Last: it goes on to change the upgraded project.
      if (options.recovery) await rehearseRecovery(session, upgraded);
    },
  );
