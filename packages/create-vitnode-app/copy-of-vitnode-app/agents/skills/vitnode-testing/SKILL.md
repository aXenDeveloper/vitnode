---
name: vitnode-testing
description: Choose and run the checks for a change in this VitNode project and report them honestly. Use before calling a task done, when adding tests, or when asked whether the project still works.
---

# Test a change

## Find the checks

Run `{{VITNODE}} context --json` in {{APP}}. `data.rootScripts` and `data.apps[].scripts` list the scripts that exist. Don't invent one: a missing script is something to report.

## Run them in this order

Stop at the first failure and fix it before you go on.

{{#if script:lint}}
1. `{{RUN}} lint` in the project root.
{{/if}}
{{#if script:build:plugins}}
2. `{{RUN}} build:plugins` in the project root. The later steps read `dist/`.
{{/if}}
{{#if workspace}}
3. `{{VITNODE}} plugin validate` and `{{VITNODE}} doctor --strict` in {{APP}}.
{{/if}}
{{#if !workspace}}
3. `{{VITNODE}} doctor --strict` in {{APP}}.
{{/if}}
4. The type checker, in each app and plugin you changed: `{{EXEC}} tsc --noEmit`.
5. The tests closest to the change first, then the rest: `{{RUN}} test` in every package that has a `test` script.
{{#if script:build}}
6. `{{RUN}} build` in the project root.
{{/if}}
{{#if !script:build}}
6. There is no build here: Bun runs the API's sources. The type checker matters more for it.
{{/if}}

None of these needs a database. `dev` does, and it generates and applies migrations before it starts, so don't use it as a check.

## Write a test

- Test the rule, close to the code that owns it: the validation, the permission, the calculation.
- For an API route, test one allowed request, one that's refused, and one with bad input.
- Don't test what TypeScript or VitNode already guarantees.
- A test that fails is a finding. Never skip, weaken or delete it to get a green run.

{{#if web}}
For a visible change, open the page in a running app too, at desktop and phone width.

{{/if}}
## Stop and ask

- A check needs credentials, a paid service or a shared database.
- It failed before your change as well. Show that, and don't fix unrelated code without asking.

## Report

One line per check: passed, failed, or skipped with the reason. Include the command. Say what nobody has checked yet. Never report a check you didn't run.
