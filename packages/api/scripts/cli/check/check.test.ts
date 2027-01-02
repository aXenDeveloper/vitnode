import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { Visit } from "./visit";

import { normalizePaths } from "../commands/check";
import { findAccount, findSampleAccounts } from "./accounts";
import { planSheet, sheetHtml } from "./contact-sheet";
import { freshShellEnv, localOrigin } from "./environment";
import { pagesBelow } from "./feature-pages";
import { findBrowsers } from "./find-browser";
import { internalLinks, linksInHtml, sampleLinks } from "./links";
import {
  featureOf,
  isAdminPath,
  listFeatures,
  pickCells,
  planPaths,
  planSite,
} from "./plan";
import { contentLink, frontPageOf, publicPaths } from "./plugin-pages";
import { wasLimited } from "./rate-limit";
import { renderPages, reportPage } from "./report";
import { usefulTail } from "./server";
import { CookieJar } from "./session";
import { readShownPages, writeShownPages } from "./shown-pages";
import { changedSource } from "./sources";
import { renderTrial } from "./trial";
import { consoleText } from "./visit";
import { readVisitors } from "./visitors";

const ORIGIN = new URL("http://localhost:3000");

const visit = (overrides: Partial<Visit> = {}): Visit => ({
  brokenImages: [],
  consoleErrors: [],
  device: "desktop",
  facts: {
    buttons: [],
    height: 800,
    links: [],
    overflow: null,
    url: "http://localhost:3000/forum",
  },
  failedRequests: [],
  loadError: null,
  pageErrors: [],
  path: "/forum",
  screenshot: null,
  status: 200,
  ...overrides,
});

const report = (visits: readonly Visit[], signedIn = false) =>
  reportPage("/forum", visits, { origins: [ORIGIN.origin], signedIn });

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "vitnode-check-test-"));
});

afterEach(() => {
  rmSync(root, { force: true, recursive: true });
});

/** A feature in a package of its own, which the app depends on. */
const writePackage = (name: string, modifiedAt?: number) => {
  const dir = `node_modules/vitnode-plugin-${name}`;
  write(`${dir}/server.ts`, modifiedAt);
  writeFileSync(
    join(root, dir, "package.json"),
    JSON.stringify({ vitnode: { feature: name } }),
  );
  writeFileSync(
    join(root, "package.json"),
    JSON.stringify({ dependencies: { [`vitnode-plugin-${name}`]: "1.0.0" } }),
  );
};

const write = (path: string, modifiedAt?: number) => {
  const file = join(root, path);
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, "");
  if (modifiedAt !== undefined) {
    utimesSync(file, modifiedAt / 1000, modifiedAt / 1000);
  }
};

describe("paths", () => {
  it("opens the home page by default and accepts a path without its slash", () => {
    expect(normalizePaths([], ORIGIN)).toEqual(["/"]);
    expect(
      normalizePaths(
        ["forum", "/forum", "http://localhost:3000/a?b=1"],
        ORIGIN,
      ),
    ).toEqual(["/forum", "/a?b=1"]);
  });

  it("refuses pages of another site, also written like a path", () => {
    expect(() => normalizePaths(["https://example.com/"], ORIGIN)).toThrow(
      "not a page of this app",
    );
    expect(normalizePaths(["//example.com/x"], ORIGIN)).toEqual([
      "/example.com/x",
    ]);
  });

  it("knows the AdminCP, also with a language in front", () => {
    expect(["/admin", "/pl/admin/core", "/admin?a=1"].every(isAdminPath)).toBe(
      true,
    );
    expect(["/administrators", "/forum/admin"].some(isAdminPath)).toBe(false);
  });
});

describe("environment", () => {
  it("keeps only what a fresh shell has", () => {
    expect(
      freshShellEnv({
        DATABASE_URL: "postgresql://localhost/db",
        HOME: "/home/ada",
        https_proxy: "http://proxy",
        PATH: ["/app/node_modules/.bin", "/tmp/bun-node-1a2b", "/usr/bin"].join(
          delimiter,
        ),
      }),
    ).toEqual({
      HOME: "/home/ada",
      https_proxy: "http://proxy",
      PATH: "/usr/bin",
    });
  });

  it("opens the app on this computer, whatever its public address is", () => {
    expect(localOrigin("https://example.com", 4000).origin).toBe(
      "http://localhost:4000",
    );
    expect(localOrigin("http://127.0.0.1:3000", 4000).origin).toBe(
      "http://127.0.0.1:4000",
    );
  });
});

