# Verification in CI

What runs when, how a change is matched with its checks, and how to repeat any
part on your machine. [README.md](README.md) explains the commands themselves.

| When | Workflow | What runs |
| --- | --- | --- |
| Pull request | `build-lint-test.yml` | Build, Lint and Test as before. Then the smoke journeys, the journeys of the changed areas and, where it matters, a clean install and the short upgrade |
| New base branch | `base-changed.yml` | The same again, as "New base / …" |
| Sunday 04:17 in Warsaw, or by hand | `verify-full.yml` | Every journey in every browser it names, every installation profile, the upgrade with recovery, a dev boot and the negative controls |
| Before npm | `bump_publish.yml` | `verify-full.yml` on the packed release. Only those tarballs can be published |

GitHub may start a scheduled run late or skip it. Start **Full verification** by
hand after a missed Sunday, a large merge or a change to the selector.

## How a change is matched

`verify:plan` reads the diff from the merge base to the head and compares every
path, old and new, with `scripts/verification/selection/ownership.ts`. The
effects of all matching rules add up. The result is `plan.json`: the journeys,
their split over runners, the installs, the upgrade decision and a reason for
everything that was left out.

```bash
bun run verify:plan --base origin/canary --head HEAD --output .verification/plan/plan.json
```

- **A path no rule owns** selects everything a pull request can run. So do a
  missing merge base, an empty or unreadable diff and a change to the checks.
- **An area without a `pr` journey** gets its `full` ones.
- **Only documentation** runs no browser or installation job, and the summary
  says so. MDX is compiled and a package's README is published, so neither
  counts as documentation.
- **A wrong omission** shows up on Sunday at the latest. Add the smallest
  journey that reproduces it to the `pr` tier, or its folder to a rule.

When you add a feature, give its journey an area in `e2e/catalog.ts` and its
folder a rule in `ownership.ts`. `bun run verify:self` checks that every area has
a journey, every journey a spec and every rule a path that exists.

## The ten minutes

The clock starts when GitHub creates the run, so waiting for a runner counts.
Jobs stop at 510 seconds and the **Verification** check fails after 600. A job
that starts late gets less time, never a new budget, and a result that is late
only because of the queue is reported as `queued-too-long` instead of
`over-budget`. Nothing is dropped to be in time.

`timeout-minutes` can't replace this: it starts again in every job.

`e2e/durations.json` holds the seconds each journey takes. They decide on which
runner a journey runs, never whether it does. Update them when the shards drift
apart.

## Make the check required

**Verification** reports on every pull request, and nothing in this repository
requires it yet. Before you add it to the branch rules:

1. Look at the last 20 pull requests that finished: the `verdict-*` artifact of a
   run has its queue time, total time and problems.
2. Fix whatever failed without a defect in the change.
3. Require **Verification** only when none of them took longer than 600 seconds.

## Repeat a result

| You want | Run |
| --- | --- |
| One failed journey | `bun run e2e:selected --ids FOR-01` |
| One shard | Download the `plan` artifact, then `bun run e2e:selected --plan plan.json --shard 2/4` |
| The whole selection | The same without `--shard` |
| One installation | `bun run verify:install --profile bun-core` |
| The upgrade | `bun run verify:upgrade --from <the version in baseline.json>` |
| Everything | `bun run verify:full` |

Add `--candidate <folder>` with the run's `candidate` artifact to test the same
bytes.

## Releases

`bump_publish.yml` has one job per responsibility:

1. **Bump Version** changes and commits the versions, builds and packs. It can
   push, and has no npm token.
2. **Verify** installs, runs and tests the tarballs. It can read this repository
   and nothing else.
3. **Publish to npm** has the token. It compares every tarball with the digest
   from step 1 and publishes those files. It never packs.
4. **Release notes** and the **update manifest** follow once npm has the packages.

After a failed verification the version is bumped and npm is unchanged. Fix the
cause and run the workflow again. For a run that broke off while publishing,
re-run its failed jobs, or start it in `publish` mode: a version npm already has
is skipped when it has the same bytes. Different bytes under the same version stop
the release, because one of the two was never verified.

A green Sunday is no evidence for a release: it tested another commit.

## What a report may contain

Jobs upload named files only: `result.json`, `summary.md`, `journeys.json`,
`baseline.json`, screenshots of synthetic accounts, the plan and the verdict. Logs, databases,
traces and Playwright's own reports hold cookies and sign-in links, so they stay
on the runner.
