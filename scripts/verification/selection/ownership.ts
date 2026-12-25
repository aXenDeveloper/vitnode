/**
 * Who owns which path. A changed path adds every matching rule's effect to the
 * plan; a path no rule owns widens the plan to everything a pull request can
 * run. Add a rule when a feature gets its own folder: forgetting one costs
 * time, never coverage.
 */
import type { Area } from "../../../e2e/catalog.ts";
import type { ProfileName } from "../profiles.ts";

/** Everything a pull request can run, for a path without a clear owner. */
export const BROAD = "all";

export interface Effect {
  areas?: readonly Area[] | typeof BROAD;
  /** Clean installs of these profiles, besides the one the journeys use. */
  installs?: readonly ProfileName[];
  /** Runs nothing by itself. A pull request with only prose skips the rest. */
  prose?: true;
  /** The short in-place upgrade. */
  upgrade?: true;
}

export interface Rule {
  effect: Effect;
  id: string;
  matches: (path: string) => boolean;
  reason: string;
  /** No other rule looks at a path this one matches. */
  sole?: true;
}

const under =
  (...folders: string[]) =>
  (path: string): boolean =>
    folders.some(folder => path === folder || path.startsWith(`${folder}/`));

const named =
  (...names: string[]) =>
  (path: string): boolean =>
    names.includes(path.slice(path.lastIndexOf("/") + 1));

const any =
  (...matchers: Rule["matches"][]) =>
  (path: string): boolean =>
    matchers.some(matches => matches(path));

const API = "packages/api/src";
const CORE = "packages/vitnode/src";
const ADMIN = `${CORE}/views/admin/views/core`;

/** Whole words of a path below a package: `user` never matches `browser`. */
const mentions =
  (...words: string[]) =>
  (path: string): boolean =>
    under(API, CORE)(path) &&
    path
      .slice(path.indexOf("/src/") + 5)
      .split(/[/.\-_]/)
      .some(word => words.includes(word));

/**
 * Prose nobody executes, compiles or ships: a README inside a package goes into
 * its tarball and MDX is compiled, so neither is here.
 */
export const isProse = (path: string): boolean =>
  /^(?:AGENTS|DESIGN|LICENSE|README)\.md$/.test(path) ||
  /^\.github\/(?:ISSUE_TEMPLATE\/[^/]+|[A-Za-z_]+)\.(?:md|yml)$/.test(path) ||
  /^(?:docs|security|assets)\/.+\.(?:md|png|jpg|webp|svg)$/.test(path) ||
  /^scripts\/[^/]+\.md$/.test(path);