describe("changedSource", () => {
  const since = Date.now() - 60_000;

  it("finds a source newer than the build", () => {
    write("src/routes/page.tsx");
    expect(changedSource(root, Date.now() + 1000)).toBeNull();
    expect(changedSource(root, since)).toBe("src/routes/page.tsx");
  });

  it("counts another version of a package", () => {
    write("bun.lock");

    expect(changedSource(root, since)).toBe("bun.lock");
  });

  it("finds a file moved into the app after the build", () => {
    write("src/routes/moved.tsx", since - 1000);

    expect(changedSource(root, since)).toBe("src/routes/moved.tsx");
  });

  it("finds a change in a feature that is a package of the workspace", () => {
    const builtAt = Date.now() + 1000;
    write("plugins/shop/server.ts", builtAt + 1000);
    writeFileSync(
      join(root, "plugins/shop/package.json"),
      '{ "vitnode": { "feature": "shop" } }',
    );
    writeFileSync(
      join(root, "package.json"),
      '{ "workspaces": ["plugins/*"] }',
    );

    expect(changedSource(root, builtAt)).toBe("plugins/shop/server.ts");
  });

  it("ignores what the build and the running app write", () => {
    write("src/generated/plugin-routes.ts");
    write("src/routeTree.gen.ts");
    write("public/uploads/photo.png");
    write("migrations/0001/migration.sql");

    expect(changedSource(root, since)).toBeNull();
    expect(changedSource(root, since, { migrations: true })).toBe(
      "migrations/0001/migration.sql",
    );
  });
});

describe("findBrowsers", () => {
  it("prefers the environment, then the newest full Playwright build", () => {
    write("chromium_headless_shell-1300/chrome-linux/headless_shell");
    write("chromium-1100/chrome-linux64/chrome");
    write("chromium-1200/chrome-linux64/chrome");

    expect(
      findBrowsers(
        { CHROME_PATH: "/opt/my-chrome", PLAYWRIGHT_BROWSERS_PATH: root },
        "linux",
        path =>
          path === "/opt/my-chrome" ||
          (path.startsWith(root) && existsSync(path)),
      ),
    ).toEqual([
      "/opt/my-chrome",
      join(root, "chromium-1200/chrome-linux64/chrome"),
      join(root, "chromium-1100/chrome-linux64/chrome"),
      join(root, "chromium_headless_shell-1300/chrome-linux/headless_shell"),
    ]);
  });

  it("finds an installed browser on Windows", () => {
    expect(
      findBrowsers({ PROGRAMFILES: "C:/Program Files" }, "win32", path =>
        path.endsWith("msedge.exe"),
      ),
    ).toHaveLength(1);
  });
});

describe("findAccount", () => {
  const source = `
admin: { name: Nora, email: nora@shop.test, password: "\${ADMIN_PASSWORD}" }
password: shared-secret
members: [Ola Nowak, { name: Leo, email: leo@shop.test, password: own-secret }]
moderators:
  Moderator: [Maya]
`;

  it("reads each account's own password, or the shared one", () => {
    const env = { ADMIN_PASSWORD: "from-env" };
    const passwordOf = (who: string) => findAccount(source, who, env).password;

    expect(passwordOf("NORA@shop.test")).toBe("from-env");
    expect(passwordOf("leo")).toBe("own-secret");
    expect(passwordOf("maya@example.com")).toBe("shared-secret");
    expect(findAccount(source, "Ola Nowak", env).email).toBe(
      "ola-nowak@example.com",
    );
  });

  it("tries an author the file does not list, and names those it does", () => {
    const account = findAccount(source, "zoe@example.com", {});

    expect(account.password).toBe("shared-secret");
    expect(account.suggestions).toContain("maya@example.com");
  });

  it("says which variable is missing", () => {
    expect(() => findAccount(source, "nora", {})).toThrow("ADMIN_PASSWORD");
  });
});

