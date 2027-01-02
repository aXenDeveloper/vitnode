import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

import type { SiteAccount } from "../check/accounts";
import type { DeadLink, PageLink } from "../check/links";
import type { Below, Plan, PlannedPage, Role, Roles } from "../check/plan";
import type { PageReport } from "../check/report";
import type { RunningServer } from "../check/server";
import type { Session } from "../check/session";
import type { Visit } from "../check/visit";
import type { VisitorPaths } from "../check/visitors";
import type { CommandContext, OutputOptions } from "../context";
import type { Project } from "../project/project";

import { findAccount, findSampleAccounts, SITE_FILE } from "../check/accounts";
import { findApiProject } from "../check/api-project";
import { Browser } from "../check/browser";
import { planSheet, renderSheet, sheetHtml } from "../check/contact-sheet";
import { isLocalUrl, localOrigin, readEnvFile } from "../check/environment";
import { findFeaturePages } from "../check/feature-pages";
import { findBrowsers } from "../check/find-browser";
import { readGoodLinks, writeGoodLinks } from "../check/link-cache";
import {
  findDeadLinks,
  inParallel,
  internalLinks,
  linksInHtml,
  requestPage,
  sampleLinks,
} from "../check/links";
import {
  featureAbove,
  featureOf,
  isAdminPath,
  listFeatures,
  MAX_CELLS,
  MAX_PAGES,
  pickCells,
  planPaths,
  planSite,
} from "../check/plan";
import { findPluginPages } from "../check/plugin-pages";
import {
  isVitNodeApi,
  waitForRateLimit,
  wasLimited,
} from "../check/rate-limit";
import { pageTitle, renderPages, reportPage } from "../check/report";
import { prepareSchema } from "../check/schema";
import {
  checkFolder,
  ensureServer,
  logFile,
  stopServer,
  stopStarted,
} from "../check/server";
import { closeSessions, openSession } from "../check/session";
import { readShownPages, writeShownPages } from "../check/shown-pages";
import { openTemporaryMember } from "../check/temporary-member";
import { prepareTrial, renderTrial } from "../check/trial";
import { visitPage } from "../check/visit";
import { ConfigError, errorMessage, EXIT_CODE, UserError } from "../errors";
import { prepareFeaturePackages } from "../feature/packages";
import { findStartingAuthors } from "../feature/starting-authors";
import { waitForShutdownSignal } from "../project/processes";
import { detectProject } from "../project/project";
import { plural, toDisplayPath } from "../ui/format";
import { parsePort } from "./start";

export interface CheckOptions extends OutputOptions {
  allowRemoteDatabase?: boolean;
  /** Leaves the app running that the check started. */
  keep?: boolean;
  port?: string;
  stop?: boolean;
  /** Trying is part of a check; `true` when somebody asked for it by name. */
  try?: boolean;
  visitors: readonly VisitorPaths[];
}

/** Somebody who opens pages: a guest, or a signed-in account. */
interface Visitor {
  account: null | SiteAccount;
  /** Only for a visitor the check chose itself. */
  role?: Role;
  paths: string[];
  session: null | Session;
}

const DEFAULT_PORT = 3000;
/** Pages open at once: a page is mostly CPU work, also for the server. */
const PARALLEL_VISITS = 4;

/** `forum` and a full local address mean `/forum`. */
export const normalizePaths = (
  paths: readonly string[],
  origin: URL,
): string[] => {
  const normalized = (paths.length === 0 ? ["/"] : paths).map(path => {
    const url = /^https?:\/\//.test(path)
      ? URL.parse(path)
      : URL.parse(`/${path.replace(/^\/+/, "")}`, origin);
    if (url?.origin !== origin.origin) {
      throw new UserError(`${path} is not a page of this app.`, {
        hint: `Pass paths such as /forum. The app runs at ${origin.origin}.`,
      });
    }

    return `${url.pathname}${url.search}`;
  });

  return [...new Set(normalized)];
};

