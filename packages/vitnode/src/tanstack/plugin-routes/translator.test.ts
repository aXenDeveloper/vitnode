import type { QueryClient } from "@tanstack/react-query";

import { describe, expect, it, vi } from "vitest";

import type { PluginRouteSpec } from "./specs";

import { pluginRouteTranslator } from "./translator";

const specWith = (namespaces: string[]): PluginRouteSpec =>
  ({
    namespaces,
    route: { id: "@acme/notes:page#/notes" },
  }) as PluginRouteSpec;

const clientWith = (messages: unknown) =>
  ({
    query: vi.fn(async () => await Promise.resolve({ messages })),
  }) as unknown as QueryClient;

const NOTES = {
  "@acme/notes": {
    home: { greeting: "Cześć {name}", title: "Notatki" },
  },
};

/**
 * `head` runs outside the React tree, so it translates through this instead of
 * `useTranslations`.
 */
describe("a route's translator", () => {
  it("translates a full dotted key", async () => {
    const t = await pluginRouteTranslator(specWith(["@acme/notes.home"]), {
      locale: "pl",
      queryClient: clientWith(NOTES),
    });

    expect(t("@acme/notes.home.title")).toBe("Notatki");
  });

  it("interpolates values", async () => {
    const t = await pluginRouteTranslator(specWith(["@acme/notes.home"]), {
      locale: "pl",
      queryClient: clientWith(NOTES),
    });

    expect(t("@acme/notes.home.greeting", { name: "Ada" })).toBe("Cześć Ada");
  });

  /** The loader warms the messages before `load` and `head` run. */
  it("asks for exactly the namespaces the route declared", async () => {
    const queryClient = clientWith(NOTES);

    await pluginRouteTranslator(specWith(["@acme/notes.home"]), {
      locale: "pl",
      queryClient,
    });

    expect(queryClient.query).toHaveBeenCalledTimes(1);
    expect(
      (queryClient.query as unknown as ReturnType<typeof vi.fn>).mock
        .calls[0][0].queryKey,
      // Exactly what the spec carries: `core.global` is added upstream, by
      // `pluginRouteMessageNamespaces`, not here.
    ).toEqual(["vitnode", "intl", "pl", "@acme/notes.home"]);
  });

  /** Echoing the key back would ship it in a `<title>`. */
  it("refuses to translate for a route that declared no messages", async () => {
    const t = await pluginRouteTranslator(specWith([]), {
      locale: "pl",
      queryClient: clientWith(NOTES),
    });

    expect(() => t("@acme/notes.home.title")).toThrow(/declares no `messages`/);
  });

  it("names the namespace to add when it refuses", async () => {
    const t = await pluginRouteTranslator(specWith([]), {
      locale: "pl",
      queryClient: clientWith(NOTES),
    });

    expect(() => t("@acme/notes.home.title")).toThrow(/@acme\/notes\.home/);
  });
});
