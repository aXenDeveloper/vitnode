# Two-factor sign-in with an authenticator app (TOTP)

Status: implemented, all phases. The role and AdminCP requirement and the
passkey setting came in a second round, together with "Confirm it's you",
changing the app, the account lock and more security alerts (see "Second
round"). Tests beyond the TOTP/challenge security rules are for a separate
session.
Owner: core (`@vitnode/api` + `@vitnode/core`).

## Implemented differently from this plan

- **`401 { error: "mfa_required", challengeToken, methods }`**, not
  `200 { mfaRequired: true, ... }`. `200`/`201` already mean "signed in" on
  different sign-in routes (SSO callback and pending confirm answer `200`), so
  one status for every route keeps clients simple.
- **Paths follow the existing routes:** `POST /users/sign_in/mfa` (like
  `/sign_in/cancel-deletion`), the member routes in a `users/mfa` module
  (`GET /`, `POST /totp/setup`, `/totp/enable`, `/totp/disable`,
  `/recovery-codes`). Turning it off is `POST /totp/disable`, not `DELETE`,
  so it counts against the `auth` rate limit like the other code routes. Added
  `GET /users/mfa` (status for the settings card) and
  `GET /admin/users/{id}/mfa` (AdminCP status).
- **The deletion hold moved into the helper.** `completeSignIn` runs the second
  factor first, then the account deletion hold (`finishSignIn`), then the
  session. A held sign-in is only handed its hold token after the code, so
  `deletion_cancel` never asks for a code. AdminCP sign-ins still answer a bare
  `403` for a held account.
- **Which methods ask:** `password` and `sso`. `passkey`, `sign_up` and
  `deletion_cancel` do not, unless `authorization.twoFactor.passkeysCount` is `false`:
  then a passkey sign-in asks for a code too.
- **Recent-auth for setup** follows account deletion: the current password when
  the account has one, otherwise a session created within 10 minutes (no
  passkey assertion step). Disable asks for the password (same fallback) and a
  TOTP or recovery code; regenerating recovery codes asks for a TOTP code only.
- **Recovery codes** are 10 base32 characters (`xxxxx-xxxxx`, 50 bits), looked
  up by their SHA-256 digest (the lookup is the constant-time part).
- **Audit sanitizer unchanged.** `recoveryCode(s)` was already redacted; adding
  the bare word `code` would redact `languageCode`, `nameCode` and similar
  keys, and the new bodies are never written to the audit log anyway.
- **SSO** shows the code step in a dialog on the callback page (also after the
  link form and the emailed confirmation) instead of redirecting to
  `/login/mfa`.
- **Settings → Security** is now always listed (it hosts the two-factor card);
  the passkeys card still only shows when passkeys are on.

## Second round

- **Requiring it.** `core_roles.requireMfa` per role, and
  `authorization.twoFactor.requireForAdmins` in the API config for the AdminCP
  (not an AdminCP setting). AdminCP → Debug warns while it is off.
  The session reports `mfaEnrollmentRequired`; until it is set up, every admin
  route and every enforced member route answers
  `403 MFA_ENROLLMENT_REQUIRED`. Routes follow their `termsAcceptance` policy
  unless they set `mfaEnrollment`, instead of opting in one by one as planned.
- **Settings.** Config only: `authorization.twoFactor.requireForAdmins` and
  `authorization.twoFactor.passkeysCount`. The planned `mfa.enabled` switch was
  dropped: members may always turn it on.
- **Confirm it's you.** Sensitive routes (`confirmIdentity: true` or
  `assertIdentityConfirmed`) ask for a code or a passkey, at most once per
  10 minutes and per session.
- **Change app.** `POST /users/mfa/totp/change` and `/totp/change/confirm`; the
  old app works until the new one is confirmed.
- **Account lock.** 10 wrong authenticator codes in a row answer
  `423 mfa_locked` for 15 minutes. Recovery codes and passkeys still work.
- **Security alerts** for a changed app, the lock, passkeys, connected
  accounts, a changed password and a sign-in on a new device
  (`core_users_known_devices`).
- **Docs:** `dev/working-with-users/two-factor.mdx`, `two-factor-policy.mdx`,
  `confirm-identity.mdx` and `dev/notifications/security-alerts.mdx`.

## Today

- Sign-in methods: password, passkeys (WebAuthn), SSO providers.
- An `InputOTP` component exists (`components/ui/input-otp.tsx`,
  `components/form/fields/input-otp.tsx`) but no 2FA flow uses it.
- A session is created in **eight places** that each call
  `createSessionByUserId` directly: `sign-in`, `sign-up`,
  `cancel-deletion-sign-in`, passkey `authentication-verify` and
  `admin-sign-in-verify`, SSO `callback`, `pending-confirm`, `link`. A second
  factor bolted onto one of them would be bypassed through the others.

## Goals

1. Members turn on an authenticator app (RFC 6238 TOTP: 6 digits, 30 s,
   SHA-1 - what Google Authenticator, 1Password, Authy, Bitwarden accept).
