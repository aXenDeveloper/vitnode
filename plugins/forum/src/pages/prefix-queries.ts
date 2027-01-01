import {
  type QueryClient,
  queryOptions,
  useQuery,
} from "@tanstack/react-query";
import {
  sessionQueryOptions,
  useSessionQuery,
} from "@vitnode/core/tanstack/auth";
import { fetcher } from "@vitnode/core/tanstack/fetcher";

import type { PrefixLabel, PrefixOptions } from "@/content/prefix";

import { zodPrefixLabel, zodPrefixOptions } from "@/content/prefix";
import { manifest } from "@/manifest.gen";

const all = [manifest.id, "prefixes"] as const;

export const prefixKeys = {
  all: () => all,
  topic: (topicId: number) => [...all, "topic", topicId] as const,
};

const readOptions = async (forumId?: number): Promise<PrefixOptions> => {
  const res = await fetcher({
    plugin: manifest.id,
    module: "forum",
    method: "get",
    path: "/prefixes",
    args: { query: { forumId } },
  });
  if (res.status !== 200) throw new Error("Loading the prefixes failed.");

  return zodPrefixOptions.parse(await res.json());
};

/** What one forum's prefix filter lists: the same for every reader. */
export const forumPrefixesQueryOptions = (forumId: number) =>
  queryOptions({
    queryFn: async () => await readOptions(forumId),
    queryKey: [...all, "forum", forumId] as const,
    staleTime: 60_000,
  });

/** What this member may choose in every forum, for the composer and moves. */
export const prefixOptionsQueryOptions = (userId: null | number) =>
  queryOptions({
    queryFn: async () => await readOptions(),
    queryKey: [...all, "options", userId] as const,
    staleTime: 60_000,
  });

export const usePrefixOptions = ({
  enabled = true,
}: { enabled?: boolean } = {}): PrefixOptions | undefined => {
  const userId = useSessionQuery().data?.user?.id ?? null;

  return useQuery({ ...prefixOptionsQueryOptions(userId), enabled }).data;
};

/** Warms {@link usePrefixOptions} in a loader. Never throws. */
export const loadPrefixOptions = async (
  queryClient: QueryClient,
): Promise<void> => {
  await queryClient
    .query(sessionQueryOptions())
    .then(
      async session =>
        await queryClient.query(
          prefixOptionsQueryOptions(session.user?.id ?? null),
        ),
    )
    .catch(() => null);
};

/** One topic's prefix, ready for its badge. */
export const topicPrefixQueryOptions = (topicId: number, read = fetcher) =>
  queryOptions({
    queryFn: async (): Promise<null | PrefixLabel> => {
      const res = await read({
        plugin: manifest.id,
        module: "forum",
        method: "get",
        path: "/topics/{id}/prefix",
        args: { params: { id: topicId } },
      });
      if (res.status !== 200) throw new Error("Loading the prefix failed.");

      return zodPrefixLabel.nullable().parse((await res.json()).prefix);
    },
    queryKey: prefixKeys.topic(topicId),
    staleTime: 60_000,
  });

export interface PrefixChoices {
  /** Every prefix the forum offers. */
  offered: PrefixLabel[];
  required: boolean;
  /** The ones this member may choose. */
  usable: PrefixLabel[];
}

/** A forum's prefixes in its own order; none while they load. */
export const prefixChoicesOf = (
  options: PrefixOptions | undefined,
  forumId: number,
): PrefixChoices => {
  const forum = options?.forums.find(item => item.forumId === forumId);
  const byId = new Map(options?.prefixes.map(prefix => [prefix.id, prefix]));
  const pick = (ids: number[] = []) => ids.flatMap(id => byId.get(id) ?? []);
  const usable = pick(forum?.usable);

  return {
    offered: pick(forum?.offered),
    // The server asks for one only from members who have something to choose.
    required: forum?.required === true && usable.length > 0,
    usable,
  };
};

/**
 * Whether a topic with `current` needs another prefix in the new forum: its
 * own is not offered there, or it has none where one is required.
 */
export const needsNewPrefix = (
  { offered, required }: PrefixChoices,
  current: null | number,
): boolean =>
  current === null ? required : offered.every(prefix => prefix.id !== current);

/** Sets or removes a topic's prefix as a moderator. */
export const saveTopicPrefix = async (
  topicId: number,
  prefix: null | number,
): Promise<{ waiting: boolean }> => {
  const res = await fetcher({
    plugin: manifest.id,
    module: "forum",
    method: "put",
    path: "/topics/{id}/prefix",
    args: { params: { id: topicId }, body: { prefix } },
  });
  if (res.status !== 200) throw new Error("Saving the prefix failed.");

  return await res.json();
};
