/** One product, service, class or person on the home page. */
export interface HomeItem {
  /** A Phosphor icon name such as `bread`, or an emoji. */
  icon?: string;
  name: string;
  /** Shown as written, e.g. `€6.50` or `from €30 a month`. */
  price?: string;
  text?: string;
}

/** Where and when to find the business, and how to reach it. */
export interface HomeVisit {
  address?: string;
  email?: string;
  /** Opening hours as written: `{ "Mon–Fri": "7:00–18:00", Sun: "closed" }`. */
  hours?: Readonly<Record<string, string>>;
  phone?: string;
}

/**
 * What the home page and the logo show. A new app keeps it in `src/home.ts`,
 * which `vitnode setup` writes from `home:` of `site.yaml`.
 */
export interface HomeContent {
  /** The site's name when left out. */
  heading?: string;
  /** A Phosphor icon name such as `bread`, or an emoji: the artwork of the hero and the logo. */
  icon?: string;
  /** By heading: a list of items, or text whose paragraphs are split by an empty line. */
  sections?: Readonly<Record<string, readonly HomeItem[] | string>>;
  /** The site's description when left out. */
  text?: string;
  visit?: HomeVisit;
}

/** The sections that list items, such as a menu. */
export const itemSections = (
  sections: HomeContent["sections"],
): (readonly [title: string, items: readonly HomeItem[]])[] =>
  Object.entries(sections ?? {}).flatMap(([title, content]) =>
    typeof content === "string" ? [] : [[title, content] as const],
  );

/** The anchor of a section: `What we bake` → `what-we-bake`. */
export const sectionId = (title: string): string =>
  title
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, "-")
    .replaceAll(/^-|-$/g, "");

/** The anchor of {@link HomeVisit}'s section. */
export const VISIT_ID = "visit";
