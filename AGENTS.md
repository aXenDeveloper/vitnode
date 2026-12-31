# AGENTS.md

VitNode is a plugin-first app framework for AI coding agents. It is open source and uses TanStack Start, Hono.js and PostgreSQL (Drizzle). Build product features as plugins that reuse the built-in accounts, permissions and AdminCP. This is the 2.0 `canary` branch (PRs target `canary`). Bun + Turborepo monorepo. `apps/demo` runs on Bun locally (`bun --bun`, Nitro's `bun` preset); `apps/api` runs on Bun too (`vitnode.runtime: "bun"`, served by Bun from `src/index.ts` through `@hono/bun`, no build step); the CLI and the tests run on Node `^22.22 || ^24.15 || >=26`.

## Commands

```bash
bun run docker:dev       # Postgres (+ services) via docker compose in apps/api
bun run db:migrate       # run pending migrations
bun run dev              # build:scripts (CLI) -> build:plugins -> turbo dev; demo on :3000, API on :8000, AdminCP at /admin
bun run build            # full build (plugins first)
bun run lint             # oxlint --type-aware in every package + oxfmt --check
bun run lint:fix         # fix lint + format; run before every commit, never commit lint errors
bun run test             # vitest across packages (incl. integration); cached by Turborepo, like lint
```

- Always `bun run <script>`: `bun test` and `bun build` are Bun's own test runner and bundler, not the scripts.
- Publishing goes only through the release workflow's `bun run release:publish` (Bun packs, the script checks every tarball, npm publishes). Never `npm publish` or `bun publish` from a package folder: npm ships `workspace:*` unresolved.

- After changing the `vitnode` CLI (`packages/api/scripts/**`) run `bun run build:scripts`; after changing a plugin or `@vitnode/core` exports consumed by the app, `bun run build:plugins` (dev does both on start).
- Single test: `cd packages/vitnode && bunx vitest run --project unit src/path/to/file.test.ts` (projects: `unit`, `isolated`, `dom`, `integration` in `packages/api`). Plugins have a plain `vitest run`. `bun run test:unit` in a package skips integration tests.
- Migrations: `vitnode db generate` / `vitnode db migrate` (or `bun run db:prepare` in `apps/api` to generate, apply and seed). Drizzle config lives in `apps/api/drizzle.config.ts`.
- i18n: `bun run i18n:check | i18n:create | i18n:update | i18n:update:ai` (proxied to `apps/api`).
- Seeded admin account for driving the app locally: `test@test.com` / `Test123!`.
- Playwright scripts reuse one signed-in state instead of signing in on every run. If `.playwright-mcp/auth.json` (gitignored) exists, pass it to `browser.newContext({ storageState })`; if it's missing or its session has ended, sign in from a context that loads it when present, then save it with `context.storageState({ path })`. The AdminCP session ends after an hour without activity. Use a separate context without that file to test signing in or out: signing out ends the shared session for every script.

## How to work

- **Testing:** run the tests for what you changed, once. When the task is done, run `bun run lint:fix` and the full `bun run test` once. Don't re-run passing tests, benchmark or compare old and new unless asked or the task is about performance. Check as much as you need to for migrations, auth, permissions and bugs that are hard to reproduce.
- **UI checks:** after a UI change, open the affected screen once at phone width and once at desktop width. Leave the deep checks (slow-load layout shift, 320px and short windows, frame-by-frame animation) for `/vitnode-finish-work`, unless the task is about one of them.
- **Scope:** do what was asked. List other problems you notice at the end and leave them alone.
- **Design choices:** keep the existing pattern for small changes and familiar screens. For a complex new workflow, compare three plausible layouts against the same task and choose the best fit. Build three distinct visual proposals with realistic data for a new product direction or when requested. Ask for a choice only when the user wants one or a material product decision remains unresolved. For significant UI changes, have a fresh reviewer complete the task independently when available. Otherwise do a separate review pass. Fix introduced usability problems before opening the PR.
- **Reporting:** before a large task, say in a sentence or two what you plan to do. At the end, say what is still weak and what you couldn't check.

## Layout and architecture

- `packages/api` → `@vitnode/api`: the backend. Hono API, Drizzle schema (`src/database`), Content Engine server (`src/content`), emails, events, WebSocket/Cloudflare runtime, and the `vitnode` CLI (`scripts/cli`, built with tsdown to `dist/scripts`).
- `packages/vitnode` → `@vitnode/core`: React, AdminCP, TanStack Start integration (`src/tanstack/*`), the Vite plugin, UI components (shadcn on Base UI), editor (Tiptap).
- **Dependency direction is one-way: `@vitnode/core` depends on `@vitnode/api`, never the reverse — not even for types.** Contracts both sides read (content definitions, staff permissions, widget schemas) live in browser-safe `@vitnode/api` subpaths and core imports them directly.
- The built-in plugin keeps the logical id `@vitnode/core` in endpoints, `fetcher({ plugin: "@vitnode/core" })`, permissions, events and DB rows. Never replace it with the package name.
- `packages/*` (others): adapters published as plugins — storage (`s3`, `supabase-storage`), email (`nodemailer`, `resend`), payments (`stripe`), search (`elasticsearch`), cron (`node-cron`); `create-vitnode-app` scaffolder; `config` shared tsconfig/lint.
- `plugins/*`: first-party feature plugins (`blog`, `forum`). `plugins/blog` is the reference shape.
- `apps/demo`: the development host for plugins and AdminCP. The public MDX, screenshots and sidebar metadata live in the root `docs/` folder. The private `vitnode-prod` repository links that folder and owns the docs site, renderer, live examples and brand downloads. In development the demo opens the Forum plugin at `/` and calls `apps/api` on port 8000. Standalone builds can serve their own API at `/api/*`. The demo uses Nitro’s Bun preset. Run its built server with `bun run --cwd apps/demo start` or `bun apps/demo/.output/server/index.mjs`.

### Plugins: two halves, one manifest

Every plugin exports a frontend half (`src/config.tsx` → `buildPlugin` from `@vitnode/core/lib/plugin`) and an API half (`src/config.api.ts` → `buildApiPlugin` from `@vitnode/api/lib/plugin`), both reading the same generated `manifest.gen.ts`. The host registers them in `apps/demo/src/vitnode.config.ts` (`buildConfig`) and `vitnode.api.config.ts` (`buildApiConfig`). API code is organised as modules (`buildModule({ name, routes })`) with route files under `api/modules/<name>/routes`. AdminCP nav and content forms are discovered from the package's `admin/nav` and `admin/content` exports, not passed in config.

`vitnode dev`/`vitnode build` scan all configured plugins once (the "plugin surface") and write the app's registries into `src/generated/` (`plugin-routes.gen.ts`, `api-registry.gen.ts`, `api-config.gen.ts`, `server.gen.ts`, …; one file per load boundary, so don't merge them), TanStack's `src/routeTree.gen.ts`, and each plugin's `types/api-registry.gen.d.ts`. **Never hand-edit `*.gen.ts`** — change the source and regenerate. Never import a plugin API factory as a value outside `vitnode.api.config.ts`.