/** A page without a browser: its status and links only. */
const fetchPage = async (
  path: string,
  origin: URL,
  cookie: string,
): Promise<Visit> => {
  const visit: Visit = {
    brokenImages: [],
    consoleErrors: [],
    device: "desktop",
    facts: null,
    failedRequests: [],
    loadError: null,
    pageErrors: [],
    path,
    screenshot: null,
    status: null,
  };
  try {
    const { response, url } = await requestPage(path, origin, cookie);
    const html = await response.text();

    return {
      ...visit,
      facts: {
        buttons: [],
        height: 0,
        links: linksInHtml(html),
        overflow: null,
        url: url.href,
      },
      status: response.status,
    };
  } catch (error) {
    return { ...visit, loadError: errorMessage(error) };
  }
};

/** Requests the links not followed lately, and resolves with the dead ones. */
const followLinks = async ({
  api,
  cacheFile,
  cacheKey,
  cookie,
  links,
  origin,
}: {
  api: URL;
  cacheFile: string;
  /** `null` when nothing says that it is the same server as last time. */
  cacheKey: null | string;
  cookie: string;
  links: ReadonlyMap<string, { from: string[]; text: string }>;
  origin: URL;
}): Promise<DeadLink[]> => {
  const good = readGoodLinks(cacheFile, cacheKey ?? "");
  const targets = sampleLinks([...links]).filter(
    ([path]) => cacheKey === null || !good.paths.has(path),
  );
  let dead = await findDeadLinks(targets, origin, cookie);
  const broken = new Set(
    dead.filter(({ status }) => status >= 500).map(({ path }) => path),
  );
  if (broken.size > 0 && (await waitForRateLimit(api, cookie))) {
    dead = [
      ...dead.filter(({ path }) => !broken.has(path)),
      ...(await findDeadLinks(
        targets.filter(([path]) => broken.has(path)),
        origin,
        cookie,
      )),
    ];
  }
  if (cacheKey !== null) {
    const bad = new Set(dead.map(({ path }) => path));
    writeGoodLinks(cacheFile, {
      checkedAt: good.checkedAt,
      key: cacheKey,
      paths: [
        ...good.paths,
        ...targets.map(([path]) => path).filter(path => !bad.has(path)),
      ],
    });
  }

  return dead;
};

/** The first installed browser that starts, or why none does. */
const launchBrowser = async ({
  env,
  platform,
}: CommandContext): Promise<Browser | string> => {
  const found = findBrowsers(env, platform);
  let reason =
    "no Chrome, Chromium or Edge found. Install one or set CHROME_PATH";
  for (const executable of found.slice(0, 3)) {
    try {
      return await Browser.launch(executable, env);
    } catch (error) {
      reason = `${executable} does not start: ${errorMessage(error)}`;
    }
  }

  return reason;
};

/** The pages of every visitor, each account once. */
const planNamed = (
  context: CommandContext,
  project: Project,
  visitors: readonly VisitorPaths[],
  origin: URL,
): Visitor[] => {
  const planned = new Map<string, Visitor>();
  for (const { paths, who } of visitors) {
    const account = who === null ? null : readAccount(context, project, who);
    const key = account?.email ?? "";
    planned.set(key, {
      account,
      paths: normalizePaths(
        [...(planned.get(key)?.paths ?? []), ...paths],
        origin,
      ),
      session: null,
    });
  }
  const plan = [...planned.values()];
  assertFewPages(plan.reduce((sum, { paths }) => sum + paths.length, 0));

  return plan;
};

const assertFewPages = (count: number): void => {
  if (count > MAX_PAGES) {
    throw new UserError(
      `Check at most ${String(MAX_PAGES)} pages at once, so the screenshots stay readable.`,
    );
  }
};

type Samples = ReturnType<typeof findSampleAccounts>;

/** The accounts for a check that names none. Without a local API, nobody. */
const readSamples = async (
  { env }: CommandContext,
  { root }: Project,
  api: URL,
): Promise<Samples> => {
  const file = join(root, SITE_FILE);
  if (!existsSync(file) || !isLocalUrl(api)) {
    return { admin: null, member: null };
  }

  return findSampleAccounts(
    readFileSync(file, "utf8"),
    env,
    await findStartingAuthors(root),
  );
};