describe("findSampleAccounts", () => {
  const namesOf = (source: string) => {
    const { admin, member } = findSampleAccounts(source, {});

    return [admin?.name, member?.name];
  };

  it("takes an ordinary member, also one who only writes something", () => {
    expect(
      namesOf(`
admin: { name: Nora, email: nora@shop.test, password: own-secret }
password: shared-secret
moderators: { Moderator: [Maya] }
forum:
  - topics:
      - { title: Hi, by: Nora, comments: [Maya: Welcome!], reactions: [Nora, Maya: love, Leo] }
`),
    ).toEqual(["Nora", "Leo"]);
    expect(
      namesOf(`
admin: { password: own-secret }
password: shared-secret
blog: [{ title: Open, comments: ["Zoe: See you: there", By the site] }]
`),
    ).toEqual(["Admin", "Zoe"]);
  });

  it("takes who wrote the starting rows of a feature", () => {
    const source = "admin: { password: own-secret }";

    expect(
      findSampleAccounts(`${source}\npassword: shared-secret`, {}, ["Maya"])
        .member?.email,
    ).toBe("maya@example.com");
    expect(findSampleAccounts(source, {}, ["Maya"]).member).toBeNull();
  });

  it("takes a moderator when there is nobody else, and nobody without a password", () => {
    expect(
      namesOf("password: shared-secret\nmoderators: { Moderator: [Maya] }"),
    ).toEqual([undefined, "Maya"]);
    expect(namesOf("members: [Leo]")).toEqual([undefined, undefined]);
    expect(namesOf("members: [")).toEqual([undefined, undefined]);
  });
});

