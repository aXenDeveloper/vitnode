# Spam protection

Status: backlog. Word filters, new-member link rules, the approval queue and
"Mark as spammer" are built (see [word-filter-anti-spam.md](word-filter-anti-spam.md)).
Spam service adapters and the AdminCP Spam screen were built, then removed on
2026-12-15 before release; "Spam adapters" below says how to bring them back.
Owner: core (`@vitnode/api` + `@vitnode/core`).

## What works today

**Sign-up**

- Captcha (Turnstile or reCAPTCHA v3) on sign-up, password reset and resending
  the verification email, when the site sets one.
- Email verification, when an email adapter is set.
- Rate limits: 10 auth requests per minute per IP, 20 content writes per
  minute per member.

**Posting**

- Word filter: replace, send to approval or reject; also on names and profile
  text. Roles can skip it.
- Link rules for new members, per role: allow, send to approval or reject.
- Trust threshold: 3 published posts and an account 24 hours old. Fixed in
  `NEW_MEMBER_TRUST` (`packages/api/src/lib/moderation/spam/const.ts`) since the
  Spam screen is gone. Staff are always trusted.

**Moderation**

- The approval queue shows why a post was held.
- "Mark as spammer": suspends the member, rejects their pending posts and hides
  their published ones.
- Member reports, warnings and suspensions.

## Known gaps

1. **SSO sign-ups skip the word filter on names.** Only the email sign-up route
   and the profile form call `profileTextRefusal`. `models/sso.ts` creates
   accounts without it. A returning spam check needs the same fix.
2. **Nobody can change the trust threshold** without editing code. If sites ask
   for it, put the two numbers on the Word filter page or in the role editor
   next to "Links from new members".

## To build

| Priority | Feature | What it does |
| --- | --- | --- |
| High | Disposable email block | Refuses sign-ups from throwaway email domains |
| High | Email, domain and IP bans | Stops a banned spammer from signing up again; adds ban options to "Mark as spammer" |
| High | Posting limits for new members | For example, 5 posts in the first day |
| High | Repeated text check | Holds the same text posted several times or by several accounts |
| High | AI spam check | Judges new members' posts with a model from `c.get("ai")`, so no outside spam service is needed |
| Medium | Hide after reports | Hides a post once several trusted members report it |
| Medium | Link domain lists | Always allows or always blocks chosen domains |
| Medium | Hidden form field and timing check | Catches simple bots without bothering people |
| Medium | Spam score | Adds up weak signals instead of relying on one rule |
| Medium | Raid mode | One switch that sends every new member's posts to approval |
| Low | Linked accounts | Shows moderators other accounts on the same IP or device |
| Low | Old post edit check | Flags links added to a post long after it was published |
| Low | Shared VitNode network | Sites share known spammers; needs many sites, hosting and GDPR work |

## Spam adapters (parked)

An adapter connects VitNode to anything that can answer "is this spam?": a
service such as Akismet or StopForumSpam, or our own AI check. The removed code
is in commit `1575021e9`: `packages/akismet`, `packages/stopforumspam`,
`packages/api/src/lib/moderation/spam/{check,report}.ts`, the `admin/spam`
module and screen, and the docs pages `spam.mdx` and `spam-adapter.mdx`.

```ts
// models/spam.ts, set as `spam.adapter` in vitnode.api.config.ts
export interface SpamApiPlugin {
  name: string;
  check: (
    input: SpamCheckInput, // kind, ip, email, name, text, userAgent, locale, url
    options: { signal: AbortSignal },
  ) => Promise<{ verdict: "ham" | "spam" | "unknown"; score?: number }>;
  /** Feeds a moderator's decision back, for services that learn. */
  report?: (
    input: SpamCheckInput & { verdict: "ham" | "spam" },
  ) => Promise<void>;
}
```

Keep from the first version:

- A check that fails or takes over 3 seconds lets the write through.
- Trusted members and staff skip it.
- The default for a spam verdict is the approval queue, not a refusal.
- The checked input, IP included, is deleted after 30 days.
- The privacy policy has to name any outside service that gets the data.

Change when it comes back:

- Pass the request context to `check`. Without it an adapter cannot reach the
  database or `c.get("ai")`, so the AI check could not be one.
- Check SSO sign-ups, not only email sign-ups.
- Send profile text too. `kind: "profile"` was in the interface, but nothing
  sent it.

The Spam screen had five unpicked prototypes (Bento, Guard, Journey, Level,
Trend), deleted with it.

## Order

1. Word filter on SSO names.
2. Disposable emails, new-member posting limits and the repeated text check.
   None of them need an outside service.
3. Bans.
4. The adapter interface with `c`, and the AI check as its first adapter.
5. Medium and low priority, by what sites ask for.
