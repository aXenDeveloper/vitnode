---
name: vitnode-debug
description: Find out why something in this VitNode project fails. Use for a plugin that doesn't load, a missing route or page, a 403 or 404 from the API, an AdminCP entry that doesn't show, a failing build or a database error.
---

# Debug a VitNode project

Find the cause with read-only commands before you change anything.

## Inspect

Run these in {{APP}}. All of them only read:

1. `{{VITNODE}} context --json`: versions, layout and registrations. Look for `notRegistered` plugins and for warnings such as `project.versions_differ`.
{{#if script:build:plugins}}
2. `{{RUN}} build:plugins` in the project root when a plugin's source changed. It writes `dist/`, which every check below reads.
{{/if}}
3. `{{VITNODE}} doctor --json`: registration, permission, route and translation problems. Each error has a `code`, a `path` and a next step.
4. `{{VITNODE}} inspect routes`, `inspect jobs` or `inspect events`: what each plugin really registers.

{{#if database}}
Run `{{VITNODE}} db status --json` only when the problem is about data or migrations, or when you're asked to. It connects to the database in `.env`. Find out which database that is first.

{{/if}}
## Match the symptom

| Symptom | Look at |
| --- | --- |
| The API answers 404 | `inspect routes`. A module missing there isn't in its parent's `modules` or in `src/config.api.ts` |
| The API answers 403 | The route's staff permission in `inspect routes`, then whether the signed-in account has it. An admin route also needs an AdminCP session |
{{#if web}}
| A page is missing | The plugin's `src/routes.ts`, and the plugin in `vitnode.config.ts` in {{WEB}} |
| An AdminCP entry is missing | `src/admin/nav.tsx`, and the permission the entry requires |
| Raw keys instead of text | `{{VITNODE}} i18n check` |
{{/if}}
| A job or event listener never runs | `doctor`: background work on a nested module is ignored |
| Old behavior after an edit | The plugin's `dist/`. Build it again |

The server log, and **Debug Panel > Log explorer** in the AdminCP, show the error behind a `500`.

## Fix it

Change the source, never a `*.gen.ts` file. Make the smallest fix, then run the check that failed again. Add a test when the cause can come back.

## Keep secrets out

Never print `.env`, a connection string, a cookie, a token or a user's record. `--json` output leaves connection details out. Other logs may not, so read them before you quote them.

## Stop and ask

- The next step would change data, apply a migration or restart a server people use.
- The cause is in an `@vitnode/*` package. Report it instead of editing `node_modules`.

## Report

The symptom, the cause with the file and line, the fix, the check that failed before and passes now, and anything you suspect but didn't confirm.