2. With 2FA on, **password and SSO** sign-ins ask for a code before any
   session exists. **Passkeys** do not (a passkey with user verification is
   already two factors). Configurable, see Settings.
3. Ten single-use **recovery codes**.
4. Admins can **require** 2FA for staff (AdminCP sessions) and per role.
5. Staff can reset a locked-out member's 2FA, audited, the member notified.

## Out of scope

- SMS and email codes (SIM swap, deliverability; passkeys are the better
  second option and already exist).
- "Remember this device for 30 days". Sessions are already long-lived and
  bound to a device cookie, so the code is asked once per new device anyway.

## Step 0: one sign-in completion

Before 2FA, route all eight call sites through one helper. This is a refactor
with no behavior change, and later checks (such as the ban check from the
bans PR, built in parallel) and 2FA live in one place:

```ts
// models/user/complete-sign-in.ts
export type SignInMethod =
  | "password"
  | "passkey"
  | "sso"
  | "sign_up"
  | "deletion_cancel";

export type CompleteSignInResult =
  | { kind: "session"; userId: number }
  | {
      kind: "mfa_required";
      challengeToken: string;
      methods: ("totp" | "recovery")[];
    };

export const completeSignIn = async (
  c: Context,
  {
    userId,
    admin,
    method,
  }: { admin: boolean; method: SignInMethod; userId: number },
): Promise<CompleteSignInResult> => {
  await assertNotBanned(c, { userId, stage: "sign_in" });

  if (
    method !== "passkey" &&
    method !== "sign_up" &&
    (await hasTotp(c, userId))
  ) {
    return {
      kind: "mfa_required",
      ...(await createMfaChallenge(c, { userId, admin, method })),
    };
  }

  if (admin) await new SessionAdminModel(c).createSessionByUserId(userId);
  else await new SessionModel(c).createSessionByUserId(userId);

  return { kind: "session", userId };
};
```

## Secret box - `lib/crypto/secret-box.ts`

Secrets the server must read back (TOTP secrets, webhook signing secrets) are
never stored in clear text. One Web Crypto helper (runs on Bun and Cloudflare
Workers) seals them with AES-256-GCM under a key kept in `core_secrets`
(`ensureServerSecret(db, "secret_box_v1")`):

```ts
import { openSecret, sealSecret } from "@/lib/crypto/secret-box";

const sealed = await sealSecret(c, `mfa:${userId}`, base32Secret); // "v1.<iv>.<ciphertext>"
const plain = await openSecret(c, `mfa:${userId}`, sealed); // throws SecretBoxError if tampered
```

`purpose` is bound as additional authenticated data, so a sealed value copied
into another row (or used for another purpose) does not decrypt.

The same file ships, byte for byte, in the outgoing webhooks PR, which is
built in parallel; whichever merges second adds nothing.

## Data model

```ts
// database/mfa.ts
export const core_users_mfa = camelCase.table.withRLS(
  "core_users_mfa",
  (t) => ({
    userId: t
      .integer()
      .primaryKey()
      .references(() => core_users.id, { onDelete: "cascade" }),
    /** `sealSecret(c, "mfa:<userId>", base32Secret)`. Never returned by any API. */
    totpSecret: t.text().notNull(),
    /** null while enrolling (secret shown, first code not confirmed yet). */
    enabledAt: t.timestamp(),
    /** Last accepted 30 s step: a code is never accepted twice (replay). */
    lastUsedStep: t.bigint({ mode: "number" }),
    createdAt: t.timestamp().notNull().defaultNow(),
  }),
);

export const core_users_mfa_recovery_codes = camelCase.table.withRLS(
  "core_users_mfa_recovery_codes",
  (t) => ({
    id: t.serial().primaryKey(),
    userId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    /** SHA-256 of the code: codes have 50 bits of entropy, so no slow hash is needed. */
    codeHash: t.varchar({ length: 64 }).notNull().unique(),
    usedAt: t.timestamp(),
  }),
);

export const core_mfa_challenges = camelCase.table.withRLS(
  "core_mfa_challenges",
  (t) => ({
    id: t.serial().primaryKey(),
    tokenHash: t.varchar({ length: 64 }).notNull().unique(),
    userId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    admin: t.boolean().notNull(),
    method: t.varchar({ length: 16 }).$type<SignInMethod>().notNull(),
    /** Bound to the device cookie: a stolen token from another browser is useless. */
    deviceBindingHash: t.varchar({ length: 64 }).notNull(),
    attempts: t.integer().notNull().default(0),
    expiresAt: t.timestamp().notNull(), // now + 5 minutes
    createdAt: t.timestamp().notNull().defaultNow(),
  }),
);
```

`core_roles.requireMfa: boolean` (default `false`) and a site setting
`security.requireMfaForAdmins` (default `false` - turning it on must not lock
the only admin out; the AdminCP warns and requires the admin to enroll first).

Library: **`otpauth`** (pure TypeScript, no Node built-ins, runs on Bun and
Workers). The QR code is drawn in the browser from the `otpauth://` URI, so
the secret never goes through an image service.

