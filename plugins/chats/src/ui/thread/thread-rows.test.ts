import { expect, it } from "vitest";

import type { ChatMessage } from "@/contract/messages";

import { body, message, START, VIEWER } from "@/tests/browser";

import type { OutgoingMessage } from "./outbox";
import type { ThreadRow } from "./thread-rows";

import { buildRows } from "./thread-rows";

const HOUR = 3_600_000;
const at = (ms: number) => new Date(START.getTime() + ms).toISOString();
const system = (sequence: number): ChatMessage =>
  message(sequence, {
    body: null,
    senderId: null,
    system: { actorId: 3, targetId: null, type: "member_joined", value: null },
  });
const waiting = (clientId: string, createdAt: string): OutgoingMessage => ({
  clientId,
  createdAt,
  error: null,
  files: [],
  input: { body: body("hello"), clientId },
  replyTo: null,
  status: "sending",
});
const rowsOf = (change: Partial<Parameters<typeof buildRows>[0]>) =>
  buildRows({
    hasBefore: false,
    messages: [],
    outgoing: [],
    unreadAfter: null,
    viewerId: VIEWER,
    ...change,
  });
/** `1` alone, `1-` first, `-2-` in the middle and `-3` last of a group. */
const outline = (rows: ThreadRow[]) =>
  rows.map(row => {
    if (row.type !== "message" && row.type !== "outgoing") {
      return row.type === "system"
        ? `system ${row.message.sequence}`
        : row.type;
    }
    const name =
      row.type === "message" ? row.message.sequence : row.outgoing.clientId;

    return `${row.isFirst ? "" : "-"}${name}${row.isLast ? "" : "-"}`;
  });

it("groups messages of one sender that follow each other closely", () => {
  const messages = [
    message(1),
    message(2),
    message(3),
    message(4, { senderId: VIEWER }),
    message(5, { createdAt: at(20 * 60_000) }),
    message(6, { createdAt: at(26 * 60_000) }),
  ];

  expect(outline(rowsOf({ messages }))).toEqual([
    "start",
    "day",
    "1-",
    "-2-",
    "-3",
    "4",
    "5",
    "6",
  ]);
});

it("breaks a group at a system line, at midnight and at the unread divider", () => {
  const midnight = new Date(2026, 2, 11).getTime() - START.getTime();
  const messages = [
    message(1),
    system(2),
    message(3),
    message(4),
    message(5, { createdAt: at(midnight - 1000) }),
    message(6, { createdAt: at(midnight + 1000) }),
  ];

  expect(
    outline(rowsOf({ hasBefore: true, messages, unreadAfter: 3 })),
  ).toEqual(["1", "system 2", "3", "unread", "4", "5", "day", "6"]);
});

it.each<[string, ChatMessage[], boolean, string[]]>([
  [
    "above the first message of someone else, not the member's own",
    [message(1), message(2, { senderId: VIEWER }), system(3), message(4)],
    false,
    ["start", "day", "1", "2", "system 3", "unread", "4"],
  ],
  [
    "nowhere when only the member's own are new",
    [message(1), message(2, { senderId: VIEWER })],
    false,
    ["start", "day", "1", "2"],
  ],
  [
    "nowhere while the real start of unread may not be loaded",
    [message(8), message(9)],
    true,
    ["8-", "-9"],
  ],
  [
    "at the top once all of the history is loaded",
    [message(8), message(9)],
    false,
    ["start", "day", "unread", "8-", "-9"],
  ],
])("puts the unread divider %s", (_where, messages, hasBefore, expected) => {
  expect(outline(rowsOf({ hasBefore, messages, unreadAfter: 1 }))).toEqual(
    expected,
  );
});

it("puts what is being sent last and keeps its row once the server has it", () => {
  const sent = message(2, {
    clientId: "client-1",
    createdAt: at(HOUR),
    senderId: VIEWER,
  });
  const before = rowsOf({
    messages: [message(1)],
    outgoing: [waiting("client-1", at(HOUR)), waiting("client-2", at(HOUR))],
  });
  const after = rowsOf({
    messages: [message(1), sent],
    outgoing: [waiting("client-2", at(HOUR))],
  });

  expect(outline(before).slice(-2)).toEqual(["client-1-", "-client-2"]);
  expect(outline(after).slice(-2)).toEqual(["2-", "-client-2"]);
  expect(after.map(row => row.key)).toEqual(before.map(row => row.key));
});

it("names no day above the oldest loaded message while that day may go on", () => {
  const messages = [message(8), message(9, { createdAt: at(24 * HOUR) })];

  expect(outline(rowsOf({ hasBefore: true, messages }))).toEqual([
    "8",
    "day",
    "9",
  ]);
  expect(outline(rowsOf({ messages }))).toEqual([
    "start",
    "day",
    "8",
    "day",
    "9",
  ]);
});
