import type { ContentPublicPerson } from "@vitnode/api/content/public-person";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import React from "react";

import type { Conversation } from "@/contract/conversations";

import {
  globalParticipantsQueryOptions,
  membersQueryOptions,
  peopleOf,
} from "@/client/queries";

export type MentionPerson = ContentPublicPerson;

/** What the mention popup needs, since it renders outside the composer's props. */
export interface MentionSource {
  canMentionAll: boolean;
  conversation: Conversation | null;
  viewerId: number;
}

export const MentionSourceContext = React.createContext<MentionSource | null>(
  null,
);

const MAX_RESULTS = 8;

const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase();

const matches = (person: MentionPerson, term: string) =>
  [person.name, person.fullName ?? "", person.nameCode].some(name =>
    normalize(name)
      .split(/\s+/)
      .concat(normalize(name))
      .some(part => part.startsWith(term)),
  );

/** Members of this conversation whose name starts with `query`; in the global chat, recent posters. */
export const useMentionable = (query: string) => {
  const source = React.use(MentionSourceContext);
  const conversation = source?.conversation ?? null;
  const viewerId = source?.viewerId ?? 0;
  const isGlobal = conversation?.kind === "global";
  const needsMembers =
    conversation?.kind === "group" &&
    conversation.members.length < conversation.memberCount;

  const members = useInfiniteQuery({
    ...membersQueryOptions(viewerId, conversation?.id ?? 0),
    enabled: needsMembers,
  });
  const { fetchNextPage, hasNextPage, isFetchingNextPage } = members;
  React.useEffect(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [fetchNextPage, hasNextPage, isFetchingNextPage]);
  const participants = useQuery({
    ...globalParticipantsQueryOptions(viewerId),
    enabled: isGlobal,
  });

  const people = React.useMemo(() => {
    if (!conversation) return [];
    const term = normalize(query.trim());
    const all = isGlobal
      ? (participants.data?.people ?? {})
      : needsMembers
        ? { ...conversation.people, ...peopleOf(members.data?.pages) }
        : conversation.people;
    const memberIds = isGlobal
      ? null
      : new Set([
          ...conversation.members.map(member => member.userId),
          ...(members.data?.pages ?? []).flatMap(page =>
            page.members.map(member => member.userId),
          ),
        ]);

    return Object.values(all)
      .filter(
        person =>
          person.id !== viewerId &&
          (memberIds === null || memberIds.has(person.id)) &&
          (term === "" || matches(person, term)),
      )
      .toSorted((a, b) => a.name.localeCompare(b.name))
      .slice(0, MAX_RESULTS);
  }, [
    conversation,
    isGlobal,
    members.data,
    needsMembers,
    participants.data,
    query,
    viewerId,
  ]);

  return {
    canMentionAll: source?.canMentionAll ?? false,
    isPending:
      (needsMembers && members.isPending) ||
      (isGlobal && participants.isPending),
    people,
  };
};