### Domain vocabulary

- **Staff** = root role holder, or anyone with an admin/moderator permission entry (even with zero permissions). Only **admins** get an **AdminCP session**; moderators act from the public site with their user session. A user has one primary and any number of secondary roles, all counted.
- **Session kinds**: user session vs AdminCP session, each with its own storage, cookie and cache. Sessions are bound to a **device** cookie; revoking a device ends every session on it. An **admin module** is an API module whose every route requires an AdminCP session. New admin APIs always require staff permissions.
- **Content Engine**: plugin-defined **content types** (fields, localization, editorial settings). Editorial types have drafts/versions/revisions. An entry has **shared fields** plus per-locale **translations**; a **save** is one transactional write; **commit effects** (events, search indexing, revalidation) run after the transaction ends. Tag builders live in `content/cache.ts`; `dispatchContentRevalidation` notifies origins listed in `content.revalidateOrigins`.
- **Route messages**: a named set of ≤16 translation namespaces (dotted paths like `admin.staff`) declared once per route.

## Conventions

### Front end (TanStack Start)

- Route files are topology only: `validateSearch`, `loaderDeps`, `loader`, `head`, `staticData`. Queries, permissions, namespaces and screens live in `@vitnode/core/tanstack/*`. Write `head` **after** `loader` so `loaderData` infers.
- `x.server.ts` for code that must never reach the browser bundle. A package may use `createIsomorphicFn` but never `createServerFn` (its handler silently resolves to `undefined` when uncompiled) — server functions belong to the host app.
- Arrow-function components, no `React.FC`, no `any`. Forms use `AutoForm`; a field's explanatory help goes in its `tip` (? popover beside the label), not a `description` under it. Keep `description` for one short line needed to enter a value or understand a consequence. Show critical warnings inline. Editing surface by size: **Sheet** (few fields, `AutoFormSheetFooter`, close on save) → **Dialog** (sections/tabs, lazy-load the form with `React.lazy` + `Suspense`) → **Page** (full editor). After create/edit/delete: refresh the data and show a `sonner` toast with a description.
- Breadcrumbs are opt-in via `staticData.breadcrumb` (plugin pages: `route.breadcrumb`); a crumb rendering strings needs its own `RouteMessages`.
- APIs return i18n keys, never translated text, for anything the UI shows (`use-intl` translates on the client). Translate server-side only for UI-less output like emails.
- Emit events for create/update/delete and document them in `docs/dev/events/built-in-events/`, on the child page for their area (`users-and-roles`, `community`, `moderation`, `site`, `content-engine`, `containers-and-approvals`, `plugins`), and add new domains to the table in its `index.mdx`.
- AI features use the Vercel AI SDK only, with models resolved from the `c.get("ai")` registry.