describe("plan", () => {
  const roles = { admin: true, member: true };

  it("opens a feature as everybody, other pages as a guest and a member", () => {
    write("src/features/orders/server.ts");

    expect(
      planPaths(["/orders", "/blog", "/admin"], { roles, root }).pages,
    ).toEqual([
      { as: "guest", path: "/" },
      { as: "guest", path: "/orders" },
      { as: "member", path: "/orders" },
      { as: "admin", path: "/orders" },
      { as: "admin", path: "/admin/features/orders" },
      { as: "guest", path: "/blog" },
      { as: "member", path: "/blog" },
      { as: "admin", path: "/admin" },
    ]);
    expect(
      planPaths(["/orders"], { roles: { admin: false, member: false }, root })
        .pages,
    ).toEqual([
      { as: "guest", path: "/" },
      { as: "guest", path: "/orders" },
    ]);
    expect(featureOf(root, "/orders/2")).toBeNull();
  });

  it("shows the feature that changed last first, and the AdminCP last", () => {
    const now = Date.now();
    write("src/features/ideas/server.ts", now - 1000);
    write("src/features/orders/server.ts", now);
    write("src/features/empty/notes.md", now);
    writePackage("shop", now - 2000);
    const features = listFeatures(root);

    expect(features).toEqual(["orders", "ideas", "shop"]);
    expect(featureOf(root, "/shop")).toBe("shop");
    expect(
      planSite({
        features,
        plugins: [{ content: "/blog/article/hi", front: "/blog" }],
        roles,
      }).pages.map(({ as, path }) => `${path} ${as}`),
    ).toEqual([
      "/ guest",
      "/orders member",
      "/orders admin",
      "/blog guest",
      "/blog/article/hi member",
      "/ideas member",
      "/shop member",
      "/admin/features/orders admin",
    ]);
  });

  const below = new Map([
    ["orders", { others: ["/orders/sold", "/orders/old"], row: "/orders/3" }],
    ["ideas", { others: [], row: "/ideas/7" }],
  ]);

  it("opens the page of a row and the other pages of a feature", () => {
    write("src/features/orders/server.ts");

    expect(
      planPaths(["/orders", "/orders/old"], { below, roles, root }),
    ).toEqual({
      left: [],
      pages: [
        { as: "guest", path: "/" },
        { as: "guest", path: "/orders" },
        { as: "member", path: "/orders" },
        { as: "admin", path: "/orders" },
        { as: "admin", path: "/admin/features/orders" },
        { as: "guest", path: "/orders/old" },
        { as: "member", path: "/orders/old" },
        { as: "admin", path: "/orders/old" },
        { as: "member", path: "/orders/3" },
        { as: "member", path: "/orders/sold" },
      ],
    });
    expect(
      planSite({
        below,
        features: ["orders", "ideas"],
        plugins: [{ content: null, front: "/blog" }],
        roles: { admin: true, member: false },
      }).pages.map(({ as, path }) => `${path} ${as}`),
    ).toEqual([
      "/ guest",
      "/orders guest",
      "/orders admin",
      "/orders/3 guest",
      "/blog guest",
      "/orders/sold guest",
      "/orders/old guest",
      "/ideas guest",
      "/ideas/7 guest",
      "/admin/features/orders admin",
    ]);
  });

  it("opens a page below a feature with the first row on it", () => {
    write("src/features/recipes/server.ts");

    expect(
      planPaths(["/recipes/contests"], {
        below: new Map([
          [
            "recipes",
            {
              others: ["/recipes/contests", "/recipes/contests/1"],
              row: "/recipes/3",
            },
          ],
        ]),
        roles,
        root,
      }).pages.map(({ as, path }) => `${path} ${as}`),
    ).toEqual([
      "/recipes/contests guest",
      "/recipes/contests member",
      "/recipes/contests admin",
      "/recipes/contests/1 member",
    ]);
  });

  it("keeps to the limit with the pages below a feature", () => {
    write("src/features/orders/server.ts");
    const others = Array.from(
      { length: 9 },
      (_, index) => `/orders/p${String(index)}`,
    );
    const { left, pages } = planPaths(["/orders"], {
      below: new Map([["orders", { others, row: "/orders/3" }]]),
      roles,
      root,
    });

    expect(pages).toHaveLength(12);
    expect(left).toEqual(["/orders/p6", "/orders/p7", "/orders/p8"]);
  });

  it("finds the pages below a feature in its links", () => {
    const links = [
      "/bikes",
      "/bikes/sold?sort=price",
      "http://localhost:3000/bikes/12",
      "/bikes/13",
      "/bikes/shows/4",
      "/bikes/sold",
      "https://example.com/bikes/away",
      "/forum/3",
    ].map(href => ({ href }));

    expect(pagesBelow("bikes", links, ORIGIN)).toEqual({
      others: ["/bikes/sold"],
      row: "/bikes/12",
    });
    expect(pagesBelow("shop", links, ORIGIN)).toEqual({ others: [] });
  });

  it("names the pages it has no room for, and keeps the AdminCP", () => {
    const { left, pages } = planSite({
      features: Array.from({ length: 11 }, (_, index) => `f${String(index)}`),
      plugins: [],
      roles,
    });

    expect(pages).toHaveLength(12);
    expect(pages.at(-1)).toEqual({
      as: "admin",
      path: "/admin/features/f0",
    });
    expect(left).toEqual(["/f9", "/f10"]);
  });

  it("never leaves a page with a problem out of the picture", () => {
    const cells = [1, 2, 3, 4].map(id => ({ failed: id === 4, id }));

    expect(pickCells(cells, 2).map(({ id }) => id)).toEqual([1, 4]);
  });

  it("shows the pages that no earlier check had before the others", () => {
    const file = join(root, "shown.json");
    expect(readShownPages(file).has("/")).toBe(false);
    writeShownPages(file, ["/"], ["/bikes", "/bikes/3"]);
    const shown = readShownPages(file);
    const cells = ["/", "/bikes", "/bikes/4", "/bikes/shows", "/bikes/shows/1"];

    expect(
      pickCells(
        cells.map(path => ({ failed: false, isNew: !shown.has(path), path })),
        3,
      ).map(({ path }) => path),
    ).toEqual(["/", "/bikes/shows", "/bikes/shows/1"]);
  });
});

