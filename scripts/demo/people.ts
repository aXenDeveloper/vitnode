/**
 * The demo community. Fictional people, shared by every module so the same
 * faces show up across the forum, blog and the rest of the site.
 *
 * `staff` is not created: it stands for the admin account the script signs in
 * with, and posts the announcements.
 */
import type { DemoImageKey } from "./lib/images";

export interface DemoPerson {
  /** Profile photo, from `DEMO_IMAGES`. Unset: the initial on a colour, like a member who never set one. */
  avatar?: DemoImageKey;
  /** Profile cover, from `DEMO_IMAGES`. Unset: no cover. */
  cover?: DemoImageKey;
  handle: string;
  /** Profile headline. */
  headline: string;
  /**
   * Days between signing up and their first post, for newcomers. Unset: one
   * of the regulars, who joined when the community opened.
   */
  joined?: number;
  name: string;
  /** Key of the primary role in {@link DEMO_ROLES}. Unset: the default member role. */
  role?: string;
  /** Keys of secondary roles in {@link DEMO_ROLES}. */
  secondaryRoles?: string[];
}

/**
 * A role the demo creates. They behave like the default member role (the
 * script copies its permissions) and only change how members look: name,
 * color and prefix. Colors are deliberately written in every CSS format the
 * role form accepts, so the demo shows they all render.
 */
export interface DemoRole {
  /** Any CSS color. Unset: the name in the text color. */
  color?: string;
  key: string;
  /** Per language. English is required; others are added when installed. */
  name: { en: string; pl?: string };
  /** `emoji:<one emoji>` or `icon:<phosphor-icon-name>`. Unset: no prefix. */
  prefix?: string;
}

export const DEMO_ROLES: readonly DemoRole[] = [
  {
    key: "team",
    name: { en: "Community Team", pl: "Zespół społeczności" },
    color: "#0d9488",
    prefix: "icon:shield-check",
  },
  {
    key: "barista",
    name: { en: "Barista", pl: "Barista" },
    color: "#c60",
    prefix: "emoji:☕",
  },
  {
    key: "roaster",
    name: { en: "Home Roaster", pl: "Domowy palacz" },
    color: "rgb(220 38 38)",
    prefix: "emoji:🔥",
  },
  {
    key: "latte",
    name: { en: "Latte Artist", pl: "Artystka latte art" },
    color: "hsl(330 75% 55%)",
    prefix: "icon:palette",
  },
  {
    key: "cold-brew",
    name: { en: "Cold Brew Club", pl: "Klub cold brew" },
    color: "oklch(0.62 0.14 235)",
    prefix: "icon:snowflake",
  },
  {
    key: "pour-over",
    name: { en: "Pour-over Purist", pl: "Purysta przelewów" },
    color: "rgba(37, 99, 235, 0.9)",
    prefix: "icon:drop",
  },
  {
    key: "reviewer",
    name: { en: "Gear Reviewer", pl: "Recenzent sprzętu" },
    color: "#ca8a04cc",
    prefix: "icon:scales",
  },
  {
    key: "founding",
    name: { en: "Founding Member", pl: "Członek założyciel" },
    color: "oklch(55% 0.15 160)",
    prefix: "icon:medal",
  },
  {
    key: "supporter",
    name: { en: "Supporter", pl: "Wspierający" },
    color: "goldenrod",
    prefix: "emoji:⭐",
  },
  // The next two are handed out by the promotion rules in `role-automation.ts`.
  {
    key: "regular",
    name: { en: "Regular", pl: "Stały bywalec" },
    color: "#0891b2",
    prefix: "icon:coffee",
  },
  {
    key: "top-contributor",
    name: { en: "Top Contributor", pl: "Najaktywniejsi" },
    color: "hsl(38 92% 45%)",
    prefix: "icon:trophy",
  },
  {
    key: "student",
    name: { en: "Student", pl: "Student" },
    color: "crimson",
  },
  {
    key: "newcomer",
    name: { en: "Newcomer", pl: "Nowicjusz" },
    prefix: "emoji:🌱",
  },
  {
    key: "restricted",
    name: { en: "Restricted", pl: "Ograniczony" },
    color: "hsl(0 0% 50%)",
    prefix: "icon:prohibit",
  },
];

export const DEMO_PEOPLE: readonly DemoPerson[] = [
  {
    handle: "maya",
    avatar: "latteOnBeans",
    cover: "cafeInterior",
    name: "Maya Chen",
    headline: "Espresso tinkerer, ex-barista",
    role: "barista",
    secondaryRoles: ["founding", "supporter"],
  },
  {
    handle: "tomasz",
    avatar: "cupTopDown",
    cover: "pourOverKettle",
    name: "Tomasz Nowak",
    headline: "Pour-over every morning",
    role: "pour-over",
    secondaryRoles: ["founding", "supporter"],
  },
  {
    handle: "ines",
    avatar: "cupWithPlant",
    cover: "cafe",
    joined: 0.4,
    name: "Inês Duarte",
    headline: "New to all of this, from Lisbon",
    secondaryRoles: ["newcomer"],
  },
  {
    handle: "dev",
    avatar: "beansCloseUp",
    cover: "coffeeRoaster",
    name: "Dev Patel",
    headline: "Home roaster, breaks things to fix them",
    role: "roaster",
    secondaryRoles: ["founding"],
  },
  {
    handle: "sofia",
    avatar: "latteGlass",
    cover: "succulentLattes",
    name: "Sofia Rossi",
    headline: "Latte art in progress",
    role: "latte",
    secondaryRoles: ["founding"],
  },
  {
    handle: "jonas",
    avatar: "darkCup",
    cover: "icedBlack",
    name: "Jonas Berg",
    headline: "Cold brew all summer",
    role: "cold-brew",
    secondaryRoles: ["founding"],
  },
  {
    handle: "priya",
    avatar: "cappuccinoBurlap",
    joined: 2,
    name: "Priya Raman",
    headline: "Learning espresso one sour shot at a time",
    secondaryRoles: ["newcomer"],
  },
  {
    handle: "leo",
    avatar: "banana",
    joined: 3,
    name: "Leo Martins",
    headline: "Student budget, big plans",
    secondaryRoles: ["newcomer", "student"],
  },
  {
    handle: "hana",
    cover: "cuppingTable",
    joined: 0.05,
    name: "Hana Sato",
    headline: "Mostly reading, sometimes posting",
    secondaryRoles: ["newcomer"],
  },
  {
    handle: "oliver",
    avatar: "moodyCup",
    cover: "cafeBarNight",
    name: "Oliver Grant",
    headline: "Professional skeptic",
    role: "reviewer",
    secondaryRoles: ["founding", "supporter"],
  },
  {
    handle: "nadia",
    avatar: "latteWithPlant",
    cover: "cafeCrowd",
    name: "Nadia Haddad",
    headline: "Community helper",
    role: "team",
    secondaryRoles: ["founding"],
  },
  {
    handle: "deals",
    joined: 0.02,
    name: "Best Deals Shop",
    headline: "Great prices every day",
    role: "restricted",
  },
];

/** The password of every demo account, so anyone running the demo can sign in as them. */
export const DEMO_PASSWORD = "Demo123!";

export const demoEmail = (handle: string): string =>
  `${handle}@demo.example.com`;
