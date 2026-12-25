# C20A results

Branch `feat--Improve-import-script-from-older-community`, base commit `92f3b66d8`. The work of C20A is uncommitted on top of it, and nothing else is.

## C20A.1 — CONTRACT READY

This enables parallel work on M20A.3. It is not a candidate: nothing is built or packed yet.

### Entry point

`@vitnode/api/models/user/import-account` (server-only)

```ts
const IMPORTED_TOTP_VERSION = 1;
const IMPORTED_TOTP_STATES_MAX = 500;
const IMPORTED_TOTP_MAX_FORWARD_STEPS = 2;

interface ImportedTotp { lastUsedStep: number; secretBase32: string }
interface ImportedAccount { /* unchanged */ totp?: ImportedTotp }

insertImportedAccount(c, tx, input): Promise<{ afterCommit(): void; userId: number }> // unchanged
assertImportedTotpReady(c: Context): Promise<void>
readImportedTotpStates(c, tx, userIds: readonly number[]):
  Promise<ReadonlyMap<number, "absent" | "inconsistent" | "rotated" | "rotation_required">>
```

A build without the `IMPORTED_TOTP_VERSION` export has none of this. Check the export, never the package version.

### Errors (`AccountImportError.code`)

| Code | `field` | When |
| --- | --- | --- |
| `invalid` | `totp`, `totp.secretBase32`, `totp.lastUsedStep` | Wrong type, seed that isn't `^[A-Z2-7]{16}$`, or a counter out of range |
| `not_allowed` | `totp` | Another key inside `totp`. The key's name is not repeated, in case it is the seed |
| `totp_unavailable` (new) | `totp` | Migration not applied, or the sealing key is missing or malformed |
| `invalid` | `userIds` | `readImportedTotpStates` got more than 500 ids or something that isn't an id |

`AccountImportError` is thrown before anything is written. After any other error, roll the transaction back. No message has the seed, a code or SQL parameters.

### Counter rules

- `lastUsedStep` = `floor(unixSeconds / 30)` of the last code the source accepted. VitNode accepts only later steps, within one step either side of its own clock.
- Accepted range: 2010-01-01 up to this server's current step + 2 (60 seconds). The 2 covers one step a source may accept early and one step of clock difference. A bigger value is refused, because it would lock the member out.
- No replay history: pass the step at the source freeze + 1. Never pass `0` or invent an old value.
- Both servers need NTP-synchronised clocks. Worst case, a member waits about 90 seconds after the import for a usable code.

### States

- `absent`: no import record. The member may have an ordinary authenticator of their own.
- `rotation_required`: record open, factor on, and its secret opens under the import purpose.
- `rotated`: the record has a rotation date, the factor is on, and its secret opens under the normal purpose. Only this proves success.
- `inconsistent`: everything else, including a reset by staff, two-factor sign-in turned off later, and an unrelated enrollment.

Reads through the given `tx`, so uncommitted rows are visible. The key is read through `tx` too and is never created.

### Schema requirements

- Superseded by C20A.R: ~~new table `core_users_mfa_imports`~~. Now `core_users.mfaRotationState`.
- New column `core_mfa_challenges.rotationSecret` (nullable text).
- `core_secrets` must have the row `secret_box_v1`. VitNode creates it the first time it seals something. On a fresh database, run `await loadSecretBoxKey(c)` from `@vitnode/api/lib/crypto/secret-box` once, before the preflight.

### Differences from the brief

- The imported seed is sealed with the existing key but for the purpose `mfa:<userId>:imported`, not `mfa:<userId>`. Reason: an older binary can't open it, so it can't accept the old code and start a session during a mixed rollout or after a rollback. After rotation the new secret uses the normal purpose. The migrator is not affected.
- A missing key blocks the preflight and the import. It is not created on the fly, so a database restored without its key is noticed.

### Sign-in responses (implemented as proposed)

1. Primary sign-in: `401 { error: "mfa_required", challengeToken, methods: ["totp"] }`. Same shape as today, without `"recovery"`.
2. `POST /users/sign_in/mfa` with the old code: `401 { error: "mfa_rotation_required", rotationToken, secret, uri, expiresAt }`. No session.
3. `POST /users/sign_in/mfa/rotation { rotationToken, code }` with the first new code:
   - `201 { recoveryCodes, signIn }`, where `signIn` is `{ status: "signed_in", id }`, `{ status: "deletion_hold", hold }` or `{ status: "sign_in_again" }`
   - `400 { error: "mfa_invalid" }`: wrong code, try again
   - `409 { error: "mfa_rotation_expired" }`: sign in again from the start

## C20A.2–3 — IMPLEMENTATION READY

Not a candidate. C20A.4 has not run.

### How it works