## API

All in the `users` module.

| Method | Path                    | Auth                               | Purpose                                             |
| ------ | ----------------------- | ---------------------------------- | --------------------------------------------------- |
| POST   | `/mfa/totp/setup`       | user + recent password             | Create (or replace a pending) secret, return URI    |
| POST   | `/mfa/totp/enable`      | user                               | Confirm the first code; returns recovery codes once |
| DELETE | `/mfa/totp`             | user + password + code             | Turn off                                            |
| POST   | `/mfa/recovery-codes`   | user + code                        | Regenerate (old ones die)                           |
| POST   | `/sign-in/mfa`          | challenge token, `auth` rate limit | Finish a sign-in                                    |
| DELETE | `/admin/users/{id}/mfa` | `admin.users.can_reset_mfa`        | Reset a member's 2FA                                |

Example - password sign-in when 2FA is on:

```http
POST /api/@vitnode/core/users/sign-in
{ "email": "anna@example.com", "password": "..." }

200
{ "mfaRequired": true, "challengeToken": "q9Vb...", "methods": ["totp", "recovery"] }
```

```http
POST /api/@vitnode/core/users/sign-in/mfa
{ "challengeToken": "q9Vb...", "code": "492 039" }

201  (session cookie set)
{ "id": 42 }
```

Verification:

```ts
const totp = new OTPAuth.TOTP({
  secret: OTPAuth.Secret.fromBase32(plain),
  digits: 6,
  period: 30,
});
const delta = totp.validate({ token: code.replaceAll(" ", ""), window: 1 }); // ±30 s clock drift
if (delta === null) return fail(); // attempts++, 5 attempts then the challenge is deleted
const step = Math.floor(Date.now() / 30_000) + delta;
if (row.lastUsedStep !== null && step <= row.lastUsedStep) return fail(); // replay
```

Rules:

- The challenge is single use, expires in 5 minutes, allows 5 attempts, and
  is bound to the device cookie. Wrong code, expired and unknown token all
  answer the same `400 core.errors.mfa_invalid` (no oracle).
- `POST /mfa/totp/setup` needs the current password (or a passkey assertion
  for passwordless accounts) within the last 10 minutes, so a hijacked
  session cannot silently enroll its own authenticator.
- Turning 2FA on revokes every other session of the member.
- Recovery code use: notify the member (`core.mfa_recovery_code_used`,
  mandatory, email immediate) and show how many are left.
- With `requireMfa` on a role, a member without 2FA gets a session that only
  reaches `/settings/security` until they enroll (same pattern as
  `c.get("suspension")`: a `c.get("mfaEnrollmentRequired")` flag, routes
  opt in).

## Events and notifications

- Events: `user.mfa.enabled`, `user.mfa.disabled` (`source: "user" | "admin"`),
  `user.mfa.recovery_codes.regenerated`, `user.mfa.recovery_code.used`.
- Notifications (category `account`, `mandatory: true`, email `immediate`):
  `core.mfa_enabled`, `core.mfa_disabled`, `core.mfa_recovery_code_used`.
- Audit log for the admin reset. Personal data export lists `enabledAt` only.
- `lib/audit/sanitize.ts` already redacts `totp`-like keys; add `code` and
  `recoveryCode` for the new bodies.

## UI

- **Settings → Security → Authenticator app** card: status, **Set up** button
  (`ShieldCheckIcon`). Dialog with three steps: QR code + "Can't scan? Enter
  this key" (base32 in groups of 4), confirm with `InputOTP`, then the recovery
  codes with **Copy** and **Download .txt** and a required "I saved them"
  checkbox before closing.
- **Sign-in form**: on `mfaRequired`, the same form swaps to a code step
  (`InputOTP`, autofocus, `autocomplete="one-time-code"`), with "Use a
  recovery code instead". Works for the AdminCP sign-in too.
- **SSO**: the callback redirects to `/login/mfa?challenge=...` instead of
  setting the session.
- **AdminCP → user detail → Security**: "2FA: on since 3 Dec 2026" and
  **Reset 2FA** (ConfirmAction, compact destructive layout).
- **AdminCP → Roles → edit → Security**: "Require two-factor sign-in".

## Settings

```ts
// AdminCP → System → Security (site settings)
{
  mfa: {
    enabled: true,                // members may turn it on
    requireForAdmins: false,
    passkeysSatisfyMfa: true,     // passkey sign-in skips the code
  }
}
```

## Phases

0. `completeSignIn` refactor, all eight call sites, tests that every path goes
   through it.
1. Tables, setup/enable/disable, recovery codes, sign-in challenge for password.
2. SSO and admin sign-in, settings, notifications, events.
3. Role and admin requirement, AdminCP reset.
4. Docs: `dev/working-with-users/two-factor.mdx`.

## Tests (separate session)

- TOTP: window ±1, replay of the same step rejected, attempts cap, expiry,
  device binding, timing-safe recovery code compare.
- Every session-creating route returns `mfaRequired` for an enrolled member
  except passkey sign-in (keep these even if they look redundant - security).
