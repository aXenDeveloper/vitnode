import { BookOpenIcon } from "@phosphor-icons/react/ssr";
import { dehydrate, hydrate, QueryClient } from "@tanstack/react-query";
import { join } from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";

import { offenders, SRC_ROOT } from "@/tests/import-graph";

import type { MiddlewareConfigState } from "../auth/middleware-config";

import { buildConfig, getVitNodeConfig } from "../../vitnode.config";
import {
  DEFERRED_MIDDLEWARE_CONFIG,
  knownMiddlewareConfig,
  middlewareConfigQueryOptions,
  UNKNOWN_MIDDLEWARE_CONFIG,
} from "../auth/middleware-config";
import { resetAuthTransport, setAuthTransport } from "../auth/transport";
import { configureIntl, resetIntlRuntime } from "../i18n/runtime";
import { prepareHeaderSearch } from "../search/header-search-messages";
import { configureSearchSources, getSearchSources } from "../search/sources";
import { loadMainShell, navigationIntlQueryOptions } from "./header";

buildConfig({
  i18n: { defaultLocale: "en", locales: [{ code: "en", name: "English" }] },
  metadata: { title: "VitNode" },
  plugins: [],
});

let sessionReads = 0;

const unreachable = () => {
  throw new Error("the shell loaders call no mutation");
};

setAuthTransport({
  cancelDeletionSignIn: unreachable,
  changePasswordFromReset: unreachable,
  completeSso: unreachable,
  finishAdminPasskeySignIn: unreachable,
  finishMfaRotation: unreachable,
  finishMfaSignIn: unreachable,
  finishPasskeySignIn: unreachable,
  linkSso: unreachable,
  readSession: async () => {
    sessionReads += 1;

    return await Promise.resolve({ user: null });
  },
  requestPasswordReset: unreachable,
  resendEmailVerification: unreachable,
  signIn: unreachable,
  signOut: unreachable,
  signUp: unreachable,
  startAdminPasskeySignIn: unreachable,
  startPasskeySignIn: unreachable,
  startSso: unreachable,
  verifyEmail: unreachable,
});

const KNOWN_CONFIG = knownMiddlewareConfig({
  ai: { models: [] },
  isEmail: false,
  passkeys: false,
  password: true,
  sso: [],
});

const PRERENDERING = { isPrerendering: () => true };

const shellContext = (config: MiddlewareConfigState) => {
  const queryClient = new QueryClient();
  queryClient.setQueryData(middlewareConfigQueryOptions().queryKey, config);
  queryClient.setQueryData(navigationIntlQueryOptions("en").queryKey, {
    locale: "en",
    messages: {},
  });

  return { locale: "en", queryClient };
};

const messageReads: string[][] = [];

beforeEach(() => {
  sessionReads = 0;
  messageReads.length = 0;
  configureIntl({
    fetchMessages: async ({ locale, namespaces }) => {
      messageReads.push([...namespaces]);

      return await Promise.resolve({ locale, messages: {} });
    },
    i18n: { defaultLocale: "en", locales: [{ code: "en", name: "English" }] },
  });
});

afterEach(resetIntlRuntime);
afterAll(resetAuthTransport);

describe("loadMainShell", () => {
  it.each([true, false])(
    "hydrates search labels before the first focus (shared render: %s)",
    async shared => {
      const previous = getSearchSources();
      configureSearchSources([
        {
          icon: BookOpenIcon,
          id: "docs",
          labelKey: "site.search.docs",
          namespace: "site.search",
          search: unreachable,
        },
      ]);
      try {
        const server = shellContext(KNOWN_CONFIG);
        await loadMainShell(server, { isPrerendering: () => shared });
        expect(messageReads).toEqual([
          ["core.global", "core.search", "core.tags", "site.search"],
        ]);

        const browser = new QueryClient();
        hydrate(browser, dehydrate(server.queryClient));
        await prepareHeaderSearch({
          locale: server.locale,
          queryClient: browser,
        });
        expect(messageReads).toHaveLength(1);
      } finally {
        configureSearchSources(previous);
      }
    },
  );

  it("renders the header for the visitor, so it reads the session", async () => {
    await loadMainShell(shellContext(KNOWN_CONFIG));

    expect(sessionReads).toBe(1);
  });

  it("leaves the visitor out of a prerendered page", async () => {
    await loadMainShell(shellContext(KNOWN_CONFIG), PRERENDERING);

    expect(sessionReads).toBe(0);
  });

  it("ships the header without asking the API for the navigation", async () => {
    const context = shellContext(KNOWN_CONFIG);

    await loadMainShell(context, PRERENDERING);

    expect(
      context.queryClient.getQueryData(middlewareConfigQueryOptions().queryKey),
    ).toEqual(DEFERRED_MIDDLEWARE_CONFIG);
  });

  it("renders the fallback header outside a prerender", async () => {
    await expect(
      loadMainShell(shellContext(UNKNOWN_MIDDLEWARE_CONFIG)),
    ).resolves.toBeUndefined();
  });
});

it("separates configured navigation keys across apps and locales", () => {
  const config = getVitNodeConfig();
  try {
    buildConfig({
      ...config,
      navigation: { header: [{ href: "/", title: "site.first.home" }] },
    });
    expect(navigationIntlQueryOptions("en").queryKey).toContain("site.first");
    expect(navigationIntlQueryOptions("pl").queryKey).toContain("pl");
    buildConfig({
      ...config,
      navigation: { header: [{ href: "/", title: "site.second.home" }] },
    });
    const key = navigationIntlQueryOptions("pl").queryKey;
    expect(key).toContain("site.second");
    expect(key).not.toContain("site.first");
  } finally {
    buildConfig(config);
  }
});

it.each(["header.tsx", "root-providers.tsx"])(
  "%s keeps dialog surfaces out of the shared shell",
  file => {
    const entry = join(SRC_ROOT, "tanstack/layout", file);
    expect(
      offenders(
        entry,
        ["@base-ui/react/alert-dialog", "@base-ui/react/dialog"],
        SRC_ROOT,
        {
          dynamic: false,
        },
      ),
    ).toEqual([]);
  },
);
