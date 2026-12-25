---
name: vitnode-upgrade
description: Upgrade VitNode and its official plugins in this project on a working branch. Use when asked to update, upgrade or bump @vitnode packages, to check which VitNode version is installed, to look for updates, or to install a VitNode security fix.
---

# Upgrade VitNode

Prepare a reviewable upgrade on a branch: check, plan, preview, apply, verify. Never deploy it, and never apply a migration to a shared or production database as part of this task.

Run every command in {{APP}}. Add `--json` when you read the result: exit code `0` and `ok: true` mean the command did what you asked. Official plugins registered here: {{PLUGINS}}.

If `{{VITNODE}} upgrade check` is an unknown command, the installed VitNode is older than it. Follow [older projects](references/older-projects.md).

## Check

```bash
{{VITNODE}} upgrade check --json
```

It reads `package.json` files, the lockfile and `node_modules`, the update feeds and the npm registry. It changes nothing. `data.status` is one of:

- `available`: go on.
- `upToDate`: every package was checked and is current. Stop here and say so.
- `unknown`: at least one package couldn't be checked. Report which one and why. Never call this up to date.
- `blocked`: fix what `errors` names first, or ask.

## Plan

Make a branch for the upgrade and commit or set aside other work first. Then save a plan:

```bash
{{VITNODE}} upgrade plan --out upgrade-plan.json
```

- `--security-only` picks the smallest update that fixes the known security issues.
- `--target <version>` picks one exact version.
- `--channel <channel>` changes the release channel. Use it only when you were asked to.

Read the whole plan: `packages` with a reason for every version, `guides`, `operations`, `reviews`, `warnings` and `steps`. A warning such as `upgrade.constrained` means a plugin holds VitNode back.

`guides.changes` lists what the releases in between ask for, in order. `work: "codemod"` is done by `apply`, and `guides.edits` has the diff: read it like any code change. `work: "person"` is yours: do the steps marked `before` now, and the ones marked `after` once the plan is applied.

Then do what `reviews` says. `guides.gaps` names releases nobody reviewed: read their notes at https://github.com/aXenDeveloper/vitnode/releases, and list each breaking change, new requirement and manual step. For a plugin whose compatibility is unknown, read its release notes. If you still can't tell, ask. Unknown is not compatible.

## Preview and apply

```bash
{{VITNODE}} upgrade apply --plan upgrade-plan.json --dry-run
{{VITNODE}} upgrade apply --plan upgrade-plan.json --reviewed <plan-id> --yes
```

The first command writes nothing. In the second, `--reviewed` says that somebody did the review of exactly this plan. Leave it out when `reviews` is empty. Never pass it to get past the message: `--yes` doesn't replace it, and no option skips a blocker.

`apply` makes the code changes from the guides, edits the version ranges, installs with this project's package manager, checks the installed versions, updates the VitNode skills nobody edited and builds the project's own plugins. It touches no database, no branch and no deployment.

- `upgrade.plan_stale`: something changed since the plan. Make a new one and review that.
- `upgrade.codemod_unknown` or `upgrade.guides_unsupported`: this CLI is too old for the target. Make the plan with the target's CLI, as in [older projects](references/older-projects.md). Don't make the missing change up.
- `upgrade.install_failed`, `upgrade.versions_differ` or `upgrade.codemod_unconfirmed`: every changed file and the lockfile are back as before. Run the install command it prints, then fix the cause.
- A later failure leaves the new versions installed. Fix the cause, then go on with the next step.

Finish what it lists under **Next**.

{{#if database}}
## Prepare the migration

In {{DATABASE}}, run `{{VITNODE}} db generate --name vitnode-upgrade`. It writes a migration file only when the schema changed. Read its SQL, and stop when drizzle-kit asks whether something was renamed: a wrong answer deletes data. Follow the `vitnode-database` skill for the review. Commit the file, and don't apply it.

{{/if}}
## Verify

```bash
{{VITNODE}} upgrade verify --plan upgrade-plan.json --json
```

It uses the new CLI to compare versions and registrations, build and validate plugins, and run the doctor, builds, type checks and tests. Only `data.verified: true` means verified. A check that is `blocked` didn't run, and one that is `skipped` had nothing to do: report both. `data.migrations` and `data.manualSteps` are separate answers, because no check can judge them.

## Report

Write the pull request for a reviewer: the plan id, old and new version of every package, the guides on the way and what you read in the release notes, code changes, manual steps done and still open, new migrations and what they change, the result of every check, and what is still open. Don't commit `upgrade-plan.json` unless the project keeps such files.

## Without the upgrade command

Use this only when `plan` can't handle the project, such as with Yarn, and say that you did.

1. Give every `@vitnode/*` package the same version in every `package.json` that names it. Keep the range style and leave other dependencies alone.
2. Run `{{INSTALL}}` in the project root. Never create a second lockfile.
3. Run `{{VITNODE}} context --json`. A `project.versions_differ` warning means one `package.json` was missed.
4. Run `{{VITNODE}} skills update --dry-run`, read the preview, then run it with `--yes`.
{{#if script:build:plugins}}
5. Run `{{RUN}} build:plugins`.
{{/if}}

Then run `{{VITNODE}} plugin validate`, `{{VITNODE}} doctor --strict` and this project's builds, type checks and tests.

## Stop and ask

- The working tree has changes you didn't make.
- The target needs a newer runtime, a different channel or a downgrade.
- A plugin doesn't support the target, or you can't tell.
- A guide or release note describes data loss, or a manual step you can't check.
