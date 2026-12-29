import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

import { setSessionData } from "../auth/session-query";
import * as transport from "../fetcher";
import * as render from "../prerender";
import {
  AUTO_TRANSLATE_DISABLED,
  autoTranslateSettingsQueryOptions,
} from "./query";
import { loadAutoTranslateSnapshot } from "./snapshot";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("loadAutoTranslateSnapshot", () => {
  it("keeps viewer settings and fingerprints out of shared HTML", async () => {
    vi.spyOn(render, "isSharedRenderRequest").mockReturnValue(true);
    const client = new QueryClient();
    const items = vi.fn(() => []);

    expect(
      await loadAutoTranslateSnapshot(client, { items, locale: "en" }),
    ).toBeNull();
    expect(items).not.toHaveBeenCalled();
    expect(client.getQueryCache().getAll()).toHaveLength(0);
  });

  it.each([false, true, undefined])(
    "skips a settings read only when the session rules out translation (models: %s)",
    async translationModelConfigured => {
      const client = new QueryClient();
      setSessionData(client, { translationModelConfigured, user: null });
      const fetch = vi
        .spyOn(transport, "fetcher")
        .mockRejectedValue(new Error("offline"));

      const settings = await client
        .query({
          ...autoTranslateSettingsQueryOptions(null),
          retry: false,
        })
        .catch(() => null);

      expect(fetch).toHaveBeenCalledTimes(
        translationModelConfigured === false ? 0 : 1,
      );
      expect(settings).toEqual(
        translationModelConfigured === false ? AUTO_TRANSLATE_DISABLED : null,
      );
    },
  );

  it.each([false, true])(
    "only fingerprints when translation is enabled (%s)",
    async enabled => {
      vi.spyOn(render, "isSharedRenderRequest").mockReturnValue(false);
      const client = new QueryClient();
      setSessionData(client, { user: null });
      const settings = { ...AUTO_TRANSLATE_DISABLED, enabled };
      client.setQueryData(
        autoTranslateSettingsQueryOptions(null).queryKey,
        settings,
      );
      const items = vi.fn(() => []);

      expect(
        await loadAutoTranslateSnapshot(client, { items, locale: "en" }),
      ).toEqual({
        items: [],
        locale: "en",
        response: null,
        settings,
      });
      expect(items).toHaveBeenCalledTimes(enabled ? 1 : 0);
    },
  );
});
