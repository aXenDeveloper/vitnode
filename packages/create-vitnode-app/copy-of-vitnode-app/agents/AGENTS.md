# AGENTS.md

Guidance for AI coding agents (Claude Code, Cursor, Codex and others) working in this VitNode app.

VitNode is a plugin-first app framework for AI coding agents. It is open source and uses TanStack Start, Hono.js and PostgreSQL through Drizzle. Check installed plugins before building a feature. Reuse the built-in accounts, permissions and admin panel (AdminCP) at `/admin`. The first account that registers becomes the administrator.

## Docs

Read the docs before guessing an API. They are published as plain text for agents:

- `https://vitnode.com/llms.txt`: an index of every docs page.
- `https://vitnode.com/llms-full.txt`: all the docs in one file (large).
- `https://vitnode.com/docs/<path>.md`: one page as Markdown, for example `https://vitnode.com/docs/dev/cli/database.md`.

{{SKILLS}}

## Project layout

{{LAYOUT}}

## Commands

{{SCRIPTS}}

The `vitnode` CLI ships in `@vitnode/api`, so run it inside an app or plugin folder (the workspace root of a monorepo does not have it). `{{VITNODE}} --help` lists every command, `{{VITNODE}} <command> --help` its options.

## Before implementing a plugin feature

1. Check the installed CLI and registered plugins first. Run `{{VITNODE}} context --feature "classified ads" --compact --json` with a short English description of the requested feature. On older versions check `{{VITNODE}} --help` and `{{VITNODE}} plugin list`. Verify candidates in the app config. A name match alone is insufficient.
2. Check `{{VITNODE}} g resource --help` and `{{VITNODE}} generate --help`. For records with staff forms, try `--kind content` first. Use the installed generator's ownership, approval, search, comments, pages and tests options when they match the requested visibility. For multiple resources, check for `generate --from app.yaml`.
3. Preview in the target plugin with `--summary` if supported, otherwise `--dry-run`. Review the diff before applying. Keep the model context small by reading only relevant files and errors. Keep private records behind authenticated routes. Never enable public access just to fit a template.
4. Generate the parts that fit, then implement the missing behavior. If no generator fits, state the gap briefly and continue with a typed module. Test visibility as the owner, another member and authorized staff. Check state transitions and denial cases on the server.
5. For a full member resource use `--pages crud`. For threaded discussions and reactions use `--pages feed`. For appointments, courses or tickets check the `workflows` section of the app spec before implementing custom handlers. For short failure reports use `{{VITNODE}} diagnostics <report>` on a saved TypeScript log or Vitest JSON file. Keep the original exit status.

## Database and migrations

Run these in the app that owns the database (the one with `drizzle.config.ts`). Migrations are written to `migrations/`.

- After changing a table, build the plugin that owns it (`dev` rebuilds plugins), then run `{{VITNODE}} db generate --name <name>`, review the migration and commit it.
- `{{VITNODE}} db migrate` applies pending migrations and seeds initial data. It asks first; pass `--yes` in CI and production.
- `{{VITNODE}} db status` shows the connection and pending migrations. `{{VITNODE}} db push` syncs the schema without a migration, for quick experiments in development only.
- `{{RUN}} db:migrate` generates and applies in one step without asking, so it skips the review. `dev` runs the same bootstrap before it starts.
- Never edit a migration that has been applied. Generate a new one.

## Plugins

Your own features (API routes, tables, pages, AdminCP screens) live in plugins under `plugins/<name>`, with the same shape as the official `@vitnode/blog` and `@vitnode/forum`.

