import type { RichTextNode } from "@vitnode/api/content/rich-text";

import {
  and,
  desc,
  eq,
  inArray,
  isNull,
  lt,
  notInArray,
  or,
  type SQL,
  sql,
} from "drizzle-orm";

import type { ChatFile, SearchResult } from "@/contract/messages";

import { chats_files, chats_messages, chats_pins } from "@/database/messages";

import type { Access } from "./access";
import type { Db } from "./viewer";

import { visibleMessages } from "./access";
import { toChatFile } from "./files";
import { MESSAGE_COLUMNS, type MessageRow } from "./message-row";
import { allOf } from "./where";

const PAGE_SIZE = 30;
const SNIPPET_BEFORE = 40;
const SNIPPET_MAX = 160;
const MAX_WORDS = 10;

/** What the viewer can find here: in their sight and still saying something. */
const findable = (db: Db, { conversation, relations, viewer }: Access): SQL => {
  const ignored = conversation.kind === "direct" ? [] : [...relations.ignored];

  return allOf(
    eq(chats_messages.conversationId, conversation.id),
    isNull(chats_messages.deletedAt),
    isNull(chats_messages.system),
    visibleMessages(db, viewer.id),
    ignored.length > 0
      ? or(
          isNull(chats_messages.senderId),
          notInArray(chats_messages.senderId, ignored),
        )
      : undefined,
  );
};

const parseCursor = (cursor: string | undefined): null | number =>
  /^\d{1,10}$/.test(cursor ?? "") ? Number(cursor) : null;

const wordsOf = (text: string): string[] =>
  (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, MAX_WORDS);

/** The part of a message around its first match. `text` never holds spoilers. */
const snippetOf = (text: string, words: readonly string[]): string => {
  const line = text.replace(/\s+/g, " ").trim();
  const lower = line.toLowerCase();
  const found = words
    .map(word => lower.indexOf(word))
    .filter(index => index >= 0);
  const start = Math.max(0, Math.min(...found, lower.length) - SNIPPET_BEFORE);
  const from = found.length === 0 ? 0 : start;
  const part = line.slice(from, from + SNIPPET_MAX);

  return `${from > 0 ? "…" : ""}${part.trim()}${from + SNIPPET_MAX < line.length ? "…" : ""}`;
};

/** Messages with every word of `q`, or one starting with it, newest first. */
export const searchMessages = async (
  db: Db,
  access: Access,
  { cursor, q }: { cursor?: string; q: string },
): Promise<{ nextCursor: null | string; results: SearchResult[] }> => {
  const words = wordsOf(q);
  if (words.length === 0) return { nextCursor: null, results: [] };
  const query = words.map(word => `${word}:*`).join(" & ");
  const before = parseCursor(cursor);
  const rows = await db
    .select({
      createdAt: chats_messages.createdAt,
      id: chats_messages.id,
      senderId: chats_messages.senderId,
      sequence: chats_messages.sequence,
      text: chats_messages.text,
    })
    .from(chats_messages)
    .where(
      and(
        findable(db, access),
        sql`${chats_messages.search} @@ to_tsquery('simple', ${query})`,
        before === null ? undefined : lt(chats_messages.sequence, before),
      ),
    )
    .orderBy(desc(chats_messages.sequence))
    .limit(PAGE_SIZE + 1);
  const page = rows.slice(0, PAGE_SIZE);

  return {
    nextCursor:
      rows.length > page.length ? String(page.at(-1)?.sequence) : null,
    results: page.map(row => ({
      createdAt: row.createdAt.toISOString(),
      messageId: row.id,
      senderId: row.senderId,
      sequence: row.sequence,
      snippet: snippetOf(row.text, words),
    })),
  };
};

/** Pinned messages the viewer can see, the latest pin first. */
export const loadPins = async (
  db: Db,
  access: Access,
): Promise<MessageRow[]> => {
  const rows = await db
    .select(MESSAGE_COLUMNS)
    .from(chats_messages)
    .innerJoin(chats_pins, eq(chats_pins.messageId, chats_messages.id))
    .where(findable(db, access))
    .orderBy(desc(chats_pins.createdAt), desc(chats_pins.messageId));

  return rows;
};

export type SharedKind = "file" | "image" | "link";

export interface SharedItem {
  createdAt: string;
  file: ChatFile | null;
  messageId: number;
  senderId: null | number;
  sequence: number;
  url: null | string;
}

/** Web addresses a body links to, without the ones behind a spoiler. */
const linksOf = (node: RichTextNode): string[] => {
  const marks = node.marks ?? [];
  const own = marks.some(mark => mark.type === "spoiler")
    ? []
    : marks.flatMap(mark => {
        const href: unknown =
          mark.type === "link" ? mark.attrs?.href : undefined;

        return typeof href === "string" && /^https?:/i.test(href) ? [href] : [];
      });

  return [...own, ...(node.content ?? []).flatMap(linksOf)];
};

/** Images, files or links from messages the viewer can see, newest first. */
export const loadShared = async (
  db: Db,
  access: Access,
  { cursor, kind }: { cursor?: string; kind: SharedKind },
): Promise<{ items: SharedItem[]; nextCursor: null | string }> => {
  const before = parseCursor(cursor);
  if (kind === "link") {
    const rows = await db
      .select({
        body: chats_messages.body,
        createdAt: chats_messages.createdAt,
        messageId: chats_messages.id,
        senderId: chats_messages.senderId,
        sequence: chats_messages.sequence,
      })
      .from(chats_messages)
      .where(
        and(
          findable(db, access),
          sql`jsonb_path_exists(${chats_messages.body}, '$.**.marks[*] ? (@.type == "link")')`,
          before === null ? undefined : lt(chats_messages.sequence, before),
        ),
      )
      .orderBy(desc(chats_messages.sequence))
      .limit(PAGE_SIZE + 1);
    const page = rows.slice(0, PAGE_SIZE);

    return {
      items: page.flatMap(({ body, createdAt, ...row }) =>
        [...new Set(body ? linksOf(body) : [])].map(url => ({
          ...row,
          createdAt: createdAt.toISOString(),
          file: null,
          url,
        })),
      ),
      nextCursor:
        rows.length > page.length ? String(page.at(-1)?.sequence) : null,
    };
  }

  const rows = await db
    .select({
      createdAt: chats_messages.createdAt,
      file: chats_files,
      messageId: chats_messages.id,
      senderId: chats_messages.senderId,
      sequence: chats_messages.sequence,
    })
    .from(chats_files)
    .innerJoin(chats_messages, eq(chats_messages.id, chats_files.messageId))
    .where(
      and(
        eq(chats_files.conversationId, access.conversation.id),
        findable(db, access),
        inArray(
          chats_files.kind,
          kind === "image" ? ["image"] : ["document", "archive"],
        ),
        before === null ? undefined : lt(chats_files.id, before),
      ),
    )
    .orderBy(desc(chats_files.id))
    .limit(PAGE_SIZE + 1);
  const page = rows.slice(0, PAGE_SIZE);

  return {
    items: page.map(({ createdAt, file, ...row }) => ({
      ...row,
      createdAt: createdAt.toISOString(),
      file: toChatFile(file),
      url: null,
    })),
    nextCursor: rows.length > page.length ? String(page.at(-1)?.file.id) : null,
  };
};
