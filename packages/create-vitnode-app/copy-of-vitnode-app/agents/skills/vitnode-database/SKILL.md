---
name: vitnode-database
description: Change this project's database schema and write, review or apply its migrations with Drizzle. Use when adding or changing a table, column or index, when a migration is pending or fails, or when reviewing migration SQL.
---

# Change the database

The database belongs to {{DATABASE}}: `drizzle.config.ts` and `migrations/` are there, and every `db` command runs there. Plugins define tables in `src/database/`.

Writing a migration and applying it are two separate tasks. Do the first one unless you're asked for both.

## Write the migration

1. Change the table in the plugin's or app's source.
{{#if script:build:plugins}}
2. Run `{{RUN}} build:plugins` in the project root. Migrations come from the plugins' build output, so a skipped build gives an empty or wrong migration.
{{/if}}
3. In {{DATABASE}}, run `{{VITNODE}} db generate --name <what-changed>`. It writes files under `migrations/` and doesn't change the database.
4. If it asks whether a column or table was renamed, or exits with code `2` for that reason, stop. The answer decides whether existing data is kept.

Don't use the `db:prepare` and `db:migrate` scripts here. They generate and apply in one step, without a review.

## Review the SQL

Read every statement:

- `DROP` and type changes lose data. Is there a backfill or a copy first?
- A new `NOT NULL` column on a table with rows needs a default or a backfill.
- A new index or a rewritten table locks writes. How many rows does the table have in production?
- Does the version that runs now still work after this migration? If not, split it into two releases.

Never edit or delete a migration that was applied anywhere. Generate another one.

## Rehearse and apply it

Only on a database you may change: your local one, or a disposable copy made from a backup. Set `POSTGRES_URL` for the command itself, so you don't hit the one in `.env` by mistake:

1. `{{VITNODE}} db status`: which host and database this is, and what is pending.
2. `{{VITNODE}} db migrate`. It asks first and applies everything pending in one transaction. It also seeds default languages, roles and permissions.
3. `{{VITNODE}} db status` again: nothing pending. Then use the feature the change is about.

Production gets the committed files from the deployment, with `{{VITNODE}} db migrate --yes`. Never generate a migration there, and never use `db push` on a database you want to keep.

## Stop and ask

- `db status` shows a host you don't recognize, or a migration that was modified or is missing.
- The migration can lose data, or you can't say how large the table is.
- You're asked to apply it to a shared or production database. Confirm the target and that a tested backup exists.

## Report

The migration's name, what its SQL does, the data impact, whether you rehearsed it and on which database, whether the version that runs now still works after it, and what the deployment has to do.