describe("plugin pages", () => {
  const routes = [
    { kind: "page", path: "/forum/me", requires: "authenticated" },
    { kind: "page", path: "/forum/rules" },
    { kind: "page", path: "/forum" },
    { kind: "page", path: "/admin/forum" },
    {
      children: [{ kind: "page", path: "/forum/topics/:slug" }],
      kind: "layout",
    },
    { kind: "page", path: "/forum/:slug" },
  ];

  it("finds the front page of a plugin", () => {
    const paths = publicPaths(routes);

    expect(paths).toEqual([
      "/forum/rules",
      "/forum",
      "/forum/topics/:slug",
      "/forum/:slug",
    ]);
    expect(frontPageOf(paths)).toBe("/forum");
  });

  it("follows a title rather than a category", () => {
    const pick = (hrefs: readonly string[]) =>
      contentLink(
        hrefs.map(href => ({ href, isHeading: false, text: href })),
        publicPaths(routes),
        ORIGIN,
      );

    expect(
      pick([
        "/login",
        "/forum/rules",
        "/forum/general",
        "https://example.com/forum/topics/a-very-long-title",
        "/forum/topics/8-hi",
        "/forum/topics/9-hello#comment-2",
      ]),
    ).toBe("/forum/topics/9-hello");
    expect(pick(["/forum/rules", "/blog/a"])).toBeUndefined();
    expect(
      contentLink(
        linksInHtml(
          `<a href="/forum/topics/1-a-long-name-of-a-list">A long name of a list</a>
          <h3 class="x"><a href="/forum/topics/2-hi">Hi</a></h3>`,
        ),
        publicPaths(routes),
        ORIGIN,
      ),
    ).toBe("/forum/topics/2-hi");
  });
});

describe("CookieJar", () => {
  it("keeps, replaces and removes cookies like a browser", () => {
    const jar = new CookieJar([{ name: "old", secure: false, value: "1" }]);
    const headers = new Headers();
    headers.append("Set-Cookie", "session=abc=; Path=/; Secure; HttpOnly");
    headers.append("Set-Cookie", "old=; Max-Age=0");
    jar.store(new Response(null, { headers }));

    expect(jar.list()).toEqual([
      { name: "session", secure: true, value: "abc=" },
    ]);
    expect(jar.header).toBe("session=abc=");
  });
});

describe("links", () => {
  it("follows each page of the app once, and never a sign-out", () => {
    const links = [
      "http://localhost:3000/a#top",
      "http://localhost:3000/a",
      "http://localhost:3000/forum",
      "http://localhost:3000/sign_out",
      "https://example.com/",
      "mailto:ada@example.com",
    ].map(href => ({ from: "/", href, text: "" }));

    expect([
      ...internalLinks(links, ORIGIN, new Set(["/forum"])).keys(),
    ]).toEqual(["/a"]);
  });

  it("follows a few links of each kind", () => {
    const paths = [
      "/blog",
      "/forum",
      "/forum/topic/1",
      "/forum/topic/2",
      "/forum/topic/3",
      "/login",
      "/profile/nora",
    ];

    expect(
      sampleLinks(paths.map(path => [path, path])).map(([p]) => p),
    ).toEqual(paths.filter(path => path !== "/forum/topic/3"));
  });

  it("reads links from HTML", () => {
    expect(
      linksInHtml(`<a class="x" href="/a?b=1&amp;c=2"><b>Go</b> there</a>`),
    ).toEqual([{ href: "/a?b=1&c=2", isHeading: false, text: "Go there" }]);
  });
});

