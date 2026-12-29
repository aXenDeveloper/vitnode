import { QueryClient } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";

import type { ChatMessage, MessageChanges } from "@/contract/messages";

import {
  body,
  CHAT,
  message,
  messagePage,
  person,
  START,
  stubApi,
  VIEWER,
} from "@/tests/browser";

import type { ThreadData } from "./queries";

import { threadQueryOptions } from "./queries";
import {
  mergeChanges,
  messagesOf,
  placeMessage,
  syncThread,
} from "./thread-cache";

const CHANGES = `GET messages/${CHAT}/changes`;
const { queryKey } = threadQueryOptions({
  conversationId: CHAT,
  viewerId: VIEWER,
});

const thread = (...pages: ReturnType<typeof messagePage>[]): ThreadData => ({
  pageParams: pages.map(() => ({})),
  pages,
});
const changes = (change: Partial<MessageChanges> = {}): MessageChanges => ({
  keptFrom: 0,
  messages: [],
  mutation: 2,
  people: {},
  removedIds: [],
  reset: false,
  ...change,
});
const sequences = (data: ThreadData | undefined) =>
  messagesOf(data).map(item => item.sequence);
const edited = (sequence: number, version: number): ChatMessage =>
  message(sequence, {
    body: body(`edit ${version}`),
    editedAt: START.toISOString(),
    version,
  });

const load = (data: ThreadData) => {
  const queryClient = new QueryClient();
  queryClient.setQueryData(queryKey, data);

  return {
    queryClient,
    read: () => queryClient.getQueryData<ThreadData>(queryKey),
  };
};

afterEach(() => {
  vi.unstubAllGlobals();
});

it("puts late messages in order and shows a repeated one once", () => {
  const start = thread(messagePage([message(1), message(4)]));

  const once = mergeChanges(
    start,
    changes({ messages: [message(5), message(3)] }),
  );
  const twice = mergeChanges(once, changes({ messages: [message(5)] }));

  expect(sequences(twice)).toEqual([1, 3, 4, 5]);
});

it("replaces an edited message and drops one the reader lost", () => {
  const next = mergeChanges(
    thread(messagePage([message(1), message(2)])),
    changes({ messages: [edited(2, 2)], removedIds: [message(1).id] }),
  );

  expect(messagesOf(next)).toEqual([edited(2, 2)]);
});

it("does not put an older version over a newer one", () => {
  const next = mergeChanges(
    thread(messagePage([edited(1, 3)])),
    changes({ messages: [edited(1, 2)] }),
  );

  expect(messagesOf(next)).toEqual([edited(1, 3)]);
});

it("leaves a new message out while the history before it is not loaded", () => {
  const next = mergeChanges(
    thread(messagePage([message(1), message(2)], { hasAfter: true })),
    changes({ messages: [message(90)], people: { 5: person(5) } }),
  );

  expect(sequences(next)).toEqual([1, 2]);
});

it("asks for changes since the oldest page it holds", async () => {
  const { queryClient, read } = load(
    thread(
      messagePage([message(1)], { mutation: 3 }),
      messagePage([message(2)], { mutation: 8 }),
    ),
  );
  const calls = stubApi({
    [CHANGES]: changes({ messages: [message(3)], mutation: 9 }),
  });

  await syncThread(queryClient, VIEWER, CHAT);

  expect(calls.map(call => call.query.since)).toEqual(["3"]);
  expect(sequences(read())).toEqual([1, 2, 3]);
  expect(read()?.pages.map(page => page.mutation)).toEqual([9, 9]);
});

it("asks once more, not once per event, for a burst during a request", async () => {
  const { queryClient, read } = load(thread(messagePage([message(1)])));
  const answers: ((value: MessageChanges) => void)[] = [];
  const calls = stubApi({
    [CHANGES]: async () =>
      await new Promise(resolve => {
        answers.push(resolve);
      }),
  });

  const all = Promise.all(
    Array.from({ length: 5 }, async () => {
      await syncThread(queryClient, VIEWER, CHAT);
    }),
  );
  await vi.waitFor(() => expect(answers).toHaveLength(1));
  answers[0](changes({ messages: [message(2)], mutation: 2 }));
  await vi.waitFor(() => expect(answers).toHaveLength(2));
  answers[1](changes({ messages: [message(3)], mutation: 3 }));
  await all;

  expect(calls.map(call => call.query.since)).toEqual(["1", "2"]);
  expect(sequences(read())).toEqual([1, 2, 3]);
});

it("reads the pages again when too much changed, and asks nothing for a closed thread", async () => {
  const { queryClient, read } = load(thread(messagePage([message(1)])));
  const calls = stubApi({ [CHANGES]: changes({ reset: true }) });

  await syncThread(queryClient, VIEWER, CHAT);
  expect(read()).toBeUndefined();

  await syncThread(queryClient, VIEWER, CHAT);
  expect(calls).toHaveLength(1);
});

it("places a sent message without skipping changes nobody has read yet", () => {
  const { queryClient, read } = load(
    thread(messagePage([message(1)], { mutation: 4 })),
  );

  placeMessage(queryClient, VIEWER, message(3, { senderId: VIEWER }));

  expect(sequences(read())).toEqual([1, 3]);
  expect(read()?.pages[0].mutation).toBe(4);
});

