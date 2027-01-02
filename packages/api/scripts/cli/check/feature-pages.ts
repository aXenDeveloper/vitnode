import { type HtmlLink, inParallel, linksInHtml, requestPage } from "./links";

/** The pages of a feature besides its main one, as that links to them. */
export interface FeaturePages {
  /** Those it declares, such as `/bikes/sold`, each with a row of its own. */
  others: string[];
  /** The page of its first row, such as `/bikes/3`, when rows have one. */
  row?: string;
}

const PARALLEL_REQUESTS = 4;
/** More of them have no room in a check anyway. */
const MAX_OTHERS = 4;

/** What the links on `/name` say that the feature has below it. */
export const pagesBelow = (
  name: string,
  links: readonly Pick<HtmlLink, "href">[],
  origin: URL,
): FeaturePages => {
  const below = new RegExp(`^/${name}/(?:[A-Za-z\\d-]+/)?([a-z\\d-]+)$`);
  const found = new Map<string, boolean>();
  for (const { href } of links) {
    const url = URL.parse(href, origin);
    const last = below.exec(url?.pathname ?? "")?.[1];
    if (url?.origin !== origin.origin || last === undefined) continue;
    found.set(url.pathname, /^\d+$/.test(last));
  }
  const paths = [...found];
  const row = paths.find(([, isRow]) => isRow)?.[0];

  return {
    others: paths.filter(([, isRow]) => !isRow).map(([path]) => path),
    ...(row === undefined ? {} : { row }),
  };
};

/** Where the page of a row is: `/bikes/offers/` for `/bikes/offers/3`. */
const placeOf = (row: string | undefined): string | undefined =>
  row?.slice(0, row.lastIndexOf("/") + 1);

/** The pages below each feature of a running app, as a visitor finds them. */
export const findFeaturePages = async (
  names: readonly string[],
  origin: URL,
  cookie: string,
): Promise<Map<string, FeaturePages>> =>
  new Map(
    await inParallel(names, PARALLEL_REQUESTS, async name => {
      const pagesOn = async (path: string): Promise<FeaturePages> => {
        const { response } = await requestPage(path, origin, cookie);
        const links = linksInHtml(await response.text());

        return pagesBelow(name, links, origin);
      };

      try {
        const { others, row } = await pagesOn(`/${name}`);
        // Rows of another table than the main page's look different.
        const places = new Set([placeOf(row)]);
        const withRows: string[] = [];
        for (const [index, path] of others.entries()) {
          withRows.push(path);
          const first =
            index < MAX_OTHERS ? (await pagesOn(path)).row : undefined;
          if (first === undefined || places.has(placeOf(first))) continue;
          places.add(placeOf(first));
          withRows.push(first);
        }

        return [
          name,
          { others: withRows, ...(row === undefined ? {} : { row }) },
        ] as const;
      } catch {
        // The page itself is opened too, and says what is wrong.
        return [name, { others: [] }] as const;
      }
    }),
  );