describe("report", () => {
  it("prints one short line for a fine page", () => {
    expect(
      renderPages([report([visit(), visit({ device: "phone" })])]),
    ).toEqual(["/forum  200  ok"]);
  });

  it("names what is wrong, and the device that saw it", () => {
    const shared = {
      consoleErrors: ["Error: boom\n    at x", "broken widget"],
      failedRequests: [
        { method: "GET", status: 500, url: "http://localhost:3000/api/x" },
        { method: "GET", status: 404, url: "https://cdn.example.com/a.js" },
        {
          method: "GET",
          status: 404,
          url: "http://localhost:3000/favicon.ico",
        },
      ],
      pageErrors: ["Error: boom\n    at y"],
    };

    expect(
      report([
        visit(shared),
        visit({
          ...shared,
          device: "phone",
          facts: {
            buttons: [],
            height: 800,
            links: [],
            overflow: { element: "<table>", pixels: 40 },
            url: "http://localhost:3000/forum",
          },
        }),
      ]).problems,
    ).toEqual([
      "scrolls sideways by 40px: <table> (phone only)",
      "uncaught Error: boom",
      "console error: broken widget",
      "request GET /api/x answered 500",
    ]);
  });

  it("names images that did not load once", () => {
    const shared = {
      brokenImages: [
        "http://localhost:3000/a.png",
        "http://localhost:3000/b.png",
        "https://cdn.example.com/c.png",
      ],
      failedRequests: [
        { method: "GET", status: 404, url: "http://localhost:3000/a.png" },
        { method: "GET", status: 404, url: "https://cdn.example.com/c.png" },
      ],
    };

    expect(
      report([visit(shared), visit({ ...shared, device: "phone" })]).problems,
    ).toEqual([
      "request GET /a.png answered 404",
      "image did not load: /b.png",
      "image did not load: https://cdn.example.com/c.png",
    ]);
  });

  it("expects refusals for a guest only", () => {
    const refused = visit({
      consoleErrors: [
        "\u001b[34m[VitNode - API]\u001b[0m \u001b[31m403\u001b[0m - /api/me",
      ],
      failedRequests: [
        { method: "GET", status: 403, url: "http://localhost:3000/api/me" },
      ],
      status: 403,
    });

    expect(report([refused])).toMatchObject({
      notes: ["refuses guests. Open it with --as <account>"],
      problems: [],
    });
    expect(report([refused], true).problems).toEqual([
      "the page answered 403",
      "request GET /api/me answered 403",
    ]);
  });

  it("shows where a page redirects, which a signed-in account should not see", () => {
    const facts = {
      buttons: [],
      height: 800,
      links: [],
      overflow: null,
      url: "http://localhost:3000/login?returnTo=%2Fforum",
    };

    expect(renderPages([report([visit({ facts })])])).toEqual([
      "/forum -> /login?returnTo=%2Fforum  200  ok",
    ]);
    expect(report([visit({ facts })], true).problems).toHaveLength(1);
  });

  it("names the buttons of a feature's page, as a desktop shows them", () => {
    const facts = {
      buttons: ["Ask to meet", "Delete"],
      height: 800,
      links: [],
      overflow: null,
      url: "http://localhost:3000/animals/1",
    };
    const path = "/animals/1";

    expect(
      renderPages([
        reportPage(
          path,
          [
            visit({ facts, path }),
            visit({
              device: "phone",
              facts: { ...facts, buttons: ["Leo"] },
              path,
            }),
          ],
          { origins: [ORIGIN.origin], signedIn: true },
        ),
      ]),
    ).toEqual(["/animals/1  200  ok  buttons: Ask to meet, Delete"]);
  });

  it("says who opened a page when there are several visitors", () => {
    expect(
      renderPages([
        reportPage("/forum", [visit()], {
          origins: [ORIGIN.origin],
          signedIn: true,
          who: "Leo",
        }),
      ]),
    ).toEqual(["/forum as Leo  200  ok"]);
  });

  it("recognises pages rendered without data by the rate limit", () => {
    expect(wasLimited(visit())).toBe(false);
    expect(
      wasLimited(visit({ consoleErrors: ["[VitNode - API] 429 - /api/x"] })),
    ).toBe(true);
  });
});

describe("readVisitors", () => {
  const read = (line: string) =>
    readVisitors(line.split(" ").filter(Boolean), new Set(["--port", "-p"]));

  it("gives each account the paths after it, and a guest those before", () => {
    expect(read("/ --as leo /forum /blog --as=nora /admin")).toEqual([
      { paths: ["/"], who: null },
      { paths: ["/forum", "/blog"], who: "leo" },
      { paths: ["/admin"], who: "nora" },
    ]);
    expect(read("--as leo /forum")).toEqual([
      { paths: ["/forum"], who: "leo" },
    ]);
  });

  it("applies a single account behind every path to all of them", () => {
    expect(read("/ /forum --as leo")).toEqual([
      { paths: ["/", "/forum"], who: "leo" },
    ]);
    expect(read("--as leo")).toEqual([{ paths: [], who: "leo" }]);
  });

  it("does not take the value of another option for a path", () => {
    expect(read("-p 4000 /forum --port 5000 --try --plain")).toEqual([
      { paths: ["/forum"], who: null },
    ]);
  });

  it("refuses an account with nothing to open, next to others", () => {
    expect(() => read("--as leo /forum --as nora")).toThrow(
      "--as nora has no paths after it.",
    );
  });
});

