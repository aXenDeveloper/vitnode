# Claude Code handoff — Account holds with SSO

## Goal and scope

Give authorized administrators a way to stop a member from authenticating
through any method while preserving their account, content, roles and linked
identities. Support manual release and optional expiry. A held person can
still browse public pages as a guest.

Read [AGENTS.md](../AGENTS.md) and inspect both staged and unstaged changes.
Preserve existing work. This is a generic VitNode feature. Keep the Invision
importer, Steam adapter, posting sanctions and source data outside this change.
Use synthetic accounts and provider responses. Implement Session 1 first.
Write regression tests in a separate session after the feature works.

The migration inventory includes 239 nonempty MFA records and 179 permanent
ban flags. Treat these as review inputs. A missing password or an ordinary
forced reset alone does not require a hold. Never copy old MFA secrets or
automatically release accounts awaiting identity proof.

## Decisions for version one

- Attach holds to existing users. Keep the canonical email and validated
  `(providerId, providerAccountId)` links on their existing rows, including
  links to disabled providers. This reserves identities even with a null
  password. Unresolved identities without a target account or verified
  mapping stay in private staging. Report those as a separate cutover issue.
- Support independent reasons, for example `identity_review`, `security` and
  `administrative`. Any active hold blocks access. Releasing one leaves the
  others intact. Use indefinite holds by default and require manual release
  for identity review.
- Keep suspensions, scheduled deletion, email verification, password recovery
  and MFA enrollment independent. Release restores eligibility for a fresh
  sign-in. It never signs the user in, verifies an email, clears a sanction,
  cancels deletion or restores an old session.