- `completeSignIn` asks for the old code for every method, passkeys included. `SessionModel` and `SessionAdminModel` check again in the transaction that writes the session, so no path can start one while a rotation is open.
- The rotation is a row in `core_mfa_challenges` with a sealed `rotationSecret`: 10 minutes, 5 wrong codes, bound to account, device, method, session kind and `authRevision`. A password change, a hold and a 2FA reset delete it already.
- One transaction swaps the secret, sets `rotatedAt`, replaces the recovery codes, drops all pending sign-ins and publishes `core.mfa_app_changed`. After the commit it emits `user.mfa.app_changed` and `user.mfa.recovery_codes.regenerated`. Any later failure answers `sign_in_again` together with the codes.
- `409 mfa_rotation_expired` also covers another browser and an unknown token. `403` without a body: no longer eligible.
- Staff "Reset 2FA" sets `resetAt`, so the state becomes `inconsistent`, never `rotated`.

### Relevant files

- API: `lib/mfa/{imported-factor,rotation-eligibility}.ts`, `models/mfa.ts`, `models/user/{imported-totp,import-error,import-account,complete-sign-in}.ts`, `modules/users/mfa/lib/rotation.ts`, `modules/users/routes/sign-in-mfa{,-rotation}.route.ts`
- UI: `tanstack/auth/{mfa-sign-in-step.tsx,mfa-contract.ts,actions.ts}`, `views/auth/sign-in/mfa/mfa-rotation-step.tsx`
- Migration: `apps/api/migrations/20261225202937_imported_authenticator_rotation` (additive)
- Docs: `dev/working-with-users/import-authenticators.mdx`, `two-factor.mdx`

### Verification

Synthetic members, a throwaway PostgreSQL 17 container and a production build on port 3100. The container is removed.

| Check | Result |
| --- | --- |
| Preflight and import without the sealing key | `totp_unavailable` |
| Bad seed, zero, future or missing counter, extra key | Refused, input not repeated |
| Replayed old step, old code after rotation | `mfa_invalid` |
| Secret read the way an older binary reads it | Doesn't open |
| Right new code from another browser | `409` |
| Sessions and session cookies before the new code | None |
| Same new code sent twice at once | One `201`, one `409` |
| Next sign-in with a recovery code, then with the new app | `201`, `201` |
| Browser: member at 390 and 1280 px, AdminCP, Back on `/pl` | Pass. Member got only a user session, administrator only an AdminCP session |
| Existing tests around the change | 3,468 API and 1,778 front-end tests pass |
| `tsc` and `oxlint --type-aware` in both packages | Pass |

The browser check found a bug, now fixed: the client read a successful rotation as expired and dropped the recovery codes. Cover `mfaRotationResultFromStatus` in C20A.4.

Two existing tests were updated for intended changes: the list of routes exempt from Terms, and the number of queries in a password sign-in (8 to 9).

### Not checked yet

- SSO and passkey sign-ins of a pending member, and the `deletion_hold` and `sign_in_again` results, in a browser or against PostgreSQL
- Password reset, hold, demotion and expiry in the middle of a rotation
- Full `build`, `lint:fix`, `test` and `build:cloudflare`
- `apps/web/.output` is a smoke build with port 3100 in its environment. Don't stage it

Next: C20A.4 in a fresh session.

## C20A.R (2026-12-25) — IMPLEMENTATION READY, storage on the account

Supersedes the table `core_users_mfa_imports` everywhere above. The v1 contract, errors, counter rules, sealing purposes and sign-in responses are unchanged, so M20A needs no change. Not a candidate.

- `core_users.mfaRotationState varchar(16) null`, `CHECK` in `required`, `completed`, `reset`. Set in the account's own `INSERT`. Only `modules/users/mfa/lib/rotation.ts` moves `required` to `completed`. `deleteMfa` moves any non-null state to `reset`, for staff resets and for a member who turns two-factor sign-in off.
- Both session models call `lockAccountForSession` (`lib/account-holds/auth-state.ts`), which reads the state from the row it locks anyway. `lockEligibleAccount` is unchanged for its other callers. The state doesn't depend on the MFA row, so a missing factor still blocks.
- No extra query on an ordinary sign-in: `password-sign-in.test.ts` is back to its original 8.
- `signUp` drops the field from what it returns. No route, DTO or role setting selects it.

**Migration.** The first one, `20261225202937_imported_authenticator_rotation`, was applied to the owner's dev database (0 records there), so it is kept unchanged. New: `20261225205414_account_mfa_rotation_state`, with hand-written backfill in generated SQL. It rolls back when a record is missing, drops the old table only when empty, and maps a rotated factor that was removed later (`enabledAt` differs from `rotatedAt`) to `reset`. Checked on a throwaway PostgreSQL 17: a fresh database, and one with 7 accounts covering every record type. Rollout: stop servers of the old revision, migrate, start the new one.