describe("renderTrial", () => {
  const line = { label: "forum", text: "member: topic" };

  it("prints what was tried and every problem", () => {
    expect(
      renderTrial({
        causes: ["x is undefined"],
        result: {
          inventory: "5 members and 1 topic",
          lines: [line, { label: "/ideas", text: "ideas: add" }],
          problems: ["POST /api/x as a guest: expected 401, got 500"],
        },
      }),
    ).toEqual({
      lines: [
        "Tried through the API as temporary members, then rolled back:",
        "  forum   member: topic",
        "  /ideas  ideas: add",
        "On the site, as before: 5 members and 1 topic",
        "! POST /api/x as a guest: expected 401, got 500",
        "  the API logged: x is undefined",
      ],
      problems: 1,
    });
  });

  it("stays short on a site with many features", () => {
    const { lines } = renderTrial({
      result: { lines: Array.from({ length: 30 }, () => line), problems: [] },
    });

    expect(lines).toHaveLength(14);
    expect(lines.at(-1)).toBe("  and 18 parts more");
  });

  it("shows only the features the run is about, but every problem", () => {
    const result = {
      lines: [line, { label: "/ideas", text: "ideas: add" }],
      problems: ["POST /api/forum as a guest: expected 401, got 500"],
    };

    expect(renderTrial({ result }, { features: ["ideas"] })).toEqual({
      lines: [
        "Tried through the API (/api/features/ideas/<table>, then /<id>/<action>) as temporary members, then rolled back:",
        "  /ideas  ideas: add",
        "  Also tried: forum",
        "Administrators also manage it at /admin/features/ideas",
        "! POST /api/forum as a guest: expected 401, got 500",
      ],
      problems: 1,
    });
  });

  it("calls a run without a trial fine only when nobody asked for one", () => {
    const skipped = { skipped: "the database is on db" };

    expect(renderTrial(skipped)).toEqual({
      lines: ["! Nothing was tried: the database is on db."],
      problems: 1,
    });
    expect(renderTrial(skipped, { isRequired: false })).toEqual({
      lines: ["Pages only, nothing was tried: the database is on db."],
      problems: 0,
    });
  });
});

describe("consoleText", () => {
  it("fills in placeholders and drops styles", () => {
    expect(
      consoleText([
        { type: "string", value: "%cFailed %s" },
        { type: "string", value: "color: red" },
        { type: "string", value: "twice" },
        { description: "Error: x", type: "object" },
      ]),
    ).toBe("Failed twice Error: x");
  });
});

describe("contact sheet", () => {
  it.each([1, 2, 3, 4, 6, 9, 12])("fits %i pages in 1600 pixels", count => {
    const { captureHeight, columns, scale } = planSheet(count);
    const rows = Math.ceil(count / columns);

    expect(columns * ((1280 + 390) * scale + 12 + 16) + 16).toBeLessThanOrEqual(
      1601,
    );
    expect(rows * (captureHeight * scale + 26 + 16) + 16).toBeLessThanOrEqual(
      1601,
    );
    expect(captureHeight).toBeGreaterThanOrEqual(843);
  });

  it.each([1, 2, 3, 4])("shows long pages when there are %i", count => {
    const { captureHeight, scale } = planSheet(count);

    expect(captureHeight).toBeGreaterThanOrEqual(1600);
    expect(scale).toBeGreaterThanOrEqual(0.45);
  });

  it("escapes captions", () => {
    expect(
      sheetHtml(
        [{ caption: "/?q=<script>", failed: false, visits: [] }],
        planSheet(1),
      ),
    ).not.toContain("<script>");
  });
});

describe("usefulTail", () => {
  it("drops colors, blank lines and library frames", () => {
    expect(
      usefulTail(
        "\u001b[31mError: no database\u001b[0m\n\n    at run (node:internal/x:1:1)\n    at load (/app/src/a.ts:1:1)\n",
      ),
    ).toEqual(["Error: no database", "    at load (/app/src/a.ts:1:1)"]);
  });
});
