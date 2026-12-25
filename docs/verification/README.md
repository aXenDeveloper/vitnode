# Verifying a release

`bun run test` checks the code in this repository. `bun run verify:install` checks what a customer gets: it packs the release, installs it in a new project outside the repository and starts it on an empty database.

The other commands start from the same packed release: `e2e:*` uses it in a browser, `verify:upgrade` updates an older project to it, and `verify:matrix` installs it in every supported way.

All of them need real services, so they are separate from Vitest and Turborepo's cache, and `bun run test` still passes with nothing running. [ci.md](ci.md) says what runs on a pull request, every week and before a release. [coverage.md](coverage.md) says which feature is checked where, and what is not.

## Run it

You need the tools from the [contributor guide](https://vitnode.com/docs/dev/contribution), network access to npm, and one of:

- Docker. The run starts `postgres:17.12-alpine`, the image the generated `docker-compose.yml` uses.
- PostgreSQL's server programs (`initdb`, `pg_ctl`). The run creates its own cluster and does not touch yours. As root, it needs a `postgres` system user.

```bash
bun run verify:install --profile bun-core
```

| Command | What it does |
| --- | --- |
| `bun run verify:install` | One clean installation, from packing to cleanup |
| `bun run verify:controls` | Withholds one package and swaps another, and passes only if both are caught before the app starts |
| `bun run e2e:smoke` | The smoke journeys on a production build, then on a clean `dev` boot |
| `bun run e2e:selected` | The journeys of `--ids`, `--tier` or a `--plan` |
| `bun run e2e:full` | Every journey, in every browser it names |
| `bun run e2e:serve` | Keeps a prepared app, to run one journey again while you write it |
| `bun run verify:upgrade` | Fills a project of an earlier release with data, updates it in place and compares. `--recovery` also rehearses failed migrations and restores |
| `bun run verify:matrix` | Every supported way to install. `--profile` runs one |
| `bun run verify:full` | Everything above on one candidate |
| `bun run verify:plan`, `bun run verify:verdict` | What a change has to pass, and whether the results show it did |
| `bun run verify:self` | Checks the selection, the verdict and the rules of publishing |
| `bun run verify:pack` | Only builds and packs |
| `bun run verify:cleanup` | Removes what a killed run left behind |

`bun run verify:install --help` lists the options. The useful ones:

| Option | Use it to |
| --- | --- |
| `--candidate .verification/<run>/candidate` | Test tarballs that are already packed |
| `--fault withhold:@vitnode/api` | See how one missing package fails (`substitute:` swaps its contents) |
| `--database native` | Skip Docker |
| `--cold` | Ignore the shared download cache |
| `--keep` | Keep the generated project. `bun run verify:cleanup` removes it |

Exit status: `0` passed, `1` failed, `2` wrong options, `130` interrupted.

## Write a journey

1. Keep an app running with `bun run e2e:serve`. It installs and builds once, and gives every journey its own server and database.
2. Add the journey to `e2e/catalog.ts` and write `e2e/journeys/<id>.journey.ts`. Its step titles are the evidence in the report, so name what was checked.
3. Run it as often as you like with `bunx playwright test -c e2e --grep <ID>`.

Use the fixtures: `site` for the server, its mailbox and scheduler, and one visitor per role, each with its own browser session. Find controls by role and label. Arrange unrelated data through the API, and use the interface for what the journey is about.

A public page may answer once with the previous copy after an edit, so wait for such a change with `openUntilVisible`. Never use it for something that was hidden or deleted: that has to be gone at once.

## What a pass proves

This is `verify:install`:

| Stage | Evidence |
| --- | --- |
| Pack | The release workflow's packages and order, through the checks a release has to pass. `candidate.json` has the commit and each tarball's size and integrity |
| Scaffold | The packed `create-vitnode-app` runs with stdin closed. The project has the profile's shape, and every VitNode range accepts the candidate |
| Install | Dependencies come from a registry on `127.0.0.1` that serves VitNode packages only from the candidate. Everything else is passed on to npm |
| Installed packages | Every file of every installed VitNode package equals the tarball's, `bun.lock` has the tarball's integrity, nothing links into the checkout, and no other VitNode package is there |
| First boot | `.env` is made from the project's `.env.example`, then `bun run dev`. Both health probes answer `ok`, `/register` has a registration form, no unrequested plugin is imported, and the schema is new with no members |
| Restart | The migrations, journal, columns and roles are the same |
| Outage | Readiness answers `503` without the database and recovers. Starting without a database fails and names the connection |

The version alone proves nothing: right after a release, npm has other bytes under the same version as the checkout. That is why the check compares files.

It does **not** cover:

- a browser, the first administrator or a production build: `e2e:*`
- an upgrade: `verify:upgrade`
- other package managers, runtimes and plugins, Redis, or answering the generator's questions: `verify:matrix`

The journeys and the upgrade send the app's outbound requests to a proxy that refuses and reports them. In the other commands nothing stops the app from making some.

## Reports

Each run writes to `.verification/<run-id>/`, which Git ignores:

| Path | Contents |
| --- | --- |
| `result.json` | Outcome, reason code, stage times, checks, cleanup result |
| `summary.md` | The same, to read or paste into a pull request |
| `candidate/` | The tarballs and `candidate.json` |
| `logs/` | Output of each step, with credentials removed. CI does not upload it |

`verify:controls` also writes its verdict to `.verification/<run-id>-controls.json` and `.md`. The installs it broke on purpose report `failed`.

## When it fails

| Reason | Look at |
| --- | --- |
| `candidate-invalid` | The packing problems it lists. Usually a missing build, or `files` in a `package.json` |
| `prompt-unanswered` | The generator has a new question. Answer it in `scaffoldArgs` or `answers` in `scripts/verification/profiles.ts` |
| `scaffold-mismatch` | The generated files it lists, against the profile |
| `package-missing` | A dependency on a VitNode package the release does not publish. Compare `PUBLISHED_PACKAGES` in `.github/workflows/bump_publish.yml` |
| `package-substituted`, `package-in-checkout` | Where the package came from: `logs/install.log` |
| `app-exited`, `app-not-ready` | `logs/boot-1.log` |
| `control-not-detected` | `--fault` broke a package this profile does not install, or a check is missing |
| `cleanup-failed` | What it could not remove. Then run `bun run verify:cleanup` |

- A run owns its project, home folder, package cache, database, ports and credentials. It gets no variables from your shell except `PATH` and the locale. Several runs can work at once, but let only one of them pack; give the others `--candidate`.
- Third-party tarballs are cached in `~/.cache/vitnode-verify/tarballs` by their integrity and checked again when read. Delete the folder at any time.
- Behind an HTTPS proxy, set `NODE_USE_ENV_PROXY=1`.

## CI

See [ci.md](ci.md). No verification job has an npm token or can write to the repository.

## Code

| Path in `scripts/verification/` | Responsibility |
| --- | --- |
| `cli.ts`, `profiles.ts` | Commands, options, exit status, and what each profile generates |
| `session.ts`, `install.ts`, `project.ts`, `production.ts`, `checks.ts` | The stages of a run, and checks on the generated project |
| `journeys.ts`, `sites/` | Builds the app once and gives every journey its own server, database, mailbox and blocked network |
| `matrix/`, `upgrade/` | The rows of `verify:matrix`, and the upgrade with its recovery drills |
| `selection/` | Ownership rules, plans, shards and the verdict |
| `packages/` | Packing, the local registry, comparing installed files |
| `runtime/` | Environment, processes, PostgreSQL, health probes, redaction, cleanup |
| `report.ts`, `errors.ts` | `result.json`, `summary.md` and the reason codes |

The browser journeys and their fixtures are in `e2e/`. Packing itself is in `scripts/publish/pack.ts`. Only `publish-packages.ts` can publish, and only a candidate whose digest it was given.

Type-check both folders with `bunx tsc -p scripts/verification`.
