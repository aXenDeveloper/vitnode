---
name: vitnode-deploy
description: Prepare or carry out a deployment of this VitNode project and check that it works. Use for production builds, environment variables, migrations during a release, health checks and rollback plans.
---

# Deploy VitNode

Preparing a deployment is always fine. Changing a live site needs an explicit request that names the site. "Get it ready to ship" isn't one.

{{#if deploy:cloudflare}}
This project deploys to Cloudflare Workers.
{{/if}}
{{#if deploy:bun}}
This project runs on Bun in production.
{{/if}}
{{#if deploy:node}}
This project runs on Node.js in production.
{{/if}}
{{#if !deploy:cloudflare}}
{{#if !deploy:bun}}
{{#if !deploy:node}}
The project's files don't say where it runs. Ask before you change any deployment file.
{{/if}}
{{/if}}
{{/if}}

## Read first

- The deployment that exists: CI workflows, `Dockerfile`, `docker-compose.prod.yml`, `wrangler.jsonc`. Use it instead of adding another one.
- The names of the required variables in `.env.example`. Never print their values.

## Build and check

1. `{{FROZEN_INSTALL}}` in the project root.
{{#if script:build:plugins}}
2. `{{RUN}} build:plugins`, then `{{VITNODE}} doctor --strict` in {{APP}}.
{{/if}}
{{#if split}}
3. Set `VITNODE_API_URL` for the web app. The build compiles it into the browser code.
{{/if}}
{{#if script:build}}
3. `{{RUN}} build`.
{{/if}}
{{#if !script:build}}
3. There is no build step: Bun runs the sources. Run the type checker instead.
{{/if}}
{{#if script:check:cloudflare}}
5. `{{RUN}} check:cloudflare`, a dry run that uploads nothing.
{{/if}}

{{#if database}}
## Migrations

Only migrations that are committed reach production. Never generate one there.

1. Confirm that the SQL was reviewed and that the migration ran on a copy of the database. The `vitnode-database` skill has the steps.
2. Confirm that a backup exists and that someone has restored from one.
3. Apply once per release, before the new version starts, from one runner: `{{VITNODE}} db migrate --yes` in {{DATABASE}}, with the production `POSTGRES_URL`.
4. Don't use the `db:migrate` script for this. It also generates a migration from the current schema.

{{#if deploy:cloudflare}}
A Worker can't run migrations. Run them from CI or another trusted machine that reaches the database.

{{/if}}
{{/if}}
## Release

{{#if deploy:cloudflare}}
`{{RUN}} deploy:cloudflare` changes the live site. Secrets are set once with `wrangler secret put <NAME>`, never in `wrangler.jsonc`.
{{/if}}
{{#if !deploy:cloudflare}}
Use the project's own pipeline. `{{VITNODE}} start` starts the production server of an app. Keep the previous build, so you can start it again.
{{/if}}

## Check the result

1. `GET /api/health` on the API answers `200`: the process runs.
2. `GET /api/health/ready`: read the body, not only the status. `ok` is good. `degraded` also answers `200`, but Redis doesn't respond. `503` means the database doesn't.
3. Open a page, sign in, and use one feature this release changed.

## If it fails

- The migration failed: nothing was applied, because all pending ones share a transaction. Keep the old version running.
- The new version fails, and the old one works with the new schema: start the previous build again. The migration stays.
- The old version can't work with the new schema: fix it forward with another migration.
- Data is lost: only the backup brings it back, without everything written since. A person decides that.

Starting old code again never brings data back.

## Stop and ask

- No one asked for a live change by name, or the target isn't clear.
- A migration can lose data, or there's no tested backup.
- A secret is missing. Name the variable and let a person set it.

## Report

What was built, from which commit, the migrations that ran, both health answers with their bodies, the feature you tried, and whether the live site changed at all.
