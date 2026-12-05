/**
 * The demo community. Fictional people, shared by every module so the same
 * faces show up across the forum, blog and the rest of the site.
 *
 * `staff` is not created: it stands for the admin account the script signs in
 * with, and posts the announcements.
 */
export interface DemoPerson {
  handle: string;
  /** Profile headline. */
  headline: string;
  /**
   * Days between signing up and their first post, for newcomers. Unset: one
   * of the regulars, who joined when the community opened.
   */
  joined?: number;
  name: string;
}

export const DEMO_PEOPLE: readonly DemoPerson[] = [
  {
    handle: "maya",
    name: "Maya Chen",
    headline: "Espresso tinkerer, ex-barista",
  },
  {
    handle: "tomasz",
    name: "Tomasz Nowak",
    headline: "Pour-over every morning",
  },
  {
    handle: "ines",
    joined: 0.4,
    name: "Inês Duarte",
    headline: "New to all of this, from Lisbon",
  },
  {
    handle: "dev",
    name: "Dev Patel",
    headline: "Home roaster, breaks things to fix them",
  },
  { handle: "sofia", name: "Sofia Rossi", headline: "Latte art in progress" },
  { handle: "jonas", name: "Jonas Berg", headline: "Cold brew all summer" },
  {
    handle: "priya",
    joined: 2,
    name: "Priya Raman",
    headline: "Learning espresso one sour shot at a time",
  },
  {
    handle: "leo",
    joined: 3,
    name: "Leo Martins",
    headline: "Student budget, big plans",
  },
  {
    handle: "hana",
    joined: 0.05,
    name: "Hana Sato",
    headline: "Mostly reading, sometimes posting",
  },
  { handle: "oliver", name: "Oliver Grant", headline: "Professional skeptic" },
  { handle: "nadia", name: "Nadia Haddad", headline: "Community helper" },
  {
    handle: "deals",
    joined: 0.02,
    name: "Best Deals Shop",
    headline: "Great prices every day",
  },
];

/** The password of every demo account, so anyone running the demo can sign in as them. */
export const DEMO_PASSWORD = "Demo123!";

export const demoEmail = (handle: string): string =>
  `${handle}@demo.example.com`;
