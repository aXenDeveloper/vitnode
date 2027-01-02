# AGENTS.md

A VitNode app: TanStack Start, Hono and PostgreSQL through Drizzle. Features live in plugins and in `src/features`, and share one set of accounts, permissions and admin panel. This file is enough to work here: you don't need to read VitNode's code in `node_modules`.

{{START}} serves {{URL}}: it builds, migrates and starts. Settings are in {{ENV}}, and variables set in the shell win.

{{SCRIPTS}}

{{GUIDE}}

## Layout

{{LAYOUT}}

## Rules

- Accounts, sessions, 2FA, roles, permissions, comments, reactions, tags, follows, reports, approval, search and notifications exist. Never rebuild them.
- Never edit `*.gen.ts` or `src/generated`.
- Server-only code and secrets never go in `vitnode.config.ts`, because browsers load it. Check permissions in the API, not only in the page.
- Commit migrations and never edit an applied one.
- CLI help: `{{VITNODE}} <command> --help`. Docs as Markdown: `https://vitnode.com/docs/<path>.md`, every page: `https://vitnode.com/llms.txt`.

{{SKILLS}}
