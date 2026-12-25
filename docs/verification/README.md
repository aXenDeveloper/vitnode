# Verifying a release

`bun run test` checks the code in this repository. `bun run verify:install` checks what a customer gets: it packs the release, installs it in a new project outside the repository and starts it on an empty database.

It needs real services, so it is separate from Vitest and Turborepo's cache, and `bun run test` still passes with nothing running.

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

## What a pass proves

| Stage | Evidence |
| --- | --- |
| Pack | The release workflow's packages and order, through the same checks as `release:publish`. `candidate.json` has the commit and each tarball's size and integrity |
| Scaffold | The packed `create-vitnode-app` runs with stdin closed. The project has the profile's shape, and every VitNode range accepts the candidate |
| Install | Dependencies come from a registry on `127.0.0.1` that serves VitNode packages only from the candidate. Everything else is passed on to npm |
| Installed packages | Every file of every installed VitNode package equals the tarball's, `bun.lock` has the tarball's integrity, nothing links into the checkout, and no other VitNode package is there |
| First boot | `.env` is made from the project's `.env.example`, then `bun run dev`. Both health probes answer `ok`, `/register` has a registration form, no unrequested plugin is imported, and the schema is new with no members |
| Restart | The migrations, journal, columns and roles are the same |
| Outage | Readiness answers `503` without the database and recovers. Starting without a database fails and names the connection |

The version alone proves nothing: right after a release, npm has other bytes under the same version as the checkout. That is why the check compares files.

It does **not** cover:

- a browser, the first administrator or a production build
- an upgrade
- other package managers, runtimes and plugins
- answering the generator's questions, or letting it install the dependencies
- Redis

Nothing stops the started app from making outbound requests.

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
| `prompt-unanswered` | The generator has a new question. Answer it in `scaffoldArgs` in `scripts/verification/profiles.ts` |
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

**Verify clean install** (`.github/workflows/verify-install.yml`) runs both commands by hand from the Actions tab. It has read-only permissions and no npm token. It is not a required check while its run time and reliability are measured.

## Code

| Path in `scripts/verification/` | Responsibility |
| --- | --- |
| `cli.ts`, `profiles.ts` | Commands, options, exit status, and what each profile generates |
| `install.ts`, `project.ts` | The stages of a run, and checks on the generated project |
| `packages/` | Packing, the local registry, comparing installed files |
| `runtime/` | Environment, processes, PostgreSQL, health probes, redaction, cleanup |
| `report.ts`, `errors.ts` | `result.json`, `summary.md` and the reason codes |

Packing itself is in `scripts/publish/pack.ts`, which `release:publish` uses too. Only `publish-packages.ts` can publish.

Type-check the folder with `bunx tsc -p scripts/verification`.
