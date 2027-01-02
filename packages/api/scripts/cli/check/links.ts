const CONCURRENCY = 6;
const MAX_REDIRECTS = 5;
/** More would spend the API's read limit, which server rendering counts into. */
const MAX_LINKS = 16;
/** Links such as `/forum/topic/1`, `/forum/topic/2` lead to one page's code. */
const MAX_ALIKE = 2;

export interface PageLink {
  /** The checked page the link is on. */
  from: string;
  href: string;
  text: string;
}

export interface DeadLink {
  from: string[];
  path: string;
  status: number;
  text: string;
}

const isSignOut = (path: string): boolean => /(?:sign|log)[-_]?out/i.test(path);

/**
 * The pages of the app the links lead to, each once. Links to other sites,
 * sign-out links and the `known` pages, which were opened already, are left out.
 */
export const internalLinks = (
  links: readonly PageLink[],
  origin: URL,
  known: ReadonlySet<string>,
): Map<string, { from: string[]; text: string }> => {
  const targets = new Map<string, { from: string[]; text: string }>();
  for (const { from, href, text } of links) {
    const url = URL.parse(href, origin);
    if (url?.origin !== origin.origin) continue;
    const path = `${url.pathname}${url.search}`;
    if (known.has(path) || isSignOut(path)) continue;
    const target = targets.get(path);
    if (!target) targets.set(path, { from: [from], text });
    else if (!target.from.includes(from)) target.from.push(from);
  }

  return targets;
};

/**
 * The links worth following: a few of each kind, so a list of a hundred topics
 * costs as much as a list of two. Shown in the order they were found.
 */
export const sampleLinks = <T>(
  links: readonly (readonly [string, T])[],
): (readonly [string, T])[] => {
  const alike = new Map<string, number>();

  return links
    .filter(([path]) => {
      const { pathname, searchParams } = new URL(path, "http://localhost");
      const folders = pathname.split("/").slice(0, -1);
      if (folders.length < 2) return true;
      const kind = `${folders.join("/")}?${[...searchParams.keys()].join("&")}`;
      const count = (alike.get(kind) ?? 0) + 1;
      alike.set(kind, count);

      return count <= MAX_ALIKE;
    })
    .slice(0, MAX_LINKS);
};

export interface HtmlLink {
  href: string;
  /** Whether it is the title of something: inside an `<h1>` to `<h6>`. */
  isHeading: boolean;
  text: string;
}

const HEADING_OR_LINK =
  /<(\/?)h[1-6](?=[\s>])|<a\s(?:[^>]*?\s)?href=(?:"([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)<\/a>/gi;

/** The `href`s in a page's HTML, for a check without a browser. */
export const linksInHtml = (html: string): HtmlLink[] => {
  let isInHeading = false;

  return [...html.matchAll(HEADING_OR_LINK)].flatMap(
    ([, closing, double, single, content]) => {
      if (content === undefined) {
        isInHeading = closing === "";

        return [];
      }

      return {
        href: (double ?? single ?? "").replaceAll("&amp;", "&"),
        isHeading: isInHeading || /<h[1-6][\s>]/i.test(content),
        text: content
          .replace(/<[^>]*>/g, " ")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 40),
      };
    },
  );
};

/** Requests a page of the app, and follows redirects that stay in it. */
export const requestPage = async (
  path: string,
  origin: URL,
  cookie: string,
): Promise<{ response: Response; url: URL }> => {
  let url = new URL(path, origin);
  for (let step = 0; ; step += 1) {
    const response = await fetch(url, {
      headers: {
        Accept: "text/html,*/*",
        ...(cookie === "" ? {} : { Cookie: cookie }),
      },
      redirect: "manual",
      signal: AbortSignal.timeout(20_000),
    });
    const location = response.headers.get("location");
    const next = location === null ? null : URL.parse(location, url);
    if (
      response.status < 300 ||
      response.status > 399 ||
      next?.origin !== origin.origin ||
      step === MAX_REDIRECTS
    ) {
      return { response, url };
    }
    await response.body?.cancel();
    url = next;
  }
};

/** Runs `task` for every item, a few at a time, and keeps the order. */
export const inParallel = async <T, R>(
  items: readonly T[],
  limit: number,
  task: (item: T) => Promise<R>,
): Promise<R[]> => {
  const results: R[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const index = next;
        next += 1;
        results[index] = await task(items[index]);
      }
    }),
  );

  return results;
};

/** The links that lead nowhere: 404, 410 or a server error. */
export const findDeadLinks = async (
  targets: readonly (readonly [string, { from: string[]; text: string }])[],
  origin: URL,
  cookie: string,
): Promise<DeadLink[]> => {
  const results = await inParallel(
    targets,
    CONCURRENCY,
    async ([path, { from, text }]): Promise<DeadLink | null> => {
      try {
        const { response } = await requestPage(path, origin, cookie);
        await response.body?.cancel();
        const { status } = response;

        return status === 404 || status === 410 || status >= 500
          ? { from, path, status, text }
          : null;
      } catch {
        return null;
      }
    },
  );

  return results.filter(link => link !== null);
};