const rolesOf = ({ admin, member }: Samples): Roles => ({
  admin: admin !== null,
  member: member !== null,
});

/** The planned pages by who opens them, guests first. */
const assignPages = (
  pages: readonly PlannedPage[],
  samples: Samples,
): Visitor[] =>
  (["guest", "member", "admin"] as const).flatMap(role => {
    const paths = [
      ...new Set(pages.filter(({ as }) => as === role).map(({ path }) => path)),
    ];

    return paths.length === 0
      ? []
      : [
          {
            account: role === "guest" ? null : samples[role],
            paths,
            role,
            session: null,
          },
        ];
  });

const cookieOf = ({ session }: Visitor): string => session?.jar.header ?? "";

const describeServer = (
  server: RunningServer,
  origin: URL,
  { seconds, stays }: { seconds: string; stays: boolean },
): string => {
  const pid =
    server.pid === undefined || !stays ? "" : `, pid ${String(server.pid)}`;
  const how = `with ${server.command ?? "vitnode start"} as from a new terminal in ${seconds}s`;
  switch (server.state) {
    case "foreign":
      return `${origin.origin} (was already running)`;
    case "kept":
      return `${origin.origin} (still running${pid})`;
    case "restarted":
      return `${origin.origin} (restarted ${how}, ${server.staleFile ?? "sources"} changed${pid})`;
    case "started":
      return `${origin.origin} (started ${how}${pid})`;
  }
};

const readAccount = (
  { env }: CommandContext,
  { root }: Project,
  who: string,
): SiteAccount => {
  const file = join(root, SITE_FILE);
  if (!existsSync(file)) {
    throw new UserError(
      `--as reads the password from ${SITE_FILE}, which is not here.`,
      {
        hint: "Write one with vitnode setup --example.",
      },
    );
  }

  return findAccount(readFileSync(file, "utf8"), who, env);
};

const SESSIONS_FILE = "sessions.json";
const SHOWN_FILE = "shown.json";

const readAddress = ({ env }: CommandContext, options: CheckOptions) => {
  const port = parsePort(options.port ?? env.PORT, DEFAULT_PORT);
  const origin = localOrigin(env.VITNODE_WEB_URL, port);
  const api = new URL(env.VITNODE_API_URL ?? origin.origin);

  return {
    api,
    origin,
    port,
    /** What the API takes forms from: itself, or the configured web app. */
    webOrigin:
      api.origin === origin.origin
        ? origin.origin
        : new URL(env.VITNODE_WEB_URL ?? origin).origin,
  };
};

const stop = async (
  context: CommandContext,
  { root }: Project,
  options: CheckOptions,
): Promise<number> => {
  const { platform, ui } = context;
  const { api, webOrigin } = readAddress(context, options);
  if (isLocalUrl(api)) {
    await closeSessions(join(checkFolder(root), SESSIONS_FILE), {
      api,
      origin: webOrigin,
    }).catch(() => undefined);
  }
  const stopped =
    (await stopServer(root, platform)) ?? (await stopStarted(root, platform));
  ui.line(
    stopped === null
      ? "This app is not running."
      : `Stopped the server on port ${String(stopped.port)} (pid ${String(stopped.pid)}).`,
  );

  return EXIT_CODE.ok;
};

interface SignInAddress {
  api: URL;
  file: string;
  /** What the API takes forms from. */
  origin: string;
  ui: CommandContext["ui"];
}

/**
 * Opens a session for every account, and resolves with who opens the pages. An
 * account somebody named has to work. Without one the check chose itself, its
 * pages are opened as a guest, and the AdminCP is left out.
 */
