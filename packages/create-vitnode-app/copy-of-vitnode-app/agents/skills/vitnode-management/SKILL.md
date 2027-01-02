---
name: vitnode-management
description: Check on a running VitNode site and hand its state over to another person. Use for update checks, health probes, a maintenance overview or a handover note. Reads only.
---

# Look after a VitNode site

Everything here reads. To change something, use the skill for that task.

## What is installed

`{{VITNODE}} context --json` in {{APP}} shows the versions in this checkout. The live site may run another commit, so ask which one is deployed.

## Is there an update

{{#if web}}
Someone with access opens **AdminCP > Core > System > Plugins** and chooses **Check for updates**. A check changes nothing on the site. It needs the permission to check for updates and works once every two minutes.

| Badge | Next step |
| --- | --- |
| Security update | Use the `vitnode-upgrade` skill now. Without a fixed version, read the advisory's own advice |
| Update available | Plan it. **Requires a newer core** means VitNode has to be upgraded first |
| Check failed, Not checked yet, Status unknown | Unknown. Don't report it as up to date |
| No update source | Ask the plugin's publisher |
{{/if}}
{{#if !web}}
This project has no AdminCP of its own. Compare the installed versions with `npm view @vitnode/api dist-tags` and the release notes at https://github.com/aXenDeveloper/vitnode/releases.
{{/if}}

## Is it healthy

Ask for the address, then request both from the API:

- `GET /api/health`: `200` means the process answers.
- `GET /api/health/ready`: read `status` in the body. `ok` is good, `degraded` answers `200` but Redis is gone, `unavailable` answers `503` because the database is.

{{#if database}}
`{{VITNODE}} db status --json` shows pending and changed migrations for the database in the local `.env`. Make sure you know which one that is.

{{/if}}
## Hand it over

Write down, without any secret or personal data:

1. The deployed version and commit, and what is newer.
2. Health, with the time you checked.
3. Pending migrations and open security warnings.
4. Work in progress: branch, state, next step, who decides.
5. What you couldn't check, and why.

## Stop and ask

- A check needs an account you weren't given. Don't ask for a password in chat.
- The site is unhealthy. Report it right away, before you look for the cause.
