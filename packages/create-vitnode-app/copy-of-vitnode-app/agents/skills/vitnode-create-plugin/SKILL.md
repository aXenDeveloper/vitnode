---
name: vitnode-create-plugin
description: Create a VitNode plugin in this workspace or add API modules, routes and services to one. Use when a feature needs its own pages, API endpoints, tables or AdminCP screens.
---

# Create a plugin

A product feature lives in a plugin under `plugins/<name>`, not in the app. Check `{{VITNODE}} plugin list` in {{APP}} first: the feature may exist already.

## Create it

Run this in the project root, not in an app:

```bash
{{CREATE_PLUGIN}}
```

It creates `plugins/<name>`, registers it, installs dependencies and builds it. Use a short name without a scope. Names such as `admin`, `api` and `users` are reserved.

Check both registrations:

{{#if web}}
- `vitnode.config.ts` in {{WEB}} calls `<name>Plugin()`.
{{/if}}
- `vitnode.api.config.ts` in {{API}} calls `<name>ApiPlugin()`.

## Add API code

In `plugins/<name>`, preview every generator before you run it:

```bash
{{VITNODE}} g module notes --dry-run
{{VITNODE}} g route notes/list --dry-run
{{VITNODE}} g route notes/create --admin --permission notes.can_create --declare-permission --parents --dry-run
{{VITNODE}} g resource notes --kind api --fields title:string,pinned?:boolean --dry-run
```

`--dry-run` prints the diff and writes nothing. The generators register what they create and never write a migration.

- Validate input with the route's `zod` schemas. Answer with the declared schema, so extra columns never leave the server.
- Every route under `admin/` needs a staff permission. The permission says who may call the route. Whether they may touch this record is your handler's check.
{{#if web}}
- Pages are declared in `src/routes.ts`. Read data with `fetcher` from `@vitnode/core/tanstack/fetcher`.
{{/if}}
- Put every visible string in `src/locales/en.json`.
- Never edit a `*.gen.ts` file.

{{#if database}}
After a schema change, follow the `vitnode-database` skill.

{{/if}}
## Check the result

1. `{{VITNODE}} build` in the plugin's folder.
2. `{{VITNODE}} plugin validate` and `{{VITNODE}} doctor --strict` there.
3. `{{VITNODE}} inspect routes` lists your routes with the permissions you expect.
4. The plugin's tests, and the page or endpoint in a running app.

## Stop and ask

- The feature would copy accounts, roles or sessions. Reuse the built-in ones.
- A generator stops because it can't edit a file. Show its message instead of forcing the change.

## Report

The plugin, its routes and pages with who may use each, new tables, and the result of each check.