### Fetching and caching

- `fetcher` from `@vitnode/core/tanstack/fetcher` is universal (SSR + browser) — never hand-roll `createIsomorphicFn().server().client()` for a fetch. Calls name the plugin: `fetcher({ plugin: "@vitnode/core", method: "get", module: "users", path: "/devices" })`; plugin/module/path/method/args/response are all inferred from `ApiPluginRegistry` (`@vitnode/api/lib/fetcher/registry`) and invalid combinations are compile errors. Write the route inline at the call site; never annotate the result; `args` is required exactly when the route has a body/params/query; `captchaToken` for captcha-gated routes.
- `@vitnode/core/tanstack/fetcher/server` only for genuinely server-only work (server functions, cookie relay, cron, secrets, another origin). `rawFetcher` only for generated Content Engine admin modules; content types' public routes are typed as `module: "content/<publicApi.path>"`.
- Client/SSR caching is TanStack Query: invalidate with `queryClient.invalidateQueries`; warm loaders with `queryClient.query({ ...options, staleTime: "static" })` (`infiniteQuery` for feeds). `ensureQueryData`/`fetchQuery`/`prefetchQuery` are deprecated. Server-side cache is `c.get("cache")` (Redis when `REDIS_URL` is set, otherwise in process memory for at most 15 seconds).

### Performance and regression checks

- Keep shared routes and loaders lightweight. Use `import type` for types. Import runtime constants and URL validators from small modules such as `tanstack/admin/namespaces.ts` and `views/admin/table/contracts.ts`. Check transitive imports so a public route doesn't pull in admin screens, form schemas or editor code through a barrel. Keep display helpers and session reads independent of schema modules. Load optional editors and pickers on demand. Preserve initial HTML, hydration and keyboard access.
- For Workers, prepare invariant data such as icon catalogs at build time where practical. Decode only the entries needed for the request. Bound shared caches and include all relevant inputs such as locale and formatter options in their keys. Keep the SSR `QueryClient`, credentials and permission decisions request-scoped.
- Check the emitted Worker for optional server dependencies. A guard around client creation can still leave a library initialized on every cold start. Test with the feature disabled and enabled, including first use, and distinguish deferred evaluation from bytes removed.
- On list paths, look for a query per item or repeated scans of the same rows. Batch reads in bounded groups and index results by ID once when the list can grow. Preserve ordering, duplicates, per-item authorization, transaction boundaries, locks and post-commit effects. Parallelize only independent work with bounded concurrency. Test mixed allowed and denied items in one batch.
- For vendor chunks, group only the modules the bundler marks as initial. A folder like Base UI's `internals` mixes shell dependencies with lazy form controls. Check the static graph with a lazy consumer present, including imports through barrels.
- Keep closed drawers and dialogs out of shared imports. Render the trigger on the server and use `lazyDrawer` for controlled sheets. Check the first tap, prepared keyboard focus, navigation, Escape and focus return. A blocking gate must stay modal while its code or translations load.
- For mixed feeds, apply visibility checks before pagination and load optional media and counters only for the displayed records. Match returned previews to the permitted plugin, type and ID. Treat unknown index counts separately from zero when deciding whether to rebuild.
- For shared frontend changes, run `bun run build:plugins` and `bun run build` from the root. Compare static imports and gzip bytes for the shared entry and affected routes, counting each chunk once. A route that already needs a dependency can hide its accidental addition to every page.
- For framework Worker changes, check packaging in a Cloudflare starter with a Wrangler dry run. The demo deploys on Bun. Measure cold and warm SSR CPU separately for equivalent guest and signed-in requests. Label local timings separately from production Worker measurements.

