/**
 * Checks of the selector and the verdict, on Node's own test runner:
 *
 *   bun run verify:self
 *
 * They need no service and no build, but they belong to the verification
 * system, which stays out of Vitest and Turborepo.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, describe, it } from "node:test";

import type { Failure, ResultKind } from "../report.ts";
import type { Change, Diff } from "./select.ts";
import type { Clock } from "./verdict.ts";

import {
  AREAS,
  JOURNEY_IDS,
  journeyOf,
  journeysOf,
} from "../../../e2e/catalog.ts";
import { parseChanges, readDiff } from "./diff.ts";
import { RULES } from "./ownership.ts";
import { idOfCase, planProblems } from "./plan.ts";
import { selectEverything, selectForChanges } from "./select.ts";
import { partition } from "./shards.ts";
import { judge, shardFolder } from "./verdict.ts";

const SHA = "a".repeat(40);
const OPTIONS = { candidateSha: SHA, durations: {} };
const RANGE = { base: SHA, head: SHA, mergeBase: SHA };

const select = (
  changes: (Change | string)[],
  extra: Partial<Diff> = {},
  options: Partial<Parameters<typeof selectForChanges>[1]> = {},
) =>
  selectForChanges(
    {
      changes: changes.map(change =>
        typeof change === "string" ? { path: change, status: "M" } : change,
      ),
      doubts: [],
      range: RANGE,
      ...extra,
    },
    { ...OPTIONS, ...options },
  );

const idsOf = (plan: ReturnType<typeof select>) => plan.cases.map(idOfCase);
const areasOf = (plan: ReturnType<typeof select>) =>
  plan.areas.selected.map(({ area }) => area);
const SMOKE = journeysOf("smoke");
const EVERY_PR_JOURNEY = journeysOf("pr");

const assertBroad = (plan: ReturnType<typeof select>) => {
  assert.deepEqual(
    EVERY_PR_JOURNEY.filter(id => !idsOf(plan).includes(id)),
    [],
  );
  assert.equal(plan.upgrade.run, true);
  assert.ok(plan.installs.some(({ profile }) => profile === "bun-core"));
};

describe("selection", () => {
  it("runs Blog journeys and smoke for a Blog change", () => {
    const plan = select(["plugins/blog/src/pages/post-page.tsx"]);
    assert.deepEqual(areasOf(plan), ["blog"]);
    assert.ok(idsOf(plan).includes("BLOG-01"));
    assert.ok(!idsOf(plan).includes("FOR-02"));
    assert.deepEqual(
      SMOKE.filter(id => !idsOf(plan).includes(id)),
      [],
    );
    assert.equal(plan.upgrade.run, false);
    assert.deepEqual(plan.fallback, []);
  });

  it("runs Forum journeys for a Forum change", () => {
    const plan = select(["plugins/forum/src/pages/topic-page.tsx"]);
    assert.deepEqual(areasOf(plan), ["forum", "moderation"]);
    assert.ok(idsOf(plan).includes("FOR-02"));
    assert.ok(idsOf(plan).includes("SEARCH-01"));
    assert.ok(!idsOf(plan).includes("BLOG-01"));
  });

  it("joins the areas of every changed path", () => {
    const both = idsOf(
      select([
        "plugins/blog/src/pages/post-page.tsx",
        "plugins/forum/src/pages/topic-page.tsx",
      ]),
    );
    for (const id of ["BLOG-01", "FOR-02", "MOD-01"]) {
      assert.ok((both as string[]).includes(id), id);
    }
  });

  it("upgrades and widens for a plugin's schema, whatever else changed", () => {
    const plan = select(["README.md", "plugins/forum/src/database/topics.ts"]);
    assertBroad(plan);
    assert.deepEqual(plan.fallback, []);
  });

  it("covers restricted content when sign-in or permissions change", () => {
    const plan = select(["packages/api/src/lib/check-staff-permission.ts"]);
    for (const area of ["accounts", "admin", "files", "forum", "search"]) {
      assert.ok((areasOf(plan) as string[]).includes(area), area);
    }
  });

  it("counts a move for the folder it left and the one it joined", () => {
    const plan = select([
      {
        from: "plugins/blog/src/pages/shared.tsx",
        path: "plugins/forum/src/pages/shared.tsx",
        status: "R",
      },
    ]);
    assert.ok(idsOf(plan).includes("BLOG-01"));
    assert.ok(idsOf(plan).includes("FOR-02"));
  });

  it("treats a deletion like any other change", () => {
    const plan = select([
      { path: "plugins/blog/src/pages/blog-card.tsx", status: "D" },
    ]);
    assert.ok(idsOf(plan).includes("BLOG-01"));
  });

  it("widens for a path nobody owns, and names it", () => {
    const plan = select(["packages/new-thing/src/index.ts"]);
    assertBroad(plan);
    assert.match(plan.fallback.join(), /packages\/new-thing\/src\/index\.ts/);
  });

  it("widens when the history is missing, the diff is empty or unreadable", () => {
    assertBroad(select([], { doubts: ["no common commit"] }));
    assertBroad(select([]));
    assert.equal(parseChanges("M\0one\0R100\0two").doubts.length, 1);
    assert.equal(parseChanges("U\0one\0").doubts.length, 1);
  });

  it("omits every job for prose, and only for prose", () => {
    const prose = select(["docs/design/buttons.md", "AGENTS.md"]);
    assert.deepEqual(prose.cases, []);
    assert.match(prose.nothingToRun ?? "", /documentation/);
    assert.equal(prose.areas.omitted.length, AREAS.length);
    assert.deepEqual(planProblems(prose), []);
    for (const path of [
      // Compiled, shipped in a tarball, or a template of a new project.
      "apps/web/content/docs/dev/index.mdx",
      "packages/vitnode/README.md",
      "packages/create-vitnode-app/copy-of-vitnode-app/README.md",
    ]) {
      assert.notDeepEqual(select(["docs/a.md", path]).cases, [], path);
    }
  });

  it("runs smoke, not nothing, for unit tests and this site", () => {
    for (const path of [
      "packages/api/src/content/define.test.ts",
      "apps/web/content/docs/dev/index.mdx",
    ]) {
      const plan = select([path]);
      assert.deepEqual(idsOf(plan), SMOKE, path);
      assert.equal(plan.upgrade.run, false, path);
    }
  });

  it("runs a changed spec even when its tier is full", () => {
    const plan = select(["e2e/journeys/auth-03.journey.ts"]);
    assert.deepEqual(idsOf(plan).toSorted(), [...SMOKE, "AUTH-03"].toSorted());
  });

  it("widens when the checks themselves change", () => {
    for (const path of [
      "e2e/fixtures/site.ts",
      "scripts/verification/selection/ownership.ts",
      ".github/workflows/build-lint-test.yml",
      "bun.lock",
    ]) {
      assertBroad(select([path]));
    }
  });

  it("gives an area without a bounded journey its full ones", () => {
    const plan = select(["packages/stripe/src/index.ts"]);
    assert.ok(idsOf(plan).includes("PAY-01"));
  });

  it("explains every journey and area it leaves out", () => {
    const plan = select(["plugins/blog/src/routes.ts"]);
    assert.equal(plan.cases.length + plan.omitted.length, JOURNEY_IDS.length);
    assert.equal(
      plan.areas.selected.length + plan.areas.omitted.length,
      AREAS.length,
    );
    assert.ok(plan.omitted.every(({ reason }) => reason !== ""));
  });

  it("answers the same for the same diff in another order", () => {
    const paths = [
      "plugins/forum/src/routes.ts",
      "packages/api/src/emails/verify-email.tsx",
      "plugins/blog/src/routes.ts",
    ];
    assert.deepEqual(select(paths), select(paths.toReversed()));
  });
});

describe("ownership", () => {
  it("reaches every area with some path of this repository", () => {
    const root = resolve(__dirname, "../../..");
    const files = execFileSync("git", ["ls-files", "-z"], {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    })
      .split("\0")
      .filter(Boolean);
    const reached = new Set(
      RULES.filter(rule => files.some(rule.matches)).flatMap(
        ({ effect: { areas } }) => (Array.isArray(areas) ? areas : []),
      ),
    );
    assert.deepEqual(
      AREAS.filter(area => !reached.has(area)),
      [],
    );
    // A rule for a folder that was moved would quietly stop working.
    assert.deepEqual(
      RULES.filter(
        rule => rule.id !== "journey" && !files.some(rule.matches),
      ).map(({ id }) => id),
      [],
    );
  });

  it("gives every area a journey and every journey a spec", () => {
    assert.deepEqual(
      AREAS.filter(
        area => !JOURNEY_IDS.some(id => journeyOf(id).areas.includes(area)),
      ),
      [],
    );
    const specs = readdirSync(resolve(__dirname, "../../../e2e/journeys"));
    assert.deepEqual(
      specs.toSorted(),
      JOURNEY_IDS.map(id => `${id.toLowerCase()}.journey.ts`).toSorted(),
    );
  });
});

describe("shards", () => {
  it("split the cases without losing or repeating one", () => {
    const { cases } = selectEverything(OPTIONS);
    for (const count of [1, 2, 4, 8, 1000]) {
      const shards = partition(cases, { "AUTH-01": 90 }, count);
      assert.equal(shards.length, Math.min(count, cases.length));
      assert.deepEqual(shards.flat().toSorted(), cases.toSorted());
    }
  });

  it("put the longest journeys on different runners", () => {
    const shards = partition(
      ["AUTH-01/chromium", "FOR-01/chromium", "INST-01/chromium"],
      { "AUTH-01": 60, "FOR-01": 50, "INST-01": 10 },
      2,
    );
    assert.deepEqual(shards, [
      ["AUTH-01/chromium"],
      ["FOR-01/chromium", "INST-01/chromium"],
    ]);
  });

  it("stay on one runner for a small selection", () => {
    const plan = select(
      ["apps/web/src/start.ts"],
      {},
      {
        durations: Object.fromEntries(SMOKE.map(id => [id, 15])),
      },
    );
    assert.equal(plan.shards.length, 1);
  });
});

describe("plan", () => {
  it("is refused when it lost a case, repeats one or selects nothing", () => {
    const plan = select(["plugins/blog/src/routes.ts"], {}, { shards: 2 });
    assert.deepEqual(planProblems(plan), []);
    for (const broken of [
      null,
      { ...plan, formatVersion: 2 },
      { ...plan, shards: plan.shards.slice(1) },
      { ...plan, shards: [...plan.shards, plan.shards[0]] },
      { ...plan, cases: [], shards: [] },
      { ...plan, cases: ["NOPE-01/chromium"], shards: [["NOPE-01/chromium"]] },
      { ...plan, candidateSha: "canary" },
    ]) {
      assert.notDeepEqual(planProblems(broken), []);
    }
  });
});

describe("verdict", () => {
  const plan = select(
    ["packages/create-vitnode-app/src/index.ts"],
    {},
    {
      shards: 2,
    },
  );
  const journey = (name: string) => {
    const [id, browser] = name.split("/");

    return {
      areas: [],
      browser,
      durationMs: 1000,
      failure: null,
      id,
      screenshots: [],
      status: "passed" as "failed" | "passed" | "skipped",
      steps: ["a phase"],
    };
  };
  const resultOf = (kind: ResultKind, profile: string) => ({
    candidate: { digest: "d1", sha: SHA, version: "1.0.0", warnings: [] },
    durationMs: 1000,
    failure: null as Failure | null,
    kind,
    outcome: "passed" as "failed" | "passed",
    profile,
    teardown: { failed: [] as string[], status: "passed" as const },
  });
  const passing = () => ({
    candidateDigest: "d1",
    clock: null as Clock | null,
    jobs: {
      install: "success",
      journeys: "success",
      upgrade: "success",
    } as Record<string, string>,
    plan,
    receipts: [
      ...plan.shards.map((cases, index) => ({
        folder: shardFolder(index),
        journeys: {
          discovered: [...cases] as string[],
          errors: [] as string[],
          formatVersion: 1 as const,
          journeys: cases.map(journey),
          runId: "r",
          shard: null,
          status: "passed" as const,
        },
        result: resultOf("journeys", "bun-community"),
      })),
      {
        folder: "install-bun-core",
        journeys: null,
        result: resultOf("install", "bun-core"),
      },
      {
        folder: "upgrade",
        journeys: null,
        result: resultOf("upgrade", "bun-community"),
      },
    ],
  });
  /** The kinds of problem a broken copy of a passing run has. */
  const kindsAfter = (
    change: (run: ReturnType<typeof passing>) => void,
  ): string[] => {
    const run = passing();
    change(run);
    const { outcome, problems } = judge(run);
    assert.equal(outcome, problems.length === 0 ? "passed" : "failed");

    return [...new Set(problems.map(({ kind }) => kind))];
  };
  const shardOf = (run: ReturnType<typeof passing>) => {
    const { journeys } = run.receipts[0];
    assert.ok(journeys);

    return journeys;
  };

  it("passes a run with a receipt for everything", () => {
    assert.deepEqual(
      kindsAfter(() => undefined),
      [],
    );
    const { counts } = judge(passing());
    assert.equal(counts.passed, plan.cases.length);
    assert.equal(counts.missing, 0);
  });

  it("fails without a shard, although every job was green", () => {
    assert.deepEqual(
      kindsAfter(run => {
        run.receipts.shift();
      }),
      ["shard-missing"],
    );
  });

  it("fails a shard that lost, repeated, borrowed or skipped a journey", () => {
    assert.deepEqual(
      kindsAfter(run => {
        shardOf(run).journeys.pop();
      }),
      ["journey-missing"],
    );
    assert.deepEqual(
      kindsAfter(run => {
        shardOf(run).journeys.push(shardOf(run).journeys[0]);
      }),
      ["journey-duplicated"],
    );
    assert.deepEqual(
      kindsAfter(run => {
        shardOf(run).journeys.push(journey("AUTH-03/webkit"));
      }),
      ["journey-unexpected"],
    );
    assert.deepEqual(
      kindsAfter(run => {
        shardOf(run).journeys[0].status = "skipped";
      }),
      ["journey-skipped"],
    );
  });

  it("names a failed journey and how to repeat it", () => {
    const run = passing();
    const [first] = shardOf(run).journeys;
    first.status = "failed";
    const { counts, problems } = judge(run);
    assert.deepEqual(
      problems.map(({ kind }) => kind),
      ["journey-failed"],
    );
    assert.match(
      problems[0].details.join("\n"),
      new RegExp(`--ids ${first.id} --browsers chromium`),
    );
    assert.equal(counts.failed, 1);
  });

  it("fails without an installation or upgrade the plan asked for", () => {
    assert.deepEqual(
      kindsAfter(run => {
        run.receipts.splice(-2);
      }),
      ["install-missing", "upgrade-missing"],
    );
    assert.deepEqual(
      kindsAfter(run => {
        run.jobs.upgrade = "skipped";
      }),
      ["job-failed"],
    );
  });

  it("fails when a job failed, whatever its receipt says", () => {
    for (const result of ["failure", "cancelled"]) {
      assert.deepEqual(
        kindsAfter(run => {
          run.jobs.journeys = result;
        }),
        ["job-failed"],
      );
    }
  });

  it("fails when the jobs tested different packages or left something", () => {
    assert.deepEqual(
      kindsAfter(run => {
        run.candidateDigest = "d2";
      }),
      ["candidate-mixed"],
    );
    assert.deepEqual(
      kindsAfter(run => {
        run.receipts[0].result.candidate.sha = "b".repeat(40);
      }),
      ["candidate-mixed"],
    );
    assert.deepEqual(
      kindsAfter(run => {
        Object.assign(run.receipts[0].result.teardown, {
          failed: ["postgres"],
          status: "failed",
        });
      }),
      ["cleanup-failed"],
    );
  });

  it("fails a late result, and says when the queue was to blame", () => {
    const at = (firstRunnerAt: number, now: number) =>
      kindsAfter(run => {
        run.clock = { budgetMs: 600, createdAt: 0, firstRunnerAt, now };
      });
    assert.deepEqual(at(10, 600), []);
    assert.deepEqual(at(10, 900), ["over-budget"]);
    assert.deepEqual(at(400, 900), ["queued-too-long"]);
  });

  it("keeps a test failure visible in a late run", () => {
    assert.deepEqual(
      kindsAfter(run => {
        shardOf(run).journeys[0].status = "failed";
        run.clock = {
          budgetMs: 600,
          createdAt: 0,
          firstRunnerAt: 0,
          now: 601,
        };
      }),
      ["journey-failed", "over-budget"],
    );
  });

  it("lets a release skip packing only when it brought its packages", () => {
    const run = passing();
    const jobs = { ...run.jobs, pack: "skipped" };
    assert.equal(judge({ ...run, jobs }).outcome, "passed");
    for (const candidateDigest of [null, ""])
      assert.ok(
        judge({ ...run, candidateDigest, jobs }).problems.some(({ message }) =>
          message.startsWith("The pack job was skipped"),
        ),
      );
  });

  it("passes a documentation change whose jobs were all skipped", () => {
    const { outcome } = judge({
      candidateDigest: null,
      clock: null,
      jobs: { install: "skipped", journeys: "skipped", upgrade: "skipped" },
      plan: select(["AGENTS.md"]),
      receipts: [],
    });
    assert.equal(outcome, "passed");
  });
});