it.each<[string, ChatMessage[]]>([
  ["deleted", [message(1), message(2, { body: null, isDeleted: true })]],
  [
    "deleted after the edit",
    [message(1), { ...edited(2, 2), isDeleted: true }],
  ],
  ["removed", [message(1)]],
])(
  "does not bring back a message %s before its edit was answered",
  (_, now) => {
    const { queryClient, read } = load(thread(messagePage(now)));

    placeMessage(queryClient, VIEWER, edited(2, 2));

    expect(messagesOf(read())).toEqual(now);
  },
);

it("does not bring back a sent message that was hidden before its send was answered", async () => {
  const sent = message(41, { senderId: VIEWER });
  const { queryClient, read } = load(thread(messagePage([message(40), sent])));
  stubApi({ [CHANGES]: changes({ removedIds: [sent.id] }) });
  await syncThread(queryClient, VIEWER, CHAT);

  placeMessage(queryClient, VIEWER, sent);

  expect(sequences(read())).toEqual([40]);
});

it("lets go of quotes of a removed message, and names the range it shows and quotes", async () => {
  const quote = (id: number, sequence: number): ChatMessage["replyTo"] => ({
    id,
    preview: "said before",
    senderId: 2,
    sequence,
    state: "available",
  });
  const { queryClient, read } = load(
    thread(
      messagePage([
        message(5),
        message(6, { replyTo: quote(102, 2) }),
        message(7, { replyTo: quote(103, 3) }),
      ]),
    ),
  );
  const calls = stubApi({
    [CHANGES]: changes({
      messages: [message(7, { replyTo: quote(103, 3) })],
      removedIds: [102, 103],
    }),
  });

  await syncThread(queryClient, VIEWER, CHAT);

  expect(calls[0].query).toMatchObject({ from: "2", to: "7" });
  expect(messagesOf(read()).map(item => item.replyTo)).toEqual([
    null,
    { state: "unavailable" },
    { state: "unavailable" },
  ]);
});

it("lets go of messages deleted for their age, and of quotes of them", async () => {
  const { queryClient, read } = load(
    thread(
      messagePage([
        message(1),
        message(2),
        message(3, {
          replyTo: {
            id: 101,
            preview: "said long ago",
            senderId: 2,
            sequence: 1,
            state: "available",
          },
        }),
      ]),
    ),
  );
  stubApi({ [CHANGES]: changes({ keptFrom: 3 }) });

  await syncThread(queryClient, VIEWER, CHAT);

  expect(sequences(read())).toEqual([3]);
  expect(messagesOf(read())[0].replyTo).toEqual({ state: "unavailable" });
});

it.each<[string, number[], { hasAfter: boolean; hasBefore: boolean }]>([
  ["oldest", [1, 2], { hasAfter: true, hasBefore: false }],
  ["newest", [5, 6], { hasAfter: true, hasBefore: false }],
])(
  "goes on paging after every message of the %s page is gone",
  (_, gone, ends) => {
    const start = thread(
      messagePage([message(1), message(2)], { hasAfter: true }),
      messagePage([message(3), message(4)], {
        hasAfter: true,
        hasBefore: true,
      }),
      messagePage([message(5), message(6)], {
        hasAfter: true,
        hasBefore: true,
      }),
    );

    const next = mergeChanges(
      start,
      changes({ removedIds: gone.map(sequence => 100 + sequence) }),
    );

    expect(next.pages.every(page => page.messages.length > 0)).toBe(true);
    expect(next.pageParams).toHaveLength(next.pages.length);
    expect({
      hasAfter: next.pages.at(-1)?.hasAfter,
      hasBefore: next.pages[0].hasBefore,
    }).toEqual(ends);
  },
);

it("appends a new message after the newest page lost all of its own", () => {
  const emptied = mergeChanges(
    thread(
      messagePage([message(1)], { hasAfter: true }),
      messagePage([message(2)], { hasBefore: true }),
    ),
    changes({ removedIds: [102] }),
  );

  expect(
    sequences(mergeChanges(emptied, changes({ messages: [message(3)] }))),
  ).toEqual([1, 3]);
});

it("reads a window again when none of its messages are left but others are", async () => {
  const { queryClient, read } = load(
    thread(messagePage([message(1), message(2)], { hasAfter: true })),
  );
  const reset = vi.spyOn(queryClient, "resetQueries");
  stubApi({ [CHANGES]: changes({ keptFrom: 40 }) });
  await syncThread(queryClient, VIEWER, CHAT);
  expect(reset).toHaveBeenCalledWith({ exact: true, queryKey });

  reset.mockClear();
  queryClient.setQueryData(queryKey, thread(messagePage([message(41)])));
  stubApi({ [CHANGES]: changes({ removedIds: [141] }) });
  await syncThread(queryClient, VIEWER, CHAT);
  expect(reset).not.toHaveBeenCalled();
  expect(sequences(read())).toEqual([]);
});