const signIn = async (
  visitors: readonly Visitor[],
  { ui, ...address }: SignInAddress,
): Promise<Visitor[]> => {
  const refused: Visitor[] = [];
  for (const visitor of visitors) {
    const { account, paths, role } = visitor;
    if (account === null) continue;
    const wantsAdmin = paths.some(isAdminPath);
    try {
      visitor.session = await openSession({ ...address, account, wantsAdmin });
    } catch (error) {
      if (role === undefined) throw error;
      refused.push(visitor);
      ui.line(`Not signed in as ${account.name}: ${errorMessage(error)}`);
      continue;
    }
    const isRefusedByAdmin = wantsAdmin && !visitor.session.admin;
    if (role === undefined || isRefusedByAdmin) {
      ui.line(
        `Signed in as ${account.email}${visitor.session.admin ? ", also in the AdminCP" : isRefusedByAdmin ? ". The AdminCP refuses this account" : ""}`,
      );
    }
  }

  const present = visitors.filter(visitor => !refused.includes(visitor));
  const opened = new Set(present.flatMap(({ paths }) => paths));
  const left = refused
    .flatMap(({ paths }) => paths)
    .filter(path => !isAdminPath(path) && !opened.has(path));
  if (left.length === 0) return present;
  const guest = present.find(({ account }) => account === null);

  return [
    {
      account: null,
      paths: [...new Set([...(guest?.paths ?? []), ...left])],
      role: "guest",
      session: null,
    },
    ...present.filter(visitor => visitor !== guest),
  ];
};

/**
 * Signs in and plans who opens what. The pages below a feature are those it
 * links to, for a member where there is one, so they are looked up in between.
 */
const openPlanned = async (
  plan: (roles: Roles, below?: Below) => Plan,
  {
    features,
    pageOrigin,
    samples,
    ...address
  }: SignInAddress & {
    features: readonly string[];
    /** Where the pages are. */
    pageOrigin: URL;
    samples: Samples;
  },
): Promise<{ plan: Plan; visitors: Visitor[] }> => {
  const first = plan(rolesOf(samples));
  const signedIn = await signIn(assignPages(first.pages, samples), address);
  const sessionOf = (role: Role) =>
    signedIn.find(visitor => visitor.role === role)?.session ?? null;
  const member = sessionOf("member");
  const below = await findFeaturePages(
    features,
    pageOrigin,
    member?.jar.header ?? "",
  );
  if ([...below.values()].every(({ others, row }) => !row && !others.length)) {
    return { plan: first, visitors: signedIn };
  }

  const { left, pages } = plan(
    { admin: sessionOf("admin") !== null, member: member !== null },
    below,
  );
  const opened = pages.filter(
    ({ as, path }) => as === "admin" || !isAdminPath(path) || !samples.admin,
  );

  return {
    plan: { left, pages: opened },
    visitors: assignPages(opened, samples).map(visitor => ({
      ...visitor,
      session: visitor.role ? sessionOf(visitor.role) : null,
    })),
  };
};

/** One page as one visitor saw it. */
interface CheckedPage {
  report: PageReport;
  visitor: Visitor;
  visits: Visit[];
}

/** Whether a page of a feature may have a form for this visitor. */
const isFeaturePage = (root: string, path: string, visitor: Visitor): boolean =>
  visitor.session !== null && featureOf(root, path) !== null;

