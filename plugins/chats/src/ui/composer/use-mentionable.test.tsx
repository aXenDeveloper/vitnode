import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { Conversation } from "@/contract/conversations";

import {
  CHAT,
  conversation,
  createBrowser,
  person,
  settle,
  START,
  stubApi,
  VIEWER,
} from "@/tests/browser";

import { MentionSourceContext, useMentionable } from "./use-mentionable";

const member = (userId: number) => ({
  joinedAt: START.toISOString(),
  role: "member" as const,
  userId,
});
const ZOE = person(2, { fullName: "Zoë Lund", name: "river" });
const DANA = person(3, { name: "Dana" });
/** Named in the conversation, but not in it any more. */
const GONE = person(4, { name: "Damian" });

const search = (query: string, current: Conversation) => {
  const { wrapper: Wrapper } = createBrowser();

  return renderHook(() => useMentionable(query), {
    wrapper: ({ children }) => (
      <Wrapper>
        <MentionSourceContext
          value={{
            canMentionAll: false,
            conversation: current,
            viewerId: VIEWER,
          }}
        >
          {children}
        </MentionSourceContext>
      </Wrapper>
    ),
  }).result;
};
const group = (change: Parameters<typeof conversation>[0] = {}) =>
  conversation({
    kind: "group",
    memberCount: 3,
    members: [VIEWER, ZOE.id, DANA.id].map(member),
    people: Object.fromEntries(
      [person(VIEWER), ZOE, DANA, GONE].map(item => [item.id, item]),
    ),
    ...change,
  });

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it.each([
  ["", ["Dana", "river"]],
  ["da", ["Dana"]],
  ["zoe", ["river"]],
  ["lund", ["river"]],
  ["ana", []],
])("offers current members other than the viewer for %j", (query, names) => {
  expect(search(query, group()).current.people.map(item => item.name)).toEqual(
    names,
  );
});

it("reads the rest of a group's members before it offers them", async () => {
  const LEO = person(5, { name: "Leo" });
  stubApi({
    [`GET conversations/${CHAT}/members`]: ({
      query,
    }: {
      query: Record<string, string>;
    }) =>
      query.cursor
        ? { members: [member(LEO.id)], nextCursor: null, people: { 5: LEO } }
        : {
            members: [member(DANA.id)],
            nextCursor: "next",
            people: { 3: DANA },
          },
  });
  const result = search("le", group({ memberCount: 60 }));
  expect(result.current.people).toEqual([]);

  await settle();

  expect(result.current.people).toEqual([LEO]);
});
