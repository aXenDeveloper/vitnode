import { QueryClient } from "@tanstack/react-query";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

import { offenders, SRC_ROOT } from "@/tests/import-graph";

import type { MiddlewareConfigState } from "../auth/middleware-config";

import { buildConfig, getVitNodeConfig } from "../../vitnode.config";
import {
  DEFERRED_MIDDLEWARE_CONFIG,
  knownMiddlewareConfig,
  middlewareConfigQueryOptions,
  UNKNOWN_MIDDLEWARE_CONFIG,
} from "../auth/middleware-config";
import { setAuthTransport } from "../auth/transport";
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

beforeEach(() => {
  sessionReads = 0;
});

describe("loadMainShell", () => {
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