/** Opens every page, again when the API's rate limit spoiled the first round. */
const openPages = async ({
  api,
  browser,
  maxCells,
  order,
  origin,
  root,
  ui,
  visitors,
}: {
  api: URL;
  browser: Browser | string;
  /** How many pictures the sheet has room for. */
  maxCells: number;
  /** The plan, when the check made one: its order is the one to report in. */
  order: readonly PlannedPage[];
  origin: URL;
  root: string;
  ui: CommandContext["ui"];
  visitors: readonly Visitor[];
}): Promise<CheckedPage[]> => {
  const placeOf = ({ path, visitor }: { path: string; visitor: Visitor }) =>
    order.findIndex(page => page.as === visitor.role && page.path === path);
  const targets = visitors
    .flatMap(visitor =>
      visitor.paths.map(path => ({
        hasForm: isFeaturePage(root, path, visitor),
        path,
        visitor,
      })),
    )
    .toSorted((a, b) => placeOf(a) - placeOf(b));
  const { captureHeight } = planSheet(
    Math.min(
      maxCells,
      targets.length + targets.filter(({ hasForm }) => hasForm).length,
    ),
  );
  const contexts = new Map<Visitor, string>();

  const openInBrowser = async (running: Browser): Promise<Visit[][]> => {
    // Every round: a browser forgets session cookies with its last page.
    for (const visitor of visitors) {
      const context = contexts.get(visitor) ?? (await running.openContext());
      contexts.set(visitor, context);
      await running.send("Storage.setCookies", {
        browserContextId: context,
        cookies: (visitor.session?.jar.list() ?? []).map(
          ({ name, secure, value }) => ({
            httpOnly: true,
            name,
            path: "/",
            secure,
            url: origin.href,
            value,
          }),
        ),
      });
    }
    const visits = await inParallel(
      targets.flatMap(target =>
        (["desktop", "phone"] as const).map(device => ({ ...target, device })),
      ),
      PARALLEL_VISITS,
      async ({ device, hasForm, path, visitor }) =>
        visitPage(running, {
          admin: visitor.session?.admin ?? false,
          captureHeight,
          context: contexts.get(visitor) ?? "",
          device,
          hasForm,
          origin,
          path,
        }),
    );

    return targets.map((_, index) => visits.slice(index * 2, index * 2 + 2));
  };
  const open = async (): Promise<Visit[][]> =>
    typeof browser === "string"
      ? inParallel(targets, PARALLEL_VISITS, async ({ path, visitor }) => [
          await fetchPage(path, origin, cookieOf(visitor)),
        ])
      : openInBrowser(browser);

  let visits = await open();
  // A page rendered without its data looks broken when only the limit is used up.
  let waited = false;
  for (const visitor of visitors) {
    waited = (await waitForRateLimit(api, cookieOf(visitor))) || waited;
  }
  if (waited) {
    ui.line("Waited for the API's rate limit, then opened the pages again.");
  }
  if (waited || visits.flat().some(wasLimited)) visits = await open();

  return targets.map(({ path, visitor }, index) => ({
    report: reportPage(path, visits[index], {
      origins: [origin.origin, api.origin],
      signedIn: visitor.session !== null,
      ...(visitors.length > 1 ? { who: visitor.account?.name ?? "guest" } : {}),
    }),
    visitor,
    visits: visits[index],
  }));
};

/** Follows the links of all pages. One that several visitors see counts once. */
const checkLinks = async ({
  api,
  folder,
  origin,
  pages,
  pid,
  visitors,
}: {
  api: URL;
  folder: string;
  origin: URL;
  pages: readonly CheckedPage[];
  pid: number | undefined;
  visitors: readonly Visitor[];
}): Promise<DeadLink[]> => {
  const seen = new Set(pages.map(({ report }) => report.path));
  const perVisitor = visitors.map((visitor, index) => {
    const links = internalLinks(
      pages
        .filter(page => page.visitor === visitor)
        .flatMap(({ report, visits }) =>
          visits.flatMap(({ facts }): PageLink[] =>
            (facts?.links ?? []).map(link => ({ ...link, from: report.path })),
          ),
        ),
      origin,
      seen,
    );
    for (const path of links.keys()) seen.add(path);

    return { index, links, visitor };
  });
  const dead: DeadLink[] = [];
  for (const { index, links, visitor } of perVisitor) {
    dead.push(
      ...(await followLinks({
        api,
        cacheFile: join(folder, `links-${String(index)}.json`),
        cacheKey:
          pid === undefined
            ? null
            : `${String(pid)} ${visitor.account?.email ?? ""}`,
        cookie: cookieOf(visitor),
        links,
        origin,
      })),
    );
  }

  return dead;
};

