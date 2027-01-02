---
name: vitnode-security
description: Review this project's own code for access control and data exposure problems, or make a feature safe by default. Use before shipping an API route, a public content type, a file upload or a change to sign-in and permissions.
---

# Review security

This is a defensive review of this project's code, on your own machine. Don't probe a live site or anyone else's.

## Who may call it

- List every route: `{{VITNODE}} inspect routes` in {{APP}}. A route under `admin/` without a staff permission is a finding, and `{{VITNODE}} doctor --strict` fails on it.
- A permission says who may call the route, not which records they may touch. Look in each handler for a check on the record's owner or audience.
- Read the user from the session. Never trust a user id, a role or a price from the request.
{{#if web}}
- A hidden button protects nothing. The API route behind it must refuse.
{{/if}}

## What leaves the server

- Responses contain only the fields of their schema. Look for handlers that return whole rows, and use `respondJson` from `@vitnode/api/lib/respond-json`.
- `publicApi.fields` of each content type lists nothing private.
- Errors and logs contain no token, password, address or SQL.

## Input

- Every route validates its body, query and path with `zod`, with limits on length and size.
- Queries go through Drizzle. Look for `sql.raw` and for strings built from input.
- Uploads check type and size on the server. Redirects go only to known addresses.

## Secrets

- No secret in the repository: `git grep` for key names, and check that `.env` is ignored.
{{#if web}}
- `vitnode.config.ts` is read by the browser. Secrets belong in `vitnode.api.config.ts` or `vitnode.server.config.ts`.
{{/if}}
- `CRON_SECRET` isn't the example value in production.

## Dependencies

{{#if web}}
**AdminCP > Core > System > Plugins** marks versions with a published security problem.
{{/if}}
Your package manager's audit covers the rest. Follow the `vitnode-upgrade` skill to install a fix.

## Prove it

Write a test for each rule you fix: the request that must fail with `401`, `403` or `404`, and the one that must work.

## Stop and ask

- You find a real secret in the repository or its history. Say where, never quote it, and recommend replacing it.
- The intended audience of a record isn't written down anywhere.
- The problem is in an `@vitnode/*` package. Report it privately to its maintainers, not in a public issue.

## Report

Each finding with its file and line, who could do what, how serious it is, and the fix or the open question. Then what you didn't review. Never claim the project is secure.