export const RULES: readonly Rule[] = [
  {
    effect: { prose: true },
    id: "prose",
    matches: isProse,
    reason: "documentation that nothing executes or ships",
    sole: true,
  },
  {
    effect: {},
    id: "unit-tests",
    matches: any(
      path => /\.test\.tsx?$/.test(path),
      path =>
        under("packages", "plugins")(path) && path.includes("/src/tests/"),
      named("vitest.config.ts"),
    ),
    reason: "unit tests, which the Test job runs",
    sole: true,
  },
  {
    effect: { areas: ["blog"] },
    id: "blog",
    matches: under("plugins/blog"),
    reason: "the Blog plugin",
  },
  {
    effect: { areas: ["forum", "moderation"] },
    id: "forum",
    matches: under("plugins/forum"),
    reason: "the Forum plugin",
  },
  {
    effect: {
      areas: ["blog", "forum", "search", "moderation", "files"],
    },
    id: "content-engine",
    matches: any(
      under(
        `${API}/content`,
        `${API}/modules/content`,
        `${API}/page-cache`,
        `${CORE}/content`,
        `${CORE}/page-cache`,
        `${CORE}/tanstack/content`,
        `${CORE}/tanstack/comments`,
        `${CORE}/tanstack/page-cache`,
        `${CORE}/views/admin/views/content`,
        `${CORE}/views/admin/views/containers`,
      ),
      mentions("reactions", "tags"),
    ),
    reason: "Blog and Forum are both built on the Content Engine",
  },
  {
    effect: {
      areas: ["accounts", "admin", "files", "forum", "moderation", "search"],
    },
    id: "access",
    matches: any(
      under(
        `${API}/middlewares`,
        `${API}/modules/users`,
        `${API}/modules/admin/users`,
        `${API}/modules/admin/roles`,
        `${API}/modules/admin/staff`,
        `${API}/modules/roles`,
        `${API}/models/user`,
        `${API}/content/access`,
        `${CORE}/views/auth`,
        `${CORE}/views/admin/sign-in`,
        `${CORE}/views/admin/views/access`,
        `${ADMIN}/staff`,
        `${ADMIN}/users`,
        `${CORE}/tanstack/auth`,
      ),
      mentions(
        "session",
        "sessions",
        "permission",
        "permissions",
        "role",
        "roles",
        "mfa",
        "passkey",
        "passkeys",
        "password",
        "sso",
        "device",
        "devices",
        "staff",
        "auth",
      ),
    ),
    reason: "sign-in, sessions, roles or permissions",
  },
  {
    effect: { areas: ["accounts"] },
    id: "profiles",
    matches: mentions("profile"),
    reason: "member profiles",
  },
  {
    effect: { areas: ["ui", "admin", "blog", "forum"] },
    id: "shared-ui",
    matches: any(
      under(
        `${CORE}/components`,
        `${CORE}/editor`,
        `${CORE}/blocks`,
        `${CORE}/hooks`,
        `${CORE}/views/layouts`,
        `${CORE}/views/admin/layouts`,
        `${CORE}/tanstack/layout`,
        `${CORE}/tanstack/view-transitions`,
        `${CORE}/tanstack/widgets`,
      ),
      path => under(CORE)(path) && path.endsWith(".css"),
      path => under(API, CORE, "plugins")(path) && path.includes("/locales/"),
    ),
    reason: "components, layout, styles or text used across the site",
  },
  {
    effect: { areas: ["admin", "ui"] },
    id: "admincp",
    matches: any(
      under(
        `${API}/modules/admin`,
        `${API}/modules/site`,
        `${API}/modules/pages`,
        `${CORE}/views/admin`,
        `${CORE}/pages/admin`,
        `${CORE}/tanstack/admin`,
        `${CORE}/tanstack/site-navigation`,
        `${CORE}/tanstack/site-settings`,
        `${CORE}/tanstack/site-status`,
      ),
      mentions("navigation"),
    ),
    reason: "the AdminCP or what it configures",
  },
  {
    effect: { areas: ["notifications", "background", "accounts"] },
    id: "delivery",
    matches: any(
      under(
        `${API}/emails`,
        `${API}/ws`,
        `${API}/events`,
        `${CORE}/ws`,
        `${CORE}/push`,
        `${CORE}/tanstack/realtime`,
        "packages/node-cron",
        "packages/nodemailer",
        "packages/resend",
      ),
      mentions(
        "notification",
        "notifications",
        "queue",
        "cron",
        "email",
        "realtime",
        "follow",
        "mentions",
      ),
    ),
    reason: "email, live updates, notifications or background work",
  },
  {
    effect: { areas: ["moderation", "accounts"] },
    id: "moderation",
    matches: mentions(
      "moderation",
      "moderators",
      "modcp",
      "warnings",
      "report",
      "reports",
      "approvals",
      "holds",
      "spam",
      "filters",
    ),
    reason: "reports, approvals or sanctions",
  },
  {
    effect: { areas: ["search"] },
    id: "search",
    matches: any(mentions("search"), under("packages/elasticsearch")),
    reason: "search",
  },
  {
    effect: { areas: ["files"] },
    id: "files",
    matches: any(
      mentions("files", "file", "uploads", "upload", "storage", "images"),
      under("packages/s3", "packages/supabase-storage"),
    ),
    reason: "uploads and storage",
  },
  {
    effect: { areas: ["legal", "accounts"] },
    id: "legal",
    matches: mentions("legal", "terms"),
    reason: "legal documents and their acceptance",
  },
  {
    effect: { areas: ["payments"] },
    id: "payments",
    matches: any(mentions("payments"), under("packages/stripe")),
    reason: "payments",
  },
  {
    effect: { installs: ["bun-core"], upgrade: true },
    id: "scaffold",
    matches: under("packages/create-vitnode-app"),
    reason: "what a new project starts from",
  },
  {
    effect: { areas: BROAD, installs: ["bun-core"], upgrade: true },
    id: "schema",
    matches: any(
      path => under("packages", "plugins")(path) && path.includes("/database/"),
      path =>
        under("plugins")(path) &&
        (path.includes("/src/content/") ||
          named("content.ts", "config.api.ts", "config.tsx")(path)),
      under(
        "packages/api/scripts",
        "packages/vitnode/src/framework",
        `${API}/framework`,
        "packages/config",
      ),
      named("drizzle.config.ts"),
    ),
    reason: "the schema, the CLI or how a project registers plugins",
  },
  {
    effect: { areas: BROAD, installs: ["bun-core"], upgrade: true },
    id: "packaging",
    matches: any(
      named("package.json", "bun.lock", "bunfig.toml", "tsdown.config.ts"),
      under("scripts/publish", "scripts/bump-version"),
      path =>
        under("packages", "plugins")(path) &&
        /\/tsconfig[^/]*\.json$/.test(path),
    ),
    reason: "dependencies or what ends up in a package",
  },
  {
    effect: { areas: BROAD, installs: ["bun-core"], upgrade: true },
    id: "verification",
    matches: any(
      under("scripts/verification", ".github/workflows", ".github/actions"),
      path => under("e2e")(path) && !path.startsWith("e2e/journeys/"),
      named("turbo.json"),
    ),
    reason: "the checks themselves",
  },
  {
    effect: {},
    id: "journey",
    matches: path => /^e2e\/journeys\/[a-z0-9]+-\d+\.journey\.ts$/.test(path),
    reason: "a journey's own spec",
  },
  {
    effect: {},
    id: "this-site",
    matches: any(
      under("apps", "scripts/demo", "docker", ".agents", ".vscode"),
      named("oxlint.config.ts", "oxfmt.config.mts"),
      path =>
        /^(?:knip\.jsonc|doctor\.config\.json|ux-writing\.json|\.gitignore)$/.test(
          path,
        ),
      path => /^scripts\/(?:bench|dev)[^/]*\.mjs$/.test(path),
    ),
    reason: "not in any package a customer installs; other jobs check it",
  },
];