/** What the pages look like as cells of the picture, in the order of the report. */
const cellsOf = (
  pages: readonly CheckedPage[],
  isPlanned: boolean,
  wasShown: (path: string) => boolean,
) => {
  const forms = new Set<string>();

  return pages.flatMap(({ report, visits }) => {
    const title = pageTitle(report);
    const opened = new Set(
      visits.flatMap(visit => (visit.forms ?? []).map(({ table }) => table)),
    );
    // The administrator's form is the member's, where both have one.
    const ownForms = [...opened].filter(
      table => !(isPlanned && forms.has(`${report.path} ${table}`)),
    );
    for (const table of ownForms) forms.add(`${report.path} ${table}`);

    return [
      {
        caption: `${title}  ${String(report.status ?? "")}${report.problems.length === 0 ? "" : `  ${plural(report.problems.length, "problem")}`}`,
        failed: report.problems.length > 0,
        isNew: !wasShown(report.path),
        path: report.path,
        title,
        visits,
      },
      ...ownForms.map(form => ({
        caption: `${title}  form for ${form} opened`,
        failed: false,
        form,
        isNew: !wasShown(report.path),
        path: report.path,
        title,
        visits,
      })),
    ];
  });
};

/** What a run without problems has shown, in one sentence. */
const provenBy = ({
  command,
  forms,
  hasBrowser,
  isTried,
  pages,
}: {
  command: string | undefined;
  /** The tables whose form was opened. */
  forms: readonly string[];
  hasBrowser: boolean;
  isTried: boolean;
  pages: number;
}): string => {
  const parts = [
    ...(command === undefined ? [] : [`${command} from a new terminal`]),
    `${plural(pages, "page")}${hasBrowser ? " at phone and desktop width" : ""} with the links on ${pages === 1 ? "it" : "them"}`,
    ...(forms.length === 0 ? [] : [`the forms for ${forms.join(", ")}`]),
    ...(isTried ? ["everything tried above"] : []),
  ];

  return `No problems. This covers ${new Intl.ListFormat("en").format(parts)}.`;
};