- Use ordinary failed-authentication responses. Keep reasons, review notes,
  dates and staff identities private. Preserve the existing neutral reset
  response, attempt limits and dummy password work. Follow OWASP guidance
  on [authentication responses](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html#authentication-responses)
  and [recovery requests](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html#forgot-password-request).

## Session 1 — Implementation

### 1. Add the persistence model and one shared policy

- Follow [existing user tables](../packages/api/src/database/users.ts) and
  [account deletion records](../packages/api/src/database/account-deletions.ts).
  Add an RLS-enabled `core_user_account_holds` table with ID, target user ID,
  reason code, bounded private note, creation time and actor, optional expiry,
  release time and actor. Support a system actor for trusted offline writes.
  Index by target and unreleased state. Retain history through release.
  Define erasure handling for notes and references with the existing account
  deletion and personal-data machinery.
- Centralize lookup, placement and release in a server-only account-holds
  module. A hold is active when unreleased and its expiry is absent or later
  than server time. Evaluate expiry on reads without relying on cron. Serialize
  changes on the target user row. Reject duplicate active reasons, past
  expiries and attempts to release another user's hold. Avoid a uniqueness
  rule that blocks replacement of an expired hold.
- Add a server-only `authRevision` integer to `core_users`, defaulting to
  zero. Increment it under the same lock on placement and manual release.
  Bind account-specific proofs to the revision captured when the flow began.
  Require it to match before committing a credential change or session.
  Keep the revision out of public user projections. A legacy proof without a
  revision is eligible only while the account is still at revision zero.
- Generate and inspect the Drizzle migration using the repository CLI.
  Existing users start unrestricted. No seed changes. Never edit generated
  registries. Expose a narrow transactional helper for trusted writers if
  needed by the standalone CLI. Keep public requests unable to specify an
  actor, bypass authentication or release a hold.

### 2. Make placement and session revocation atomic

1. Lock the target user row. In one transaction insert the hold, write its
   audit entry and call [deleteSessionRows](../packages/api/src/models/session-revoke.ts)
   for the whole user. Include both public and AdminCP sessions, all devices
   and push subscriptions. Invalidate outstanding reset and verification
   links, MFA challenges, user-bound passkey challenges and SSO operations.
   Preserve enrolled factors, passwords and established SSO connections.
2. After commit, use `finishSessionRevocation` for cache eviction, sockets,
   presence, push cleanup and existing events. Emit hold events only for
   committed changes. Keep cleanup retryable. Never report a rolled-back
   operation as successful.
3. In [SessionModel](../packages/api/src/models/session.ts) and
   [SessionAdminModel](../packages/api/src/models/session-admin.ts), take the
   same user lock and check eligibility inside the session insert transaction.
   Set cookies only after commit. If sign-in wins the race, placement revokes
   that session. If placement wins, no session may be issued.
4. Check positive cache hits too. A delayed cache fill or failed eviction
   must never restore a revoked session, including after release. Verify
   cached tokens against live session and account state with an indexed
   lookup or an equally strong existing mechanism. Cover both session kinds
   and WebSocket authentication. Measure the added cost on signed-in requests.
   Keep the guest path free of account queries.

### 3. Guard every authentication and recovery path

- Gate [completeSignIn and finishSignIn](../packages/api/src/models/user/complete-sign-in.ts)
  before issuing MFA challenges, device alerts, deletion offers or sessions.
  MFA completion calls `finishSignIn` directly. Cover AdminCP, passkeys,
  signup and deletion cancellation. Keep the final transactional check.
- In [password sign-in](../packages/api/src/models/user/sign-in-with-passwords.ts),
  check before upgrading bcrypt, clearing attempts or returning verification
  status. Preserve normal verification cost and the existing password race
  guard. Refuse stale MFA challenges before consuming a recovery code.
  Check passkey ownership as soon as verification identifies the user,
  including challenges originally issued without a user ID.
- Guard both [reset issuance](../packages/api/src/modules/users/routes/reset-password.route.ts)
  and [completion](../packages/api/src/modules/users/routes/change-password.route.ts)
  inside their existing user locks. A held address receives the usual neutral
  response and no reset mail. Cover resend, email verification, email changes
  and identity-confirmation operations. Hold placement must invalidate old
  links even after release.
- Check [deletion cancellation](../packages/api/src/lib/account-deletion/sign-in-hold.ts)
  before it changes the deletion request. A deletion token cannot release
  an administrative hold. Preserve scheduled erasure and existing staff
  deletion controls. Do not silently extend anyone's retention period.

### 4. Handle SSO before any account side effects

The [SSO callback](../packages/api/src/models/sso.ts) can verify an email
and call `afterSignIn` before the route reaches `completeSignIn`. A final
session check alone would leave those writes in place.

| Path                                 | Required behavior                                                                                                                                                                                                                                                                                                     |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Known provider subject               | Resolve the existing owner first. If held, stop before email verification, sign-in metadata, avatar import, profile sync or session creation. Never fall through to signup, even if the provider email changed.                                                                                                       |
| Unknown subject with trusted email   | Check [existing canonical aliases](../packages/api/src/lib/user-email-lookup.ts) before `signUpOrOfferLink`. A held match gets no link offer, password hint, token or duplicate account. Preserve the existing proof requirements for eligible users.                                                                 |
| Missing or unverified provider email | Preserve the pending email flow for eligible users. In [sendLink and confirm](../packages/api/src/models/sso-email-completion.ts), recheck subject ownership and the submitted address. Keep the send response neutral and suppress delivery to held accounts. Never trust an unverified provider claim as ownership. |
| Previously issued link offer         | In `SSOModel.link`, recheck the account and subject under the existing transaction lock before inserting a connection or verifying an email. Reject stale offers.                                                                                                                                                     |
| Signed-in account settings           | Cover [connection operations](../packages/api/src/models/sso-connection.ts) and their [store](../packages/api/src/models/sso-connection-store.ts). Stop link, disconnect, sync, import and preference writes to held accounts. A different user cannot claim a reserved subject.                                      |

- Keep provider IDs and stable subjects authoritative. Keep the existing
  state, device binding, PKCE, nonce, proof and single-use checks. Consume or
  clear refused pending state through the existing flow. Leave unrelated
  attempts intact. Avoid provider network calls inside database locks.
- Prevent pre-hold proofs from becoming valid again after release or expiry.
  For signed [SSO link offers](../packages/api/src/models/sso-link-token.ts)
  and deletion tokens, include the revision from step 1 in the existing
  signed payload and check it on redemption. Preserve current bindings.
  For anonymous attempts and challenges, carry the original server issuance
  time through completion and compare it with hold history once the user is
  known. Require a fresh attempt if it predates or overlaps the hold. Do
  not reset the attempt start time when sending a pending email link.
- Preserve canonical email and provider uniqueness under races. Ensure a
  failed provider claim cannot leave a newly created orphan account. Review
  `signUpLinked`, which currently creates the user and link separately.
  Guard self-service and staff changes that would free a held identity.
- Update response schemas and [auth screens](../packages/vitnode/src/tanstack/auth/)
  for neutral failures. SSO callbacks already use 403 for deletion holds.
  Check the response shape before offering cancellation. Never expose a
  release action in public UI.

### 5. Add the AdminCP workflow

Proposed route suffixes in the existing [admin users module](../packages/api/src/modules/admin/users/users.module.ts).

| Method and path                     | Behavior                                                              |
| ----------------------------------- | --------------------------------------------------------------------- |
| `GET /{id}/holds`                   | Active holds and bounded history for authorized staff                 |
| `POST /{id}/holds`                  | Place one hold with reason, optional private note and optional expiry |
| `POST /{id}/holds/{holdId}/release` | Release that hold only and return the remaining active state          |

- Add `users.can_manage_holds` in [staff permissions](../packages/api/src/lib/core-staff-permissions.ts)
  with the existing view prerequisite. Require an AdminCP session, target
  permission checks and `confirmIdentity: true` for mutations. Follow
  [MFA reset](../packages/api/src/modules/admin/users/routes/mfa-reset.route.ts)
  and [staff target protections](../packages/api/src/modules/admin/users/lib/assert-edit-user-permission.ts).
  Refuse self-holds and protect the final usable root administrator under
  concurrent actions, including root privileges held through secondary roles.
- Add a status and management panel to [user security](../packages/vitnode/src/views/admin/views/core/users/detail/user-security.tsx).
  Show who placed each hold, the reason, expiry and what release will restore.
  Use the existing typed fetcher, forms, confirmation and error patterns.
  Refresh user details, devices, connected accounts and any list status
  after success. Batch any list lookups. Keep notes out of public user
  responses, session caches, notifications and event payloads.
- Record placement and release in Activity Logs. Emit typed events after
  commit with IDs and timestamps. Expiry is derived from time, so avoid
  promising an expiry event without a scheduled producer. Update English
  and Polish strings and JSDoc. Use the `vitnode-docs` skill for
  [user docs](../apps/web/content/docs/dev/working-with-users/users.mdx),
  [SSO docs](../apps/web/content/docs/dev/sso/connected-accounts.mdx) and
  [built-in events](../apps/web/content/docs/dev/events/built-in-events/users-and-roles.mdx).

### 6. Verify before handoff

Run existing relevant suites, then the root checks below. Follow AGENTS.md
for shared frontend bundle comparisons and Worker-specific checks where
applicable. Record any pre-existing failures separately. Review the migration
on a disposable development target only. Deploy the additive schema before
the application. Enable hold creation only after every API instance enforces
holds. Do not roll back to an unaware server with active holds.

```bash
bun run build:plugins
bun run i18n:check
bun run lint
bun run test
bun run build
```

Manually check a synthetic member with a password and linked provider across
two devices. Place a hold, verify both sessions end, attempt recovery, release
it and sign in afresh. Verify the same user ID, existing factors, provider
links and content ownership. Report changed files, migration, checks and
unverified paths. Leave test authoring to Session 2.

## Session 2 — Regression tests

Read the diff. Reuse existing auth suites, [memory DB](../packages/api/src/tests/memory-db.ts),
request seams, fake timers, test cache and staff grants. Use synthetic
provider adapters. No live database, mail, OAuth, Redis or production data.

| Coverage    | Prove                                                                                                                                                                                                                       |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lifecycle   | Indefinite and timed holds, exact expiry boundary, overlapping reasons, duplicate placement, release of one, rollback and audit/event counts                                                                                |
| Sessions    | Public and admin revocation, positive cache hits, late cache fill, cleanup failure, both sign-in race orders, old cookies still invalid after release                                                                       |
| Credentials | Password and bcrypt, MFA completion, passkeys, reset and verification links, pending deletion cancellation and ordinary suspension                                                                                          |
| SSO         | Linked subject with changed email, trusted alias collision, pending confirmation, outstanding link offer, settings callback and duplicate signup race. Assert no profile changes, provider reassignment or duplicate users. |
| AdminCP     | Per-route 403s, confirmation, self and root protections, wrong target, private notes, fresh status after save and release                                                                                                   |
| Recovery    | Old proofs remain invalid. A fresh eligible login works after the final hold ends. Other restrictions still apply.                                                                                                          |

Use controlled promises for race order. Document database locking scenarios
the fake cannot model for separate rehearsal. Repeat the checks above and
report any remaining gaps. The feature is complete when a held account
retains its identity and history, loses all authenticated access and can
return only through a fresh eligible sign-in.