### Loading and error states

- Navigation feedback is only the top `NavigationProgress` mounted by `VitNodeRootProviders`; the router runs `defaultPendingMs: Infinity`, so never add `pendingMs`, page spinners, or timer-driven progress. A route's `pendingComponent` is a suspense fallback, not navigation feedback.
- Sections loading data get a local skeleton shaped like the result (`@vitnode/core/tanstack/pending`: `FeedPendingSkeleton`, `TablePendingSkeleton`, `FormFieldsPendingSkeleton`, …, or `Skeleton`). Prefer skeletons over `<Loader />`. Branch on `isPending`, never `isFetching`; use `placeholderData: keepPreviousData` for search/filter/page-keyed queries with `aria-busy={isFetching}`.
- Actions use `<Button isLoading>` (AutoForm/ConfirmAction already do); disable conflicting siblings; no page overlays.
- First-load failure → `Empty` from `@vitnode/core/components/ui/empty` with `role="alert"`, a specific icon, `load_error.title`/`desc` keys, and an in-place retry (`query.refetch()`, `isLoading`); no retry for `403`. On revoked access remove protected data immediately. A transient refetch failure over authorized data → `Alert variant="warning"` above the content. A field whose options failed → inline `role="alert"` in the field.

### Product design and UX

Use [the short UX skill](.agents/skills/ux/SKILL.md) for a focused pass. Try `$ux cut` to remove repetition, `$ux group` to bring related choices together, `$ux reveal` for dependencies, `$ux focus` to lead with the main task, `$ux path` to remove detours or `$ux compare` to measure a change. Append the target view or task.

- **Plan** with [vitnode-ux-design](.agents/skills/vitnode-ux-design/SKILL.md) before adding a view or extending a workflow. Identify the role, entry point, main task, evidence needed and visible outcome. Inspect two comparable screens when available. Prefer an existing workflow and shared components. Verify specialized components exist on this branch before using them. Explain any missing capability before building a local substitute.
- **Compose** using [Page patterns](docs/ui/ux-principles.mdx), the [layout guide](docs/ui/layout-patterns.mdx) and [control selection](docs/ui/component-selection.mdx). Choose by task and data. Align comparisons, constrain reading and form widths, and give operational views room. Place one prominent action per task area beside the information it affects. Keep frequent actions visible, occasional ones in contextual menus and destructive ones separate.
- **Settings and forms:** follow [settings](docs/ui/settings-patterns.mdx) and [form patterns](docs/ui/form-patterns.mdx). Never append a field just because the schema gained a property. Revisit the whole screen. Group by intent and frequency. Use headings for short groups and tabs or destinations for independent tasks. Lead with useful defaults. Keep the main path short, reveal dependencies beside their parent and keep advanced options discoverable. Keep essential consequences visible. Hidden AutoForm values still submit. Validate and normalize inactive values so they cannot block saving or take effect silently.
- **Protect the journey:** follow [interaction patterns](docs/ui/interaction-patterns.mdx). Preserve drafts, warn about unsaved edits, make save scope explicit and recover from errors in place. Restore list state, scroll and focus on return. Offer bulk actions for repetitive work and undo when safe. Avoid stacked dialogs and redundant confirmations.
- **Simplify** with [vitnode-ux-simplify](.agents/skills/vitnode-ux-simplify/SKILL.md) after composing the whole view. Use alignment, spacing and headings first. Remove duplicated information, decorative metrics, redundant badges, unnecessary cards and extra navigation. Keep information needed to decide, recover or understand the state.
- **Verify** meaningful changes with [vitnode-ux-review](.agents/skills/vitnode-ux-review/SKILL.md) and the [review scenarios](docs/ui/ux-review.mdx). Complete the primary task and its return path on phone and desktop. Exercise relevant failures, permissions, data extremes, languages, themes and keyboard use. Report what you observed and any untested states. Code inspection alone cannot establish visual quality.