describe("diff", () => {
  const roots: string[] = [];
  after(() => {
    roots.forEach(root => {
      rmSync(root, { force: true, recursive: true });
    });
  });

  const repository = () => {
    const root = mkdtempSync(join(tmpdir(), "vitnode-selection-"));
    roots.push(root);
    const git = (...args: string[]) =>
      execFileSync("git", args, {
        cwd: root,
        encoding: "utf8",
        env: {
          GIT_AUTHOR_EMAIL: "a@example.test",
          GIT_AUTHOR_NAME: "a",
          GIT_COMMITTER_EMAIL: "a@example.test",
          GIT_COMMITTER_NAME: "a",
          GIT_CONFIG_GLOBAL: "/dev/null",
          GIT_CONFIG_NOSYSTEM: "1",
          PATH: process.env.PATH,
        },
        stdio: ["ignore", "pipe", "ignore"],
      }).trim();
    const commit = (files: Record<string, string>) => {
      for (const [path, text] of Object.entries(files)) {
        mkdirSync(dirname(join(root, path)), { recursive: true });
        writeFileSync(join(root, path), text);
      }
      git("add", "-A");
      git("commit", "--quiet", "--message", "change");

      return git("rev-parse", "HEAD");
    };
    git("init", "--quiet", "--initial-branch", "main");

    return { commit, git, root };
  };

  it("reads moves, deletions and awkward names from real commits", () => {
    const { commit, git, root } = repository();
    const text = "a line\n".repeat(20);
    const base = commit({
      "keep.ts": "1",
      "old/name.ts": text,
      "gone.ts": "2",
    });
    git("rm", "--quiet", "gone.ts");
    mkdirSync(join(root, "new"));
    git("mv", "old/name.ts", "new/name.ts");
    const head = commit({ 'odd "name"\n$(touch x).ts': "3" });
    assert.deepEqual(readDiff(root, base, head).changes, [
      { path: "gone.ts", status: "D" },
      { from: "old/name.ts", path: "new/name.ts", status: "R" },
      { path: 'odd "name"\n$(touch x).ts', status: "A" },
    ]);
  });

  it("looks only at the child of a stacked pull request", () => {
    const { commit, git, root } = repository();
    commit({ "a.ts": "1" });
    git("checkout", "--quiet", "-b", "parent");
    commit({ "parent.ts": "1" });
    git("checkout", "--quiet", "-b", "child");
    const head = commit({ "child.ts": "1" });
    git("checkout", "--quiet", "parent");
    // The parent moves on; the child has not been rebased yet.
    const base = commit({ "parent.ts": "2" });
    assert.deepEqual(
      readDiff(root, base, head).changes.map(({ path }) => path),
      ["child.ts"],
    );
  });

  it("doubts unrelated histories instead of reporting no change", () => {
    const { commit, git, root } = repository();
    const base = commit({ "a.ts": "1" });
    git("checkout", "--quiet", "--orphan", "other");
    const head = commit({ "b.ts": "1" });
    const diff = readDiff(root, base, head);
    assert.equal(diff.doubts.length, 1);
    assertBroad(selectForChanges(diff, OPTIONS));
  });
});
