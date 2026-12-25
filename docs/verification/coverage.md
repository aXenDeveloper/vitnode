# Which journey covers what

Every page VitNode ships, and the browser journey that uses it. The paths come from `packages/vitnode/src/routes.tsx`, `plugins/blog/src/routes.ts` and `plugins/forum/src/routes.ts`. The AdminCP opens the pages of plugins through `/admin/:section/*`. Update this page together with them.

- Each ID is a stable name from [`e2e/catalog.ts`](../../e2e/catalog.ts), where its title, tier and browsers are defined.
- Every journey runs on the production build of the `bun-community` profile: one app with Blog and Forum, on Node.js and PostgreSQL. `INST-01` and `AUTH-01` also run against `vitnode dev`.
- **Not run yet** marks a browser the journey names and nobody has run. The newest **Full verification** run has the current results.
- **Not covered** means that no journey uses it. Unit tests may still do.
- "API only" means that a journey creates such data through the API as preparation. The form for it is not covered.

## Journeys

Last result: 25 December 2026, on Linux with Bun 1.5.0, Node.js 22 and PostgreSQL 16.

| ID | Areas | Roles | Tier | Last result |
| --- | --- | --- | --- | --- |
| INST-01 | accounts, admin | guest, administrator | smoke | Passed in chromium, and on `vitnode dev` |
| AUTH-01 | accounts, admin | guest, member, administrator | smoke | Passed in chromium, and on `vitnode dev` |
| FOR-01 | forum | administrator, member A, member B | smoke | Passed in chromium |
| AUTH-02 | accounts | member | pr | Passed in chromium |
| AUTH-03 | accounts | member | full | Passed in chromium |
| ADM-01 | admin, accounts | administrator, staff | pr | Passed in chromium |
| ADM-02 | admin, ui | administrator, guest | pr | Passed in chromium |
| ADM-03 | admin, ui | administrator, staff, guest | full | Passed in chromium |
| USER-01 | accounts, files | administrator, member A, member B, guest | pr | Passed in chromium. Not run yet: firefox, webkit |
| BLOG-01 | blog, search | editor, guest | pr | Passed in chromium |
| BLOG-02 | blog, background | editor, guest | full | Passed in chromium |
| FOR-02 | forum, files, ui | member A, member B, moderator | pr | Passed in chromium. Not run yet: firefox, webkit |
| FOR-03 | forum, notifications | member A, member B | full | Passed in chromium |
| MOD-01 | moderation, forum | member A, member B, moderator | pr | Passed in chromium |
| MOD-02 | moderation, accounts | member, moderator | full | Passed in chromium |
| SEARCH-01 | search, forum | guest, member, staff | pr | Passed in chromium |
| LIVE-01 | notifications | member A, member B | pr | Passed in chromium |
| LIVE-02 | notifications, background | member A, member B | full | Passed in chromium |
| FILE-01 | files, moderation | member A, member B, administrator | pr | Passed in chromium |
| LEGAL-01 | legal, accounts | administrator, member | full | Passed in chromium |
| PAY-01 | payments | member | full | Passed in chromium |
| A11Y-01 | ui | member | pr | Passed in chromium, mobile. Not run yet: firefox, webkit |

## Public pages