**Superseded artifacts.** Every `packages/*/dist`, `plugins/*/dist` and `apps/web/.output` built before this entry, and any copy the migrator staged from them.

Next: regression pass and final build (C20A.4) on this revision.

## C20A.4 (2026-12-25) — CANDIDATE READY

For the revision with the state on the account (C20A.R). A dirty checkout, not a clean commit.

### Candidate

| | |
| --- | --- |
| Folder (gitignored) | `/Users/axenmacbookprom5pro/Documents/vitnode/plans/core-migration-20a/build/c20a4-8d6347c6e3bc` |
| Build id | `8d6347c6e3bc05dea0bc109be0159b0dd0b6570d40e766eb934517f9bbb633b2` |
| Source | `92f3b66d8fc79dc78dc5f1f3b01ba5dd0bd318dc` plus uncommitted files, digest `6142227c28312fcff0acbaa32af7bc1caac494875c77254fc3a58c5bdacdfe16` |
| Packages | `@vitnode/api`, `@vitnode/core`, `@vitnode/forum`, `@vitnode/blog`, all `2.0.0-canary.18`. The version doesn't identify this build, the id does |
| Tools | Bun 1.5.0, Node 26.13.1 |

Stage it from `/Users/axenmacbookprom5pro/Documents/vitnode-migrator`. Not run here:

```sh
bun migrator/scripts/pilot.ts stage --handoff /Users/axenmacbookprom5pro/Documents/vitnode/plans/core-migration-20a/build/c20a4-8d6347c6e3bc --confirm-pilot
```

Don't use `stage` without `--handoff`: the running `vitnode dev` rewrites `dist`.

**Schema.** The packages carry no SQL migrations. The pilot runs `vitnode db generate` and `migrate` on the packed schema, so a target gets `core_users.mfaRotationState` with its `CHECK`, and `core_mfa_challenges.rotationSecret`. A new target has no sealing key yet: call `loadSecretBoxKey(c)` once before the preflight.

**Verify.** In the folder: `shasum -a 256 -c SHA256SUMS`. For the sources, from the repository root:

```sh
git ls-files -z -m -o --exclude-standard -- . ':!plans' | LC_ALL=C sort -zu | xargs -0 shasum -a 256 | shasum -a 256
```

Another forced `build:plugins` and pack gave the same id. The migrator's `openHandoff` accepts the folder (called read-only, output in a temp folder). No tarball mentions `core_users_mfa_imports`.

### Fixed in `mfa-rotation-step.tsx`

- A second submit that was still being validated when the first succeeded was sent too. Its `409` took the recovery codes off the screen.
- The recovery codes appeared above the top of the screen, because the code field sits low on a tall card.

The review of C20A.R found no defect.

### Checks on this revision

| Check | Result |
| --- | --- |
| `lint:fix` | 14 of 14 tasks, 0 warnings, no file changed |
| `build:plugins` | 12 of 12, also uncached |
| `build` | 12 of 12, clean environment, after the smoke build |
| `test` | 13,976 pass: api 8,185, core 5,321, forum 216, create-vitnode-app 141, web 66, blog 47 |
| `drizzle-kit generate --explain` | No changes: schema and snapshots agree |
| Migration, PostgreSQL 17 | Fresh database, and one at the first migration with 9 accounts: pending, completed, app changed later, reset, removed, set up again, pending without factor, two ordinary. All mapped as documented, 7 records kept. A forced validation failure left no column and no journal entry; the next run succeeded |
| HTTP smoke, PostgreSQL and production build | 32 pass, including one `201` and one `409` for two completions at once, every interruption, both session kinds, missing factor, passkey, and no answer with `mfaRotationState` |
| Browser | Member at 390 and 1280 px, `/pl` at 390 px, AdminCP at 390 and 1280 px |

New tests: `rotation.test.ts` 48, `totp.test.ts` 8 (ordinary setup, app change and turning off had none before), `imported-totp.test.ts` 46, `rotation-state-privacy.test.ts` 8, `mfa-contract.test.ts` 16, `mfa-sign-in-step.test.tsx` 9, and two calls in `create-transport.test.ts`. Shared setup: `packages/api/src/tests/mfa-site.ts`.

### Not checked

- SSO against a real provider. Covered through `completeSignIn`, which every SSO route calls.
- `passkeysCount: false` outside the test suite.
- `build:cloudflare` and `check:cloudflare`: nothing Worker-specific changed, and they overwrite `.output`.
- A real import: that is M20A.5, on the staged candidate.

### Superseded

Every `dist` and `.output` built before this entry, anything staged from them, and all instructions that mention `core_users_mfa_imports`.
