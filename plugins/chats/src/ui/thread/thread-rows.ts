import type { ChatMessage } from "@/contract/messages";

import type { OutgoingMessage } from "./outbox";

/** Messages of one sender this close together read as one group. */
const GROUP_GAP_MS = 5 * 60_000;

interface RowBase {
  key: string;
}

export interface MessageRow extends RowBase {
  /** First and last of a run by one sender: name on the first, avatar and time on the last. */
  isFirst: boolean;
  isLast: boolean;
  isOwn: boolean;
  message: ChatMessage;
  type: "message";
}

export interface OutgoingRow extends RowBase {
  isFirst: boolean;
  isLast: boolean;
  outgoing: OutgoingMessage;
  type: "outgoing";
}

export type ThreadRow =
  | (RowBase & { date: string; type: "day" })
  | (RowBase & { message: ChatMessage; type: "system" })
  | (RowBase & { type: "start" })
  | (RowBase & { type: "unread" })
  | MessageRow
  | OutgoingRow;

/**
 * A sent message keeps the key of its optimistic row, so the row is not
 * mounted again when the server's copy replaces it.
 */
export const messageKey = (
  message: Pick<ChatMessage, "clientId" | "id">,
): string =>
  message.clientId ? `client:${message.clientId}` : `message:${message.id}`;

const localDay = (iso: string) => new Date(iso).toDateString();

interface Entry {
  at: string;
  row: MessageRow | OutgoingRow | null;
  senderId: number | null;
}

const joins = (a: Entry | undefined, b: Entry | undefined): boolean =>
  !!a?.row &&
  !!b?.row &&
  a.senderId === b.senderId &&
  localDay(a.at) === localDay(b.at) &&
  Math.abs(Date.parse(b.at) - Date.parse(a.at)) <= GROUP_GAP_MS;

/**
 * The list as the screen shows it: day separators, the unread divider and
 * messages grouped by sender. `unreadAfter` is the boundary frozen when the
 * thread opened, or `null` for no divider.
 */
export const buildRows = ({
  hasBefore,
  messages,
  outgoing,
  unreadAfter,
  viewerId,
}: {
  hasBefore: boolean;
  messages: readonly ChatMessage[];
  outgoing: readonly OutgoingMessage[];
  unreadAfter: number | null;
  viewerId: number;
}): ThreadRow[] => {
  const rows: ThreadRow[] = [];
  const firstUnread =
    unreadAfter === null
      ? -1
      : messages.findIndex(
          message =>
            message.sequence > unreadAfter &&
            message.senderId !== viewerId &&
            !message.system,
        );
  // At the top of a partial history the real boundary may be further up.
  const unreadId =
    firstUnread === -1 || (firstUnread === 0 && hasBefore)
      ? null
      : messages[firstUnread].id;

  const entries: Entry[] = [
    ...messages.map(message => ({
      at: message.createdAt,
      row: message.system
        ? null
        : ({
            isFirst: true,
            isLast: true,
            isOwn: message.senderId === viewerId,
            key: messageKey(message),
            message,
            type: "message",
          } satisfies MessageRow),
      senderId: message.senderId,
    })),
    ...outgoing.map(item => ({
      at: item.createdAt,
      row: {
        isFirst: true,
        isLast: true,
        key: `client:${item.clientId}`,
        outgoing: item,
        type: "outgoing",
      } satisfies OutgoingRow,
      senderId: viewerId,
    })),
  ];

  if (!hasBefore && entries.length > 0)
    rows.push({ key: "start", type: "start" });

  let day: string | null = null;
  for (const [index, entry] of entries.entries()) {
    const message = messages[index];
    const next = entries[index + 1];
    const nextId = messages[index + 1]?.id;
    const entryDay = localDay(entry.at);
    if (entryDay !== day) {
      // Above the oldest loaded message this day may go on. The row would also
      // hold the top of the list while older messages arrive under it.
      if (index > 0 || !hasBefore) {
        rows.push({ date: entry.at, key: `day:${entryDay}`, type: "day" });
      }
      day = entryDay;
    }

    const startsUnread = !!message && message.id === unreadId;
    if (startsUnread) rows.push({ key: "unread", type: "unread" });

    if (entry.row === null) {
      if (message) {
        rows.push({ key: messageKey(message), message, type: "system" });
      }
      continue;
    }
    entry.row.isFirst = startsUnread || !joins(entries[index - 1], entry);
    entry.row.isLast =
      (nextId !== undefined && nextId === unreadId) || !joins(entry, next);
    rows.push(entry.row);
  }

  return rows;
};