| Page | Journeys | What is not checked |
| --- | --- | --- |
| `/` | ADM-02 (name and header of the site) | The generated home page is the customer's to replace |
| `/discover` | Not covered | A list of what search already finds. Add it to SEARCH-01 when it gets behaviour of its own |
| `/search` | BLOG-01, SEARCH-01 | Suggestions, the search dialog, Elasticsearch and other external engines |
| `/users/:nameCode` | USER-01 | Following a member, activity, custom profile fields |
| `/login`, `/register` | INST-01, AUTH-01, AUTH-02, AUTH-03 | CAPTCHA, because each provider is a real service. Passkey sign-in |
| `/login/verify-email` | INST-01, AUTH-01 | An expired link |
| `/login/reset-password` | AUTH-02 | An expired link |
| `/login/sso/:providerId` | Not covered | Needs a real identity provider or a local one, which nobody wrote yet |
| `/terms`, `/terms/versions/:version`, `/terms/accept` | LEGAL-01 | A version with a date in the future, "only informed" |
| `/terms/versions/:version/changes` | Not covered | Shows the difference between two versions |
| `/privacy`, `/privacy/versions/:version`, `/privacy/versions/:version/changes` | Not covered | The same screens as for the Terms, without acceptance |
| `/two-factor/setup` | Not covered | Appears only when a role requires two-factor sign-in |
| Main menu, site name | ADM-02, A11Y-01 (narrow menu) | |
| Two languages | A11Y-01, BLOG-02 | Right-to-left layout, creating translations with AI |
| `robots.txt`, sitemaps | BLOG-01 (the articles' sitemap) | `robots.txt`, the forum's sitemap, social images |

## Account pages

| Page | Journeys | What is not checked |
| --- | --- | --- |
| `/settings` | AUTH-01, AUTH-02, USER-01 (profile, avatar), MOD-02 (account status) | Changing the email address |
| `/settings/security` | AUTH-03 | Passkeys, changing the password while signed in |
| `/settings/devices` | AUTH-03 | |
| `/settings/privacy` | USER-01 | Export and deletion of an account |
| `/settings/standing` | MOD-02 (a restriction) | A warning with points |
| `/settings/notifications` | Not covered | The choices have an effect in LIVE-02, but are set through the API |
| `/settings/sso` | Not covered | Needs an identity provider |
| `/settings/ai` | Not covered | Needs an AI provider |
| `/settings/memberships` | Not covered | Temporary roles and how they end |
| `/files` | Not covered | FILE-01 checks who may download through the API, not this page |
| Notification bell and inbox | LIVE-01, LIVE-02 | Web push, digests by email |

## Moderation

| Page | Journeys | What is not checked |
| --- | --- | --- |
| `/modcp`, `/modcp/reports`, `/modcp/reports/:id` | MOD-01 | Notes, assigning to somebody else, several reports of one item |
| `/modcp/approvals`, `/modcp/approvals/:id` | MOD-02 (approve) | Rejecting, approval of comments and edits |
| `/modcp/warnings` | MOD-02 (posting restriction) | Giving and revoking a warning, thresholds |

## AdminCP

| Page | Journeys | What is not checked |
| --- | --- | --- |
| `/admin` (sign-in) | INST-01, ADM-01 | |
| `/admin/two-factor` | Not covered | Appears only when two-factor sign-in is required for staff |
| `/admin/core` (dashboard) | INST-01 | Its widgets and numbers |
| `/admin/core/system/general` | INST-01, ADM-02 | Logo and icons, site offline mode |
| `/admin/core/system/navigation` | ADM-02 | Nested entries |
| `/admin/core/system/files` | FILE-01 (delete) | Alt text, deleting many files |
| `/admin/core/system/legal`, `/admin/core/system/legal/:kind/edit` | LEGAL-01 (Terms) | Privacy Policy, replacing a scheduled version, announcement emails |
| `/admin/core/system/plugins` | Not covered | Checks for updates on the internet |
| `/admin/core/users`, `/admin/core/users/:id` | AUTH-01 (refused to members), MOD-02 (account hold), LEGAL-01 (accepted Terms) | Creating, editing and deleting a member in the interface |
| `/admin/core/users/roles` | ADM-01 (creates a role) | Upload limits and other settings of a role |
| `/admin/core/users/roles/temporary`, `/admin/core/users/roles/promotions` | Not covered | Roles that end or start by themselves |
| `/admin/core/users/profile-fields` | Not covered | |
| `/admin/core/users/reactions` | Not covered | FOR-02 uses the reactions a new site has |
| `/admin/core/users/notifications` | Not covered | |
| `/admin/core/staff/admins`, `/admin/core/staff/admins/create`, `/admin/core/staff/moderators`, `/admin/core/staff/moderators/create` | ADM-01 | |
| `/admin/core/staff/admins/edit/:id`, `/admin/core/staff/moderators/edit/:id` | Not covered | Changing the permissions of an entry |
| `/admin/core/staff/admins/logs`, `/admin/core/staff/moderators/logs` | Not covered | Activity logs, their filters and export |
| `/admin/core/content/tags` | ADM-01 (opens with the permission) | Creating and merging tags |
| `/admin/core/moderation/report-reasons` | Not covered | MOD-01 uses the reasons a new site has |
| `/admin/core/moderation/warnings`, `/admin/core/moderation/warnings/actions` | Not covered | |
| `/admin/core/moderation/word-filter` | Not covered | |
| `/admin/core/ai`, `/admin/core/ai/actions` | Not covered | Needs an AI provider |
| `/admin/core/debug` and its pages `vitnode`, `plugins`, `cron`, `cache`, `search`, `services`, `logs`, `queue`, `deletions` and `ai` | Not covered | LIVE-02 runs the scheduler and the queue, not these pages |
| Page widgets | ADM-03 | Widgets of plugins other than the built-in ones |
| Live editing by two people | Not covered | |

## Blog

| Page | Journeys | What is not checked |
| --- | --- | --- |
| `/blog`, `/blog/article/:slug` | BLOG-01, BLOG-02 (Polish, scheduled), FILE-01 (restricted) | Comments of readers, reactions, following |
| `/blog/category/:slug` | Not covered | |
| `/blog/preview/:token` | Not covered | |
| `/blog/comments/:slug`, `/blog/articles/:id`, `/blog/:slug` | Not covered | Redirects for old and short links |
| `/admin/blog/articles` | BLOG-01, BLOG-02 (translation, schedule, history), FILE-01 | Scheduled hiding, bulk actions, cover image. An earlier translation is restored through the API |
| `/admin/blog/categories` | Not covered | API only, with access rules in FILE-01 |

## Forum

| Page | Journeys | What is not checked |
| --- | --- | --- |
| `/forum`, `/forum/:slug` | FOR-01, FOR-02, FOR-03, MOD-02 | Nested forums, cover, "Mark all as read" |
| `/forum/create/topic` | FOR-01, FOR-03 (poll), MOD-02 | Tags, similar topics |
| `/forum/topics/:slug` | FOR-01, FOR-02, FOR-03, MOD-01, LIVE-01 | Pinning, deleting a topic |
| `/forum/topics/:id/edit` | SEARCH-01 | Editing a poll or tags |
| `/forum/comments/:slug` | Not covered | Redirect to a reply |
| `/forum/me/pending` | Not covered | MOD-02 follows the topic in the ModCP |
| `/admin/forum/forums` | SEARCH-01 (access to a forum) | Creating, nesting and ordering forums: API only |

## Without a page of their own

| Feature | Covered by | What is not checked |
| --- | --- | --- |
| Payments | PAY-01, with a provider inside the site | Stripe, because it is a real service |
| Jobs and queue | LIVE-02 (retry, repeated delivery), BLOG-02 (scheduled publication) | Two servers of one site: `verify:matrix --profile redis` |
| Email | INST-01, AUTH-01, AUTH-02, LIVE-02 over SMTP | Resend, because it is a real service |
| Files | FOR-02 (uploaded through the API), FILE-01, USER-01 (avatar) on local disk | S3, R2 and Supabase, because they are real services |
| A plugin of one's own | PAY-01 (API and page in the app), `verify:matrix --profile plugin` (a package) | |
| Install, upgrade, restore | `verify:install`, `verify:matrix`, `verify:upgrade --recovery` | |

## Follow-ups

These features were still in open pull requests on 25 December 2026, so nothing here covers them. Each needs a journey, an area in the catalog and a rule in `scripts/verification/selection/ownership.ts` when it is merged:

| Feature | Pull request | First journey to write |
| --- | --- | --- |
| Chats | #1021 | Two members exchange a message live and after a reconnect, and one blocks the other |
| Recycle Bin | #993 | A deleted topic is gone for members, and restored it is visible to the same people as before |
| Member scheduling | #992 | A member's scheduled post appears at its time, once |
| Cookie consent | #991 | A refusal is remembered and loads nothing optional |
| Announcements | #988 | An announcement is shown, dismissed and stays dismissed |
| Bookmarks | #987 | A bookmark follows the access to its content |
| Bans | #966 | A ban ends the session, refuses a new one and expires |
| Newsletter | #965 | Subscribe, confirm, receive one issue and unsubscribe |
| Commerce series | #1001 to #1008 | With the provider of PAY-01: buy, extend, confirm twice, refund |
| Advanced Analytics | none known | A report agrees with its CSV, an export without permission is refused |