- Create one from the workspace root: `{{CREATE_PLUGIN}}`. It creates `plugins/<name>`, registers it in `vitnode.config.ts` and `vitnode.api.config.ts`, installs its dependencies and builds it.
- A plugin has two halves that read the same generated `src/manifest.gen.ts`: `src/config.tsx` (front end, `buildPlugin`) and `src/config.api.ts` (API, `buildApiPlugin`). Its pages are declared in `src/routes.ts`, its API modules live in `src/api/modules/<module>/` with one file per route in `routes/`, and its strings in `src/locales/en.json`.
- Add an official plugin with `{{ADD}} @vitnode/forum{{TAG}}` in each app that has one of the two configs, then register `forumPlugin()` from `@vitnode/forum/config` in `vitnode.config.ts`, `forumApiPlugin()` from `@vitnode/forum/config.api` in `vitnode.api.config.ts`, and run the migrations. `@vitnode/blog` works the same way (`blogPlugin`, `blogApiPlugin`).

Generators write plugin code and register it. Run them inside the plugin folder (or pass `--project <name>`), and add `--dry-run` to preview the diff:

```bash
{{VITNODE}} g module notes                      # API module, registered in src/config.api.ts
{{VITNODE}} g route notes/show --path '/{id}'   # typed route; list/show/create/update/delete imply the method, otherwise pass --method
{{VITNODE}} g route admin/notes/create --permission notes.can_create --declare-permission
{{VITNODE}} g service notes                     # service factory in a module
{{VITNODE}} g resource notes --kind api --fields title:string,pinned?:boolean
{{VITNODE}} g resource articles --kind content --fields "title:text,body:richText"
```

`--kind api` writes a module, schemas, a service and CRUD routes (field types `string`, `int`, `number`, `boolean`). `--kind content` writes a Content Engine content type with its table and AdminCP screens (field types `text`, `richText`, `int`, `number`, `boolean`; the first required `text` field is the title). Neither writes a migration: build the plugin, then run `db generate` and `db migrate`.

Check your work with:

- `{{VITNODE}} plugin validate`: loads each plugin the way the app will.
- `{{VITNODE}} doctor`: finds registration, permission and route mistakes that compile but break at runtime (`--strict` in CI).
- `{{VITNODE}} inspect routes` (or `jobs`, `events`): what each plugin registers.

## Front end

- Routes are TanStack Router file routes in `src/routes/`: `_main/` for the public site, `_admin/` for the AdminCP. Plugin pages come from the plugin's `src/routes.ts`.
- The public site's layout is yours: `src/routes/_main.tsx` sets the frame (header, breadcrumb, optional `sidebar`, page, footer) inside `MainShell`, and `src/components/site-header.tsx` arranges the parts `SiteLogo`, `SiteNav`, `SiteSearch`, `SiteActions` and `SiteUserBar` from `@vitnode/core/tanstack/layout`. Move, restyle or drop parts to change how the site looks; keep them inside `MainShell`. Recipes: `https://vitnode.com/docs/ui/site/layout.md`.
- Call the API with `fetcher` from `@vitnode/core/tanstack/fetcher`. It runs during SSR and in the browser, and TypeScript checks the plugin, module, path, method and `args` against the API registry: `fetcher({ plugin: "<plugin id>", method: "get", module: "notes", path: "/" })`. Check `response.ok` before reading the body. Core's own routes use `plugin: "@vitnode/core"`.
- Cache with TanStack Query and refresh with `queryClient.invalidateQueries`.
- APIs return translation keys, never translated text. The app's own strings are in `src/locales/app/en.json`; `{{VITNODE}} i18n check` finds missing keys and `{{VITNODE}} i18n create <code> <name>` adds a language.

## Rules

- Never edit a `*.gen.ts` file. `vitnode dev` and `vitnode build` regenerate them from your configs and plugins; change the source instead.
- Register plugins only in `vitnode.config.ts` and `vitnode.api.config.ts`. `vitnode.config.ts` is read by the browser too, so secrets and server-only code go in `vitnode.api.config.ts` or `vitnode.server.config.ts`.
- Run the migrations after every schema change, and commit the migration files.
- Run `{{VITNODE}} doctor` and the type checker before you call a change done.