const runCheck = async (
  context: CommandContext,
  options: CheckOptions,
  onCleanup: (cleanup: () => Promise<void>) => void,
): Promise<number> => {
  const { cwd, env, platform, ui } = context;
  const project = detectProject(cwd);
  const { root } = project;
  if (options.stop) return stop(context, project, options);

  const file = readEnvFile(root);
  if (env.NODE_ENV === "production" && file.NODE_ENV !== "production") {
    throw new UserError(
      "vitnode check is a development tool, and NODE_ENV is production here.",
      { hint: "Unset NODE_ENV. The check serves the production build anyway." },
    );
  }
  if (project.kind !== "app") {
    throw new ConfigError("vitnode check opens pages, and this has none.", {
      hint: "Run it in the app that serves them.",
    });
  }

  // Schema preparation inherits shell overrides. A fresh Single App startup
  // drops them and can migrate again using only the app's .env.
  if (
    project.hasApi &&
    (env.POSTGRES_URL ?? env.DATABASE_URL) !==
      (file.POSTGRES_URL ?? file.DATABASE_URL)
  ) {
    throw new ConfigError(
      "The database settings for this check differ from the app's .env.",
      {
        code: "check.database_mismatch",
        hint: "Set POSTGRES_URL or DATABASE_URL in .env to a disposable database and unset conflicting shell variables. Even --no-try can apply migrations.",
      },
    );
  }

  await prepareFeaturePackages(context);
  const { api, origin, port, webOrigin } = readAddress(context, options);
  // Without `--as` the check chooses who opens what, and without paths also what.
  const isPlanned = options.visitors.every(({ who }) => who === null);
  const listed = await readSamples(context, project, api);
  const typed = options.visitors.flatMap(({ paths }) => paths);
  const typedPaths =
    isPlanned && typed.length > 0 ? normalizePaths(typed, origin) : [];
  assertFewPages(typedPaths.length);
  const named = isPlanned
    ? []
    : planNamed(context, project, options.visitors, origin);
  if (named.some(({ account }) => account) && !isLocalUrl(api)) {
    throw new UserError(
      `--as sends a password, and the API is on another computer: ${api.origin}.`,
      { hint: "Point VITNODE_API_URL to a local API." },
    );
  }

  const apiProject = findApiProject(project);
  if (options.try && apiProject === null) {
    throw new ConfigError("--try needs the app that has the API.", {
      hint: "This folder has no src/vitnode.api.config.ts, and its workspace has none or several.",
    });
  }

  const shown = (path: string) => toDisplayPath(relative(cwd, path));
  const launching = launchBrowser(context);
  onCleanup(async () => {
    const browser = await launching;
    if (typeof browser !== "string") await browser.close();
  });

  const migrations = await prepareSchema(apiProject ?? project, {
    isProduction: env.NODE_ENV === "production",
    ui,
  });
  if (migrations.length > 0) {
    ui.line(`Wrote and applied ${migrations.join(", ")}`);
  }

  // A site with an administrator only: a member sees other pages.
  const needsMember =
    isPlanned &&
    options.try !== false &&
    apiProject !== null &&
    listed.admin !== null &&
    listed.member === null;
  const joining = needsMember
    ? openTemporaryMember(apiProject.root).catch(() => null)
    : Promise.resolve(null);
  onCleanup(async () => (await joining)?.remove());

  const folder = checkFolder(root);
  const startedAt = performance.now();
  let task: null | ReturnType<typeof ui.task> = null;
  let server: RunningServer;
  // Set while there is a server that only this check needs.
  let stopsServer = false;
  const stopOwnServer = async () => {
    if (!stopsServer) return;
    stopsServer = false;
    await closeSessions(join(folder, SESSIONS_FILE), {
      api,
      origin: webOrigin,
    }).catch(() => undefined);
    await stopServer(root, platform);
  };
  onCleanup(stopOwnServer);
  try {
    server = await ensureServer({
      env,
      onStart: isRestart => {
        stopsServer = !isRestart && !options.keep;
        task = ui.task("Building and starting the app");
      },
      origin,
      platform,
      port,
      project,
    });
  } finally {
    (task as null | ReturnType<typeof ui.task>)?.skip();
  }
  const stays = !stopsServer;
  ui.line(
    describeServer(server, origin, {
      seconds: ((performance.now() - startedAt) / 1000).toFixed(0),
      stays,
    }),
  );
  if (server.state === "foreign" && server.staleFile !== undefined) {
    ui.warning(
      `It serves an older build: ${server.staleFile} changed since. vitnode check only restarts servers it started, so stop this one and run the check again.`,
    );
  }

  const isForeign = server.state === "foreign" && !(await isVitNodeApi(api));
  if (
    isForeign &&
    (named.some(({ account }) => account) || (listed.admin ?? listed.member))
  ) {
    throw new UserError(
      `Something else runs at ${api.origin}, so no password is sent to it.`,
      { hint: "Stop it, or pass the port of this app with --port." },
    );
  }

  // Loads the app in a process of its own, while the pages open.
  const trial =
    options.try !== false && apiProject !== null
      ? prepareTrial({
          allowRemoteDatabase: options.allowRemoteDatabase ?? false,
          env,
          root: apiProject.root,
        })
      : null;
  if (trial !== null) onCleanup(trial.stop);

  const samples: Samples = {
    ...listed,
    member: (await joining)?.account ?? listed.member,
  };
  const typedFeatures = typedPaths.map(path => featureAbove(root, path));
  const features =
    typedPaths.length > 0
      ? [...new Set(typedFeatures.filter(name => name !== null))]
      : listFeatures(root);
  const plugins =
    isPlanned && typedPaths.length === 0
      ? await findPluginPages(root, origin)
      : [];
  const address: SignInAddress = {
    api,
    file: join(folder, SESSIONS_FILE),
    origin: webOrigin,
    ui,
  };
  const {
    plan: { left, pages: order },
    visitors,
  } = isPlanned
    ? await openPlanned(
        (roles, below) =>
          typedPaths.length > 0
            ? planPaths(typedPaths, { below, roles, root })
            : planSite({ below, features, plugins, roles }),
        {
          ...address,
          // More of them have no room anyway.
          features: features.slice(0, MAX_PAGES),
          pageOrigin: origin,
          samples,
        },
      )
    : {
        plan: { left: [], pages: [] },
        visitors: await signIn(named, address),
      };

  const browser = await launching;
  const maxCells = isPlanned
    ? Math.max(MAX_CELLS, typedPaths.length)
    : Number.POSITIVE_INFINITY;
  const pages = await openPages({
    api,
    browser,
    maxCells,
    order,
    origin,
    root,
    ui,
    visitors,
  });
  const sheetFile = join(folder, "pages.png");
  const shownFile = join(folder, SHOWN_FILE);
  const shownBefore = readShownPages(shownFile);
  const allCells = cellsOf(pages, isPlanned, shownBefore.has);
  const cells = pickCells(allCells, maxCells);
  const [deadLinks, tried] = await Promise.all([
    checkLinks({ api, folder, origin, pages, pid: server.pid, visitors }),
    // Not before the pages are open: its locks would hold up their requests.
    trial?.run(),
    typeof browser === "string"
      ? undefined
      : renderSheet(browser, sheetHtml(cells, planSheet(cells.length))).then(
          png => {
            writeFileSync(sheetFile, png);
            writeShownPages(
              shownFile,
              shownBefore.kinds,
              cells.map(({ path }) => path),
            );
          },
        ),
  ]);
  await stopOwnServer();
  await (await joining)?.remove();

  const reports = pages.map(({ report }) => report);
  renderPages(reports).forEach(line => {
    ui.line(line);
  });
  if (left.length > 0) ui.line(`Not opened: ${left.join(", ")}`);
  deadLinks.forEach(({ from, path, status, text }) => {
    ui.line(
      `! dead link ${path} (${String(status)})${text === "" ? "" : ` "${text}"`} on ${from.join(", ")}`,
    );
  });
  const trialReport = tried
    ? renderTrial(tried, {
        features:
          typedFeatures.length === 0 || typedFeatures.includes(null)
            ? []
            : features,
        isRequired: options.try === true,
      })
    : { lines: [], problems: 0 };
  trialReport.lines.forEach(line => {
    ui.line(line);
  });

  const drawn = new Set(cells.map(({ title }) => title));
  // What an earlier picture had is not worth another check.
  const missing = reports
    .filter(({ path }) => !shownBefore.has(path))
    .map(pageTitle)
    .filter(title => !drawn.has(title));
  const problems =
    deadLinks.length +
    trialReport.problems +
    reports.reduce((sum, report) => sum + report.problems.length, 0);
  ui.line(
    problems === 0
      ? provenBy({
          command: server.command,
          forms: [
            ...new Set(
              pages.flatMap(({ visits }) =>
                visits.flatMap(({ forms = [] }) =>
                  forms.map(({ table }) => table),
                ),
              ),
            ),
          ],
          hasBrowser: typeof browser !== "string",
          isTried: tried !== undefined && "result" in tried,
          pages: reports.length,
        })
      : `${plural(problems, "problem")}, marked with !${server.pid === undefined ? "" : `. The app's log: ${shown(logFile(root))}`}`,
  );
  ui.line(
    typeof browser === "string"
      ? `No picture, layout or script errors: ${browser}.`
      : `Picture: ${shown(sheetFile)}${missing.length === 0 ? "" : ` (without ${missing.join(", ")})`}`,
  );
  if (!stays) {
    ui.line(
      `The app is stopped again. Start it with ${server.command ?? "vitnode start"}`,
    );
  } else if (server.pid !== undefined) {
    ui.line(
      `The app keeps running at ${origin.origin}. Stop it with vitnode check --stop`,
    );
  }

  return problems === 0 ? EXIT_CODE.ok : EXIT_CODE.failure;
};

/**
 * `vitnode check [paths...]`: starts the app when it does not run, opens the
 * pages in a real browser like a phone and a desktop, and reports what is
 * broken in them.
 */
export const runCheckCommand = async (
  context: CommandContext,
  options: CheckOptions,
): Promise<number> => {
  const cleanups: (() => Promise<void>)[] = [];
  const interrupted = waitForShutdownSignal(context.signals).then(
    () => EXIT_CODE.interrupted,
  );
  try {
    return await Promise.race([
      runCheck(context, options, cleanup => cleanups.unshift(cleanup)),
      interrupted,
    ]);
  } finally {
    await Promise.all(cleanups.map(async cleanup => cleanup()));
  }
};
