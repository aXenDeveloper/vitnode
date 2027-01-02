import type { Device, FailedRequest, Visit } from "./visit";

import { stripAnsi } from "../ui/colors";

/** Shown per page and kind. The rest is only counted. */
const MAX_LINES = 4;
const MAX_BUTTONS = 8;
const MAX_LENGTH = 200;

/** The fetcher logs a refused request, which is reported as a request. */
const FETCHER_LOG = /^\[VitNode - API\] \d{3} - /;

export interface PageReport {
  /** What the buttons of a feature's page say. */
  buttons: string[];
  /** Lines that say more about the page without being a problem. */
  notes: string[];
  path: string;
  problems: string[];
  /** Where the browser ended up, when not on `path`. */
  redirectedTo: null | string;
  status: null | number;
  /** Who opened it, when the run has more than one visitor. */
  who?: string;
}

export interface ReportOptions {
  /** The app and its API, whose failed requests count. */
  origins: readonly string[];
  signedIn: boolean;
  who?: string;
}

/** The first line of a message, without the stack behind it. */
const firstLine = (text: string): string => {
  const line = stripAnsi(text).trim().split("\n")[0].trim();

  return line.length > MAX_LENGTH ? `${line.slice(0, MAX_LENGTH)}…` : line;
};

/** A guest is refused in places: the page asks, the API says no, nothing broke. */
const isExpectedRefusal = (
  status: null | number,
  { signedIn }: ReportOptions,
): boolean => !signedIn && (status === 401 || status === 403);

interface Finding {
  devices: Set<Device>;
  text: string;
}

/** Equal findings once, and which device saw them when only one did. */
const collect = (
  visits: readonly Visit[],
  read: (visit: Visit) => readonly string[],
): string[] => {
  const findings = new Map<string, Finding>();
  for (const visit of visits) {
    for (const text of read(visit)) {
      const finding = findings.get(text) ?? { devices: new Set(), text };
      finding.devices.add(visit.device);
      findings.set(text, finding);
    }
  }
  const lines = [...findings.values()].map(({ devices, text }) =>
    devices.size === visits.length
      ? text
      : `${text} (${[...devices].join(", ")} only)`,
  );

  return lines.length > MAX_LINES
    ? [
        ...lines.slice(0, MAX_LINES),
        `and ${String(lines.length - MAX_LINES)} more like these`,
      ]
    : lines;
};

const pathOf = (url: string): string => {
  const { pathname, search } = new URL(url);

  return `${pathname}${search}`;
};

const isSignIn = (path: string): boolean =>
  /^(?:\/[a-z]{2,3}(?:-[a-z]+)?)?\/login(?:[/?]|$)/i.test(path);

/** Images that did not load, unless the request for one is reported already. */
const brokenImages = (
  { brokenImages: images, failedRequests }: Visit,
  reported: (request: FailedRequest) => boolean,
  origins: readonly string[],
): string[] => {
  const failed = new Set(
    failedRequests.filter(reported).map(({ url }) => new URL(url).href),
  );

  return images
    .filter(source => !failed.has(source))
    .map(source => {
      const isOwn = origins.includes(URL.parse(source)?.origin ?? "");

      return `image did not load: ${firstLine(isOwn ? pathOf(source) : source)}`;
    });
};

const describeRequest = ({ method, status, url }: FailedRequest): string =>
  `request ${method} ${firstLine(pathOf(url))} ${status === null ? "failed" : `answered ${String(status)}`}`;

/** What both devices saw on one path, as the lines to print. */
export const reportPage = (
  path: string,
  visits: readonly Visit[],
  options: ReportOptions,
): PageReport => {
  const isReported = (request: FailedRequest) => {
    const { origin, pathname } = new URL(request.url);

    return (
      options.origins.includes(origin) &&
      // Browsers ask for it by themselves, whether or not the page names an icon.
      pathname !== "/favicon.ico" &&
      !isExpectedRefusal(request.status, options)
    );
  };
  const status = visits.find(visit => visit.status !== null)?.status ?? null;
  const url = visits.find(visit => visit.facts !== null)?.facts?.url;
  const landed = url === undefined ? path : pathOf(url);
  const refused = isExpectedRefusal(status, options);

  const problems = [
    ...collect(visits, ({ loadError }) =>
      loadError === null ? [] : [`did not load: ${firstLine(loadError)}`],
    ),
    ...(status !== null && status >= 400 && !refused
      ? [`the page answered ${String(status)}`]
      : []),
    ...(options.signedIn && isSignIn(landed) && !isSignIn(path)
      ? ["asks to sign in, although the account is signed in"]
      : []),
    ...collect(visits, visit =>
      visit.facts?.overflow
        ? [
            `scrolls sideways by ${String(visit.facts.overflow.pixels)}px: ${visit.facts.overflow.element}`,
          ]
        : [],
    ),
    ...collect(visits, ({ pageErrors }) =>
      pageErrors.map(error => `uncaught ${firstLine(error)}`),
    ),
    ...collect(visits, ({ consoleErrors, pageErrors }) => {
      const thrown = new Set(pageErrors.map(firstLine));

      return consoleErrors
        .map(firstLine)
        .filter(
          error =>
            error !== "" && !thrown.has(error) && !FETCHER_LOG.test(error),
        )
        .map(error => `console error: ${error}`);
    }),
    ...collect(visits, ({ failedRequests }) =>
      failedRequests.filter(isReported).map(describeRequest),
    ),
    ...collect(visits, visit =>
      brokenImages(visit, isReported, options.origins),
    ),
  ];
  return {
    // On a phone, the names of people are buttons too.
    buttons:
      visits.find(({ device }) => device === "desktop")?.facts?.buttons ?? [],
    notes: refused ? ["refuses guests. Open it with --as <account>"] : [],
    path,
    problems,
    redirectedTo:
      new URL(path, "http://a").href === new URL(landed, "http://a").href
        ? null
        : landed,
    status,
    ...(options.who === undefined ? {} : { who: options.who }),
  };
};

/** The page as the output and the picture name it. */
export const pageTitle = ({
  path,
  redirectedTo,
  who,
}: Pick<PageReport, "path" | "redirectedTo" | "who">): string =>
  `${path}${redirectedTo === null ? "" : ` -> ${redirectedTo}`}${who === undefined ? "" : ` as ${who}`}`;

const buttonsOf = ({ buttons }: PageReport): string =>
  buttons.length === 0
    ? ""
    : `  buttons: ${buttons.slice(0, MAX_BUTTONS).join(", ")}${buttons.length > MAX_BUTTONS ? ", …" : ""}`;

/** One line per page, with what is wrong indented below it. */
export const renderPages = (reports: readonly PageReport[]): string[] => {
  const width = Math.max(...reports.map(report => pageTitle(report).length));

  return reports.flatMap(report => [
    `${pageTitle(report).padEnd(width)}  ${String(report.status ?? "---")}${report.problems.length === 0 ? "  ok" : ""}${buttonsOf(report)}`,
    ...report.problems.map(problem => `  ! ${problem}`),
    ...report.notes.map(note => `  ${note}`),
  ]);
};
