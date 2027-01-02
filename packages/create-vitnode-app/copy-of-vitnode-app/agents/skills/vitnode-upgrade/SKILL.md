---
name: vitnode-upgrade
description: Upgrade VitNode and its official plugins in this project on a working branch. Use when asked to update, upgrade or bump @vitnode packages, to check which VitNode version is installed, or to install a VitNode security fix.
---

# Upgrade VitNode

Prepare a reviewable upgrade on a branch. Never deploy it, and never apply a migration to a shared or production database as part of this task.

## Read first

1. In {{APP}}, run `{{VITNODE}} context --json`. Exit code `0` means `data` is complete. Note `data.packages` (what each `package.json` declares and has installed), `data.plugins`, `data.lockfiles` and every warning.
2. If the CLI has no `context` command, the project is older than these skills. Follow [older projects](references/older-projects.md).
3. Run `git status`. Continue only on a clean branch made for the upgrade.

Official plugins registered here: {{PLUGINS}}.

## Choose the version

- All `@vitnode/*` packages are released together. Give every one of them the same version, in every `package.json` that names it.
- Stay on the installed release channel. A version such as `2.1.0-canary.4` is on canary. Change the channel only when asked.
- Find published versions with `npm view @vitnode/api versions` and `npm view @vitnode/api dist-tags`.
{{#if web}}
- **AdminCP > Core > System > Plugins** shows the last update check, including security warnings.
{{/if}}
- Read the release notes of every version between the installed one and the target at https://github.com/aXenDeveloper/vitnode/releases. List each breaking change, new requirement and migration.
- A plugin from another publisher needs its own check: read its `peerDependencies` and its release notes. If you can't tell whether it supports the target, say so. Unknown is not compatible.

## Apply it

These steps write files. None of them touches a database.

1. Edit the version ranges in the `package.json` files. Keep the range style, such as `^`, and leave every other dependency alone.
2. Run `{{INSTALL}}` in the project root. Use only this package manager, and never create a second lockfile.
3. Run `{{VITNODE}} context --json` again in {{APP}}. Every package must show the target version once. A `project.versions_differ` warning means one `package.json` was missed.
4. Run `{{VITNODE}} skills update --dry-run`, read the preview, then run it with `--yes`. If it reports a conflict, merge that file by hand.
{{#if script:build:plugins}}
5. Run `{{RUN}} build:plugins`. Everything after this step reads the plugins' build output.
{{/if}}

{{#if database}}
## Prepare the migration

In {{DATABASE}}, run `{{VITNODE}} db generate --name vitnode-upgrade`. It writes a migration file only when the schema changed. Read its SQL, and stop when drizzle-kit asks whether something was renamed: a wrong answer deletes data. Follow the `vitnode-database` skill for the review. Commit the file, and don't apply it.

{{/if}}
## Check the result

1. `{{VITNODE}} doctor --strict` in {{APP}}.
{{#if workspace}}
2. `{{VITNODE}} plugin validate` in {{APP}}.
{{/if}}
3. The type checker, the tests and the build this project has. The `vitnode-testing` skill lists them.

## Stop and ask

- The working tree has changes you didn't make.
- The target needs a newer runtime, a different channel or a downgrade.
- A plugin doesn't support the target, or you can't tell.
- A release note describes a manual step or data loss.
- The security warning has no fixed version yet.

To go back, restore the changed `package.json` files, the lockfile and the new migration with Git, then run `{{INSTALL}}`.

## Report

The versions before and after, the files you changed, the breaking changes that apply here, the migration and its data impact, each check with its result, each check you couldn't run, and what a person still has to decide.