### UI rules

- For single-task pages and dialogs (auth, confirmations, access and system states), use `<Card variant="secondary">`. Center the icon or illustration, title and short description together in `CardPanel`. For SSO, show the configured provider logo above the title throughout the flow, with the provider initial as a fallback. Keep fields, options and long text start-aligned. Put secondary actions such as Back, Cancel and recovery in `CardFooter`. Use `ConfirmActionAlertDialog` for standard confirmations, `AlertDialogContent` with its `footer` for custom alerts, or `<DialogContent framed>` with one secondary Card for stepped forms. Preserve accessible dialog titles, focus restoration and reduced motion. Match loading skeletons to the finished layout. Keep dashboards, tables and full editors start-aligned.
- Mobile-first. Semantic tokens (`bg-background`, `text-foreground`); 3–5 colors, no prominent purple/violet; overriding a background means overriding its text color.
- Never change the primary colors: don't edit `--primary`/`--primary-foreground`, and don't add variants or text-only tokens (like a `--primary-text` for dark mode) that change how `text-primary`, `bg-primary` or `var(--primary)` look.
- Use named imports from `@phosphor-icons/react/ssr` for static icons and set `weight="duotone"` in JSX, except line-only icons (open strokes with no closed shape: `FunnelSimple`, `List`, `Plus`, `X`, `Check`, carets, arrows, text formatting), whose duotone paints a box behind the lines: leave them regular, and wrap one passed to a component that renders duotone (icon maps, `icon` props) with `lineIcon` from `@vitnode/core/lib/line-icon` at module level. Mark decorative icons `aria-hidden`. Use `import type { Icon as PhosphorIcon } from '@phosphor-icons/react'` for the component type. Render names from the picker with `DynamicIcon`.
- Use an icon before an action label when it clarifies the action or helps scanning. Plain labels work for obvious actions. Keep Cancel and dismiss text-only. Text links underline on hover (`underline-offset-4 hover:underline`).
- A button that stays on screen and switches state (Follow/Following, Pin/Unpin, Publish/Unpublish, Show/Hide) animates the change with `ActionSwapIcon` + `ActionSwapText` from `@vitnode/core/components/ui/action-swap` (keyed by a `value` naming the state), never a bare `{on ? <A /> : <B />}` swap; `ActionSwapButton` for local toggles. Not for buttons that close or leave, rotating chevrons, or `CopyButton`.
- When a numerical change needs attention, animate it with `SlidingNumber` from `@vitnode/core/components/ui/sliding-number`; pass an `Intl.NumberFormat` as `formatter` for grouping, currency or units. Never hand-roll a count-up (`requestAnimationFrame`, timers, `textContent` writes, CSS counters) or animate incidental numbers. `Counter` already uses it.
- Tailwind scale only (no `p-[16px]`); spacing with `gap-*`, never `space-*`, never mixing margin/padding with gap on one element; avoid floats/absolute positioning. Body text `leading-relaxed`, ≥14px; `text-balance`/`text-pretty` on headings.
- Any screen, dialog or table must work from a 320px phone to a wide desktop, and in short windows. Use the `responsive-strategy` skill when you build or change layout: content decides the breakpoints, footer buttons of a dialog stay on one line when they fit, and nothing scrolls the page sideways.
- Every page below a top-level section has a visible back link above its title, on phones and desktop: detail, create, edit, settings and nested list pages, plus their loading, empty and error states. Only the pages a main nav or tab bar item opens (home, `/forum`, an AdminCP section) go without.
  - Use `PageTitle`'s `back={{ href, label }}`. A page with its own header builds the same link: `ArrowLeftIcon` with `rtl:rotate-180`, then a label that names the destination ("Back to users"), and `data-page-transition="back"`.
  - It's a real link to the parent page, so it also works when someone lands there from a shared link. Never use a bare `history.back()`. Breadcrumbs don't replace it.
