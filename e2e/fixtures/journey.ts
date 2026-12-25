import {
  test as base,
  type BrowserContext,
  type BrowserContextOptions,
  expect,
  type Page,
} from "@playwright/test";

import { type JourneyId, journeyOf } from "../catalog.ts";
import { type Account, type ApiClient, nextAddress, Site } from "./site.ts";

export { expect };

interface Visitor {
  external: string[];
  page: Page;
  role: string;
}

interface VisitorOptions extends BrowserContextOptions {
  /** Start signed in. Leave it out to sign in through the page. */
  as?: Account;
  /** With `as`: signed in to the AdminCP too. */
  staff?: boolean;
}

interface JourneyFixtures {
  site: Site;
  /**
   * A browser of one person: cookies, storage and address of their own.
   * `role` names them in a failure report.
   */
  visitor: (role: string, options?: VisitorOptions) => Promise<Page>;
}

/**
 * Waits until React answers for the forms and buttons on the page. A click
 * before that is the browser's own, and the server-rendered page gives no
 * other sign that it became interactive.
 */
const interactive = async (page: Page): Promise<void> => {
  await page.waitForFunction(() => {
    const attached = (element: Element) =>
      Object.keys(element).some(key => key.startsWith("__reactProps$"));

    return [
      document.documentElement,
      ...document.querySelectorAll("main form, main button, header button"),
    ].every(attached);
  });
};

/**
 * The cookies of a signed-in client, for a browser. The AdminCP ends a session
 * whose last tab is gone, so the browser also gets the sign of life that
 * signing in through the page would have left.
 */
const browserState = async (client: ApiClient, origin: string) => {
  const { cookies } = await client.context.storageState();

  return {
    cookies,
    origins: [
      {
        localStorage: [
          { name: "vitnode:admin-tab-heartbeat", value: String(Date.now()) },
        ],
        origin,
      },
    ],
  };
};

/** `goto` and `reload` that end when the page can be used. */
const waitForInteractivity = (page: Page): void => {
  const goto = page.goto.bind(page);
  const reload = page.reload.bind(page);
  page.goto = async (...args) => {
    const response = await goto(...args);
    if (response?.headers()["content-type"]?.includes("text/html")) {
      await interactive(page);
    }

    return response;
  };
  page.reload = async (...args) => {
    const response = await reload(...args);
    await interactive(page);

    return response;
  };
};

const test = base.extend<JourneyFixtures>({
  // eslint-disable-next-line no-empty-pattern -- Playwright reads the pattern.
  site: async ({}, use) => {
    const site = await Site.create();
    await use(site);
    await site.remove();
  },
  visitor: async ({ browser, contextOptions, site }, use, info) => {
    const visitors: Visitor[] = [];
    const contexts: BrowserContext[] = [];
    await use(async (role, { as: account, staff, ...options } = {}) => {
      const signedIn = account
        ? staff
          ? await site.staff(account)
          : account.api
        : null;
      const context = await browser.newContext({
        ...contextOptions,
        baseURL: site.origin,
        extraHTTPHeaders: { "x-forwarded-for": nextAddress() },
        storageState: signedIn
          ? await browserState(signedIn, site.origin)
          : undefined,
        ...options,
      });
      contexts.push(context);
      const external: string[] = [];
      // Nothing outside this machine is part of a journey.
      await context.route(
        url => url.protocol.startsWith("http") && url.origin !== site.origin,
        async route => {
          external.push(new URL(route.request().url()).origin);
          await route.abort("blockedbyclient");
        },
      );
      const page = await context.newPage();
      waitForInteractivity(page);
      visitors.push({ external, page, role });

      return page;
    });

    if (info.status !== info.expectedStatus) {
      // The last page of each role, before its context goes. Paths only: a
      // query can hold a one-time token.
      const seen = visitors.map(({ external, page, role }) => ({
        external: [...new Set(external)],
        role,
        route: page.url().startsWith("http")
          ? new URL(page.url()).pathname
          : page.url(),
      }));
      await info.attach("visitors", {
        body: JSON.stringify(seen),
        contentType: "application/json",
      });
      const last = visitors.at(-1);
      if (last) {
        const body = await last.page
          .screenshot({
            // One-time codes and passwords never reach an image.
            mask: [
              last.page.locator(
                "input[type=password], input[autocomplete=one-time-code]",
              ),
            ],
          })
          .catch(() => null);
        if (body) {
          await info.attach("screenshot", { body, contentType: "image/png" });
        }
      }
      await info.attach("server", {
        body: await site.log().catch(() => ""),
        contentType: "text/plain",
      });
    }
    await Promise.all(contexts.map(async context => context.close()));
  },
});

type Body = Parameters<typeof test>[2];

/** Defines the browser test of one catalog entry. */
export const journey = (id: JourneyId, body: Body): void => {
  const { areas, tier, title } = journeyOf(id);
  test(
    `${id} ${title}`,
    { tag: [`@${id}`, `@${tier}`, ...areas.map(area => `@area-${area}`)] },
    body,
  );
};

/** Names a phase, so a failure says how far the journey got. */
export const step = test.step;

/** Keeps a screenshot of synthetic data in the report of a passing run. */
export const keepScreenshot = async (
  page: Page,
  name: string,
): Promise<void> => {
  await test.info().attach(`evidence:${name}`, {
    body: await page.screenshot({ animations: "disabled" }),
    contentType: "image/png",
  });
};
