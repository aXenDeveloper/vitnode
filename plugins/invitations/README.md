# @vitnode/invitations

An optional VitNode plugin for limited-use links and targeted email invitations. The administrator chooses a use limit, expiry and optionally a secondary role from a server-side allowlist. Members receive a role only after signing in and accepting.

Register `invitationsApiPlugin()` in the API and `invitationsPlugin()` in the web app. Generate and apply the database migration. Open **AdminCP → Invitations** with the **Manage invitations** permission.

[Configuration, delivery and role grants](https://vitnode.com/docs/dev/plugins/invitations)