- On phones, a screen should feel like a native iOS app. Check these at phone width:
  - Touch targets are at least 44px (`pointer-coarse:`), press feedback is instant, and nothing depends on hover.
  - The main action is within thumb reach. Menus, filters and pickers open in a bottom `Drawer`, and long lists of settings are grouped rows, not side-by-side columns or wide tables.
  - Fixed and sticky bars clear the notch, the home indicator and the tab bar: `env(safe-area-inset-*)` plus `var(--mobile-nav-offset, 0px)` at the bottom. Use `dvh`, never `vh`, for full-height layouts, and `overscroll-contain` on scrolling panels inside overlays.
  - Going back returns people to the same scroll position, filters and tab, so keep shareable filters and the tab in the URL. Restore scroll and transient selection locally. Keep sensitive queries out of shared URLs. Leave the screen edges free for the system's back swipe: no carousel or drag gesture may start there.
  - Inputs use text of at least 16px, so iOS doesn't zoom, with the matching `type`, `inputMode`, `autoComplete` and `enterKeyHint`. The keyboard never covers the focused field or its save button.
- Content must not jump (deep check, see “How to work”): on a slow load, when data arrives, and after actions (save, pin, follow, toggles, labels that change). If anything moves that the user didn't move right then, fix it with the `emil-fix-layout-shift` skill: reserve the final size up front, never hide, fade or delay content to mask it.
- Use motion when it helps people follow a change of position or state. For these transitions, work with the `emil-animations` skill so nothing jumps: open and close its space (`grid-rows-[0fr]`→`[1fr]`) instead of popping it in, move reordered items from their old place (FLIP), and keep leaving content on screen until it has folded away. Use `transform` and `opacity`, 150–300 ms, ease-out to enter, ease-in-out to move, exits faster than enters. No motion on page load or for keyboard navigation, and an opacity-only path for reduced motion. In the deep check, go through it frame by frame. Make sure that content on screen never shows through the content passing over it.
- Use view transitions more: every route change should move like one product. Use the `page-transitions` skill when you add a page, a layout, a tab bar or a list that opens a detail page. The runtime in `packages/vitnode/src/tanstack/view-transitions` picks the motion by itself (forward, back, tab or fade); your part is to mark the page:
  - A list row and its detail page share the title, and the cover or avatar when both show it: `sharedItemPart(path, "title")` in the row, `sharedPagePart("title")` on the page. At most three small parts, on an element that hugs its text or image, never on a whole card.
  - A layout with its own title, tabs or side nav wraps its children in `PageRegion`, so only the panel moves.
  - A link that goes up but not to a parent path ("All articles", a category badge) gets `data-page-transition="back"`; a menu of unrelated sections gets `"fade"`. Tabs that change the route are links with `role="tab"`.
  - A bar that is fixed or sticky over the page from outside the region gets `data-page-chrome="unique-name"`.
  - Never write a `view-transition-name` in a list or call `document.startViewTransition` for navigation. Warm the data in the route's loader: a page that isn't ready within 100 ms and shares no part with the clicked item fades instead of sliding.

### Social media covers

- Always include a PNG rendered at **4× the original width and height**. The current covers are 6000×2000 (3:1) and 6336×1584 (4:1). Render from the source artwork and capture app previews at their final pixel size or larger to avoid upscaling.

### UI writing

- Buttons are the verb and the thing ("Create role", "Save changes"), never "Submit", "OK" or "Yes". Sentence case everywhere, numerals, contractions, typographic ’ “ ” and …, no "please".
- Every `ConfirmActionAlertDialog` gets a `title` that names the action and the thing ("Delete “{name}”?"), a `description` with what goes with it, and a `textSubmit` that repeats the verb. Never "Are you sure?".
- Errors say what happened and how to fix it in at most two sentences. Never "Something went wrong", "Invalid …", a status code or `error.message` on screen.
- Toasts lead with the thing and a past-tense verb ("Role deleted"), and the description says which one.
- People with an account are members and the site is run by administrators and moderators. The panels are AdminCP and ModCP.
- Change the English and the Polish text together when the meaning changes. Update docs that quote a label you renamed.

