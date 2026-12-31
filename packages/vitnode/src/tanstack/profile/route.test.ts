import type { QueryClient } from "@tanstack/react-query";

import { isNotFound } from "@tanstack/react-router";
import { createTranslator } from "use-intl";
import { describe, expect, it } from "vitest";

import type { UserProfile } from "@/views/profile/profile-query";

import { ProfileRequestError } from "@/views/profile/profile-query";
import { buildConfig } from "@/vitnode.config";

import { loadProfileRoute } from "./route";

buildConfig({
  i18n: { defaultLocale: "en", locales: [{ code: "en", name: "English" }] },
  metadata: { title: "VitNode" },
  plugins: [],
});

const profile: UserProfile = {
  avatarColor: "3b82f6",
  avatarUrl: null,
  coverUrl: null,
  createdAt: "2025-11-15T12:18:00.109Z",
  headline: null,
  id: 1,
  name: "aXen",
  nameCode: "aXen",
  role: { color: null, id: 4, name: [], prefix: null },
  secondaryRoles: [],
};

const messages = {
  core: {
    profile: {
      metaDesc: "See {name}'s profile (@{nameCode}).",
      title: "{name}'s profile",
    },
  },
};

/** The translator the runtime hands a loader, over the namespaces the route declared. */
const t = createTranslator({ locale: "en", messages }) as unknown as (
  key: string,
  values?: Record<string, unknown>,
) => string;

const clientAnswering = (
  answer: () => Promise<UserProfile>,
  viewer: null | { id: number; isModerator?: boolean } = null,
): { queryClient: QueryClient; requested: unknown[][] } => {
  const requested: unknown[][] = [];

  return {
    queryClient: {
      getQueryData: () => ({ user: viewer }),
      // Never settles: the loader must not wait for the timeline.
      infiniteQuery: async ({ queryKey }: { queryKey: readonly unknown[] }) => {
        requested.push([...queryKey]);

        return await new Promise(() => undefined);
      },
      query: async ({ queryKey }: { queryKey: readonly unknown[] }) => {
        requested.push([...queryKey]);
        if (queryKey[0] === "vitnode" && queryKey[1] === "profile") {
          return await answer();
        }

        return await Promise.resolve(null);
      },
    } as unknown as QueryClient,
    requested,
  };
};

const load = async (
  nameCode: string,
  answer: () => Promise<UserProfile>,
  viewer: null | { id: number; isModerator?: boolean } = null,
) => {
  const { queryClient, requested } = clientAnswering(answer, viewer);
  const data = await loadProfileRoute({
    locale: "en",
    nameCode,
    queryClient,
    t,
  });

  return { data, requested };
};

describe("a handle that cannot be a profile", () => {
  it.each(["", "a/b", "who?", "a".repeat(300)])(
    "is a 404 before anything is fetched: %j",
    async nameCode => {
      const { queryClient, requested } = clientAnswering(
        async () => await Promise.reject(new Error("must not be called")),
      );

      await expect(
        loadProfileRoute({ locale: "en", nameCode, queryClient, t }),
      ).rejects.toSatisfy(isNotFound);
      expect(requested).toEqual([]);
    },
  );
});

describe("a profile the API does not have", () => {
  it("is the route's not-found, not an error screen", async () => {
    const { queryClient } = clientAnswering(
      async () => await Promise.reject(new ProfileRequestError(404, "nobody")),
    );

    await expect(
      loadProfileRoute({ locale: "en", nameCode: "nobody", queryClient, t }),
    ).rejects.toSatisfy(isNotFound);
  });

  it.each([429, 502])(
    "propagates %i rather than dressing it as a 404",
    async status => {
      const error = new ProfileRequestError(status, "aXen");
      const { queryClient } = clientAnswering(
        async () => await Promise.reject(error),
      );

      await expect(
        loadProfileRoute({ locale: "en", nameCode: "aXen", queryClient, t }),
      ).rejects.toBe(error);
    },
  );
});

describe("a profile that exists", () => {
  it("warms header, content count, presence and block status while streaming the timeline", async () => {
    const { requested } = await load(
      "aXen",
      async () => await Promise.resolve(profile),
    );

    expect(requested).toEqual([
      ["vitnode", "profile", "aXen"],
      ["search", "timeline", "public", null, 1, "en"],
      ["vitnode", "user-blocks", "status", null, 1],
      ["search", "facets", { authorIds: "1", lang: "en", profile: "1" }],
      ["vitnode", "profile-fields", 1, "public"],
      ["vitnode", "presence", "guest", "user", 1],
    ]);
  });

  it("also warms follow state for a signed-in viewer visiting another member", async () => {
    const { requested } = await load(
      "aXen",
      async () => await Promise.resolve(profile),
      { id: 42 },
    );

    expect(requested).toContainEqual([
      "content-follow",
      42,
      "core.member",
      "1",
    ]);
    expect(requested).toContainEqual(["vitnode", "presence", 42, "user", 1]);
    // Private custom answers are warmed per viewer, never for a guest.
    expect(requested).toContainEqual([
      "vitnode",
      "profile-fields",
      1,
      "viewer",
      42,
    ]);
  });

  it("titles the page after the member, as the API spells them", async () => {
    const { data } = await load(
      "aXen",
      async () =>
        await Promise.resolve({ ...profile, name: "Maciej", nameCode: "aXen" }),
    );

    expect(data).toEqual({
      description: "See Maciej's profile (@aXen).",
      nameCode: "aXen",
      openGraph: { title: "Maciej", type: "profile" },
      title: "Maciej's profile",
    });
  });
});