### Motion reviews

Restore the three project motion skills from `skills-lock.json` with `npx --yes skills@1.12.2 install --frozen-lockfile -a codex claude-code`. Run these prompts in the coding agent from the repository root.

- `transitions review` uses `transitions-dev` to match interactions to patterns and `transitions-polish` to check duration, easing, travel, scale and blur. Use `transitions refine` for timing and token suggestions.
- `transitions ds audit` uses `transitions-ds` to check component states, keyboard focus, interrupted transitions and reduced motion. Trace shared classes and Base UI state attributes before reporting missing motion.
- Keep reviews read-only. Follow [VitNode’s motion rules](docs/ui/motion.mdx) for timings and `ease-fluid`. For a frontend audit, include the app, shared components, plugin UIs and project templates. Skip API code, generated files and test fixtures.

The `responsive-strategy` and `page-transitions` skills are separate from this lockfile. With `page-transitions` installed, check route motion with `node .agents/skills/page-transitions/scripts/check-page-transitions.mjs <dir>`.

### Docs and JSDoc

- Use the `vitnode-docs` skill for MDX docs in `docs`. Docs call APIs with `fetcher`, never raw `fetch`. Never end a page with a "Next step" section — use `## Related`. Install commands go in bun/pnpm/npm `<Tabs>`.
- Developer-facing exports of `@vitnode/core` and plugins need concise English JSDoc on the declaration (purpose, real constraints/runtime/`@throws`, per-property config docs, `@example` for major entry points). Update it in the same change as the behavior.

### Pull requests

- Target `canary` and prefix the PR title with a Conventional Commits type (`feat:`, `fix:`, `refactor:`, `perf:`, `docs:`, `style:`, `test:`, `chore:`, etc., with optional scope like `feat(forum): ...`) — enforced by `.github/workflows/lint-pr.yml` and used for auto-labeling.
- Every PR your agents open should include:
  - Overview
  - Before/after screenshots of the affected views and states, attached to the PR description (write "No visual changes" when there are none)
  - Risk level
  - Security audit
  - Performance audit

## Testing

- Write regression tests in a separate session after a feature works, not while building it.
- File name selects the environment: `*.test.ts` → node (`unit`, `isolate: false`), `*.test.tsx` → happy-dom (`dom`). No `// @vitest-environment` pragmas. Tests asserting process-wide state go in the `ISOLATED` list, real builds/child processes in `INTEGRATION`, in the package's `vitest.config.ts`.
- No tests against a real database or any other running service (no `*.postgres.test.ts`): `bun run test` must pass with nothing started, which is also what lets Turborepo cache `test` and `lint`. Cover queries through the `c.set("db", fake)` seam or `@/tests/memory-db`.
- Avoid `vi.mock`; use seams: `c.set("db" | "cache" | "admin" | "events", fake)`, `vi.stubGlobal`, `vi.spyOn`, props/providers. Staff permissions: `grantStaffPermissions` from `@/tests/staff-permissions` on `createTestCache()` from `@/tests/cache` — never mock `check-staff-permission`; assert `200`/`403`. `use-intl` is mocked globally in `packages/vitnode/src/tests/setup.ts` (`t("key")` → `namespace.key`); assert on keys.
- Test a rule once, in the layer that owns it; search for an existing test before adding one; prefer pure-function tests over renders; collapse near-duplicates into `it.each`. Content Engine route permissions belong in `content/server/permission-matrix.test.ts`. Use fake timers, never real delays.
- Don't test: wiring an existing mechanism somewhere new, Drizzle schemas/SQL, static config/constants/query keys/`staticData`, third-party or thin wrapper behavior, source text (`readFileSync` + `toContain`), locale JSON contents, CSS classes. Keep security tests (cookie scoping, auth ceremonies, timing-safe paths, open-redirect guards, per-route `403`s) even when they look redundant.
