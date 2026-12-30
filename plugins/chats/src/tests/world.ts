import type {
  RichTextDocument,
  RichTextNode,
} from "@vitnode/api/content/rich-text";
import type { EnvVitNode } from "@vitnode/api/middlewares/global.middleware";
import type { Table } from "drizzle-orm";
import type { Context } from "hono";

import { core_user_account_holds } from "@vitnode/api/database/account-holds";
import { core_role_settings } from "@vitnode/api/database/role-settings";
import { core_roles } from "@vitnode/api/database/roles";
import { core_user_blocks } from "@vitnode/api/database/user-blocks";
import { core_users } from "@vitnode/api/database/users";
import { core_moderation_sanctions } from "@vitnode/api/database/warnings";
import { CacheModel } from "@vitnode/api/lib/cache";
import { MemoryCacheStore } from "@vitnode/api/lib/cache-memory";
import { HTTPException } from "hono/http-exception";
import { vi } from "vitest";

import type { ChatsErrorBody } from "@/contract/errors";
import type { ChatsServerMessage } from "@/contract/live";
import type { ChatsPreferences, ChatsSettings } from "@/contract/settings";
import type { ConversationKind } from "@/contract/values";

import {
  type Access,
  type ConversationRow,
  loadAccess,
} from "@/api/lib/access";
import { chats_conversations, chats_members } from "@/database/conversations";
import { chats_preferences, chats_settings } from "@/database/settings";
import { manifest } from "@/manifest.gen";

import { type Answer, createFakeDb } from "./fake-db";

/** Whoever acts in a test. The others are ids 2 and up. */
export const VIEWER = { id: 1, roleId: 20 };
const PEER_ROLE = 21;

interface Block {
  level: "block" | "ignore";
  other: number;
  owner: number;
}

export interface WorldOptions {
  blocks?: Block[];
  conversation?: Partial<ConversationRow>;
  /** Accounts on hold. */
  held?: number[];
  kind?: ConversationKind;
  /** The viewer's own row in the conversation. */
  member?: Partial<typeof chats_members.$inferSelect>;
  /** Upload limits of the viewer's role, in kilobytes. Uploads without limits by default. */
  uploads?: Partial<
    Pick<
      typeof core_roles.$inferSelect,
      "allowUploadFiles" | "maxStorageForSubmit" | "totalMaxStorage"
    >
  >;
  /** Active members. Leave the viewer out to make them an outsider. */
  members?: number[];
  preferences?: Record<number, Partial<ChatsPreferences>>;
  /** Stored role settings of the viewer's role and of everyone else's. */
  roles?: { peer?: Record<string, unknown>; viewer?: Record<string, unknown> };
  sanctions?: Record<number, string>;
  settings?: Partial<ChatsSettings>;
  tables?: [Table, Answer][];
  /** Every account that exists. Defaults to the members and the viewer. */
  users?: number[];
}

/** A site with one conversation, its members and what they chose. */
export const createWorld = ({
  blocks = [],
  conversation = {},
  held = [],
  kind = "direct",
  member = {},
  members = [VIEWER.id, 2],
  preferences = {},
  roles = {},
  sanctions = {},
  settings = {},
  tables = [],
  uploads = {},
  users = [...new Set([VIEWER.id, ...members])],
}: WorldOptions = {}) => {
  const conversationRow = {
    closedById: null,
    deletedAt: null,
    directHighId: kind === "direct" ? 2 : null,
    directLowId: kind === "direct" ? 1 : null,
    id: 5,
    initiatorId: VIEWER.id,
    kind,
    lastSequence: 40,
    mutation: 90,
    ownerId: null,
    requestExpiresAt: null,
    status: "open",
    ...conversation,
  };
  const memberRows = members.map(userId => ({
    conversationId: 5,
    id: 100 + userId,
    lastDeliveredSequence: 0,
    lastReadSequence: 0,
    markedUnread: false,
    mutedUntil: null,
    notificationMode: null,
    role: "member",
    state: "active",
    userId,
    visibleAfter: 0,
    visibleUntil: null,
    ...(userId === VIEWER.id ? member : {}),
  }));
  const roleRows = (roleId: number, values: Record<string, unknown> = {}) =>
    Object.entries(values).map(([key, value]) => ({ key, roleId, value }));

  const fake = createFakeDb([
    [chats_conversations, [conversationRow]],
    [
      chats_members,
      // A whole row is only ever read for the viewer.
      fields =>
        fields
          ? memberRows
          : memberRows.filter(row => row.userId === VIEWER.id),
    ],
    [chats_settings, [{ revision: 3, values: settings }]],
    [
      chats_preferences,
      Object.entries(preferences).map(([userId, values]) => ({
        aiGlobal: false,
        aiPrivate: false,
        aiRevision: 0,
        allowDirect: true,
        allowInvites: true,
        shareReceipts: true,
        shareTyping: true,
        ...values,
        userId: Number(userId),
        values,
      })),
    ],
    [
      core_users,
      users.map(id => ({
        id,
        name: `Member ${id}`,
        nameCode: `member-${id}`,
        roleId: id === VIEWER.id ? VIEWER.roleId : PEER_ROLE,
        secondaryRoleId: null,
      })),
    ],
    [core_user_blocks, blocks],
    [core_user_account_holds, held.map(userId => ({ userId }))],
    [
      core_moderation_sanctions,
      Object.entries(sanctions).map(([userId, type]) => ({
        endsAt: null,
        id: 1,
        startsAt: new Date(0),
        type,
        userId: Number(userId),
      })),
    ],
    [
      core_role_settings,
      [
        ...roleRows(VIEWER.roleId, roles.viewer),
        ...roleRows(PEER_ROLE, roles.peer),
      ],
    ],
    [
      core_roles,
      // A lookup of the administrators' role selects only the id.
      fields =>
        fields
          ? []
          : [
              {
                allowUploadFiles: true,
                editorUploadKinds: [],
                id: VIEWER.roleId,
                maxStorageForSubmit: null,
                totalMaxStorage: null,
                ...uploads,
              },
            ],
    ],
    ...tables,
  ]);

  const sent: { data: ChatsServerMessage; userId: number }[] = [];
  const rooms: { data: ChatsServerMessage; room: string }[] = [];
  const upload = vi.fn(async (options: { file: File }) =>
    Promise.resolve({
      id: 77,
      mimeType: options.file.type,
      name: options.file.name,
      size: options.file.size,
    }),
  );
  const variables: Record<string, unknown> = {
    admin: null,
    audit: { record: vi.fn(async () => Promise.resolve()) },
    core: { personalInformationFields: [] },
    db: fake.db,
    events: { emit: vi.fn(async () => Promise.resolve()) },
    log: { error: vi.fn(async () => Promise.resolve()) },
    plugin: { id: manifest.id },
    queue: { dispatch: vi.fn(async () => Promise.resolve({ id: 1 })) },
    realtime: {
      broadcast: vi.fn(),
      sendToUsers: (_: unknown, messages: typeof sent) => {
        sent.push(...messages);
      },
      toRoom: (room: string, _: unknown, data: ChatsServerMessage) => {
        rooms.push({ data, room });
      },
    },
    storage: { supportsPrivateFiles: () => true, upload },
    user: VIEWER,
  };
  const c = {
    get: (key: string) => variables[key],
    req: { method: "POST", raw: new Request("http://localhost/") },
    set: (key: string, value: unknown) => {
      variables[key] = value;
    },
  } as unknown as Context<EnvVitNode>;
  variables.cache = new CacheModel(null, c, new MemoryCacheStore());

  return {
    ...fake,
    /** The viewer's access, as every chats route loads it. */
    access: async (): Promise<Access> =>
      await loadAccess(c, fake.db, { conversationId: 5, viewer: VIEWER }),
    c,
    /** What the open global chats were sent. */
    rooms,
    /** What members' own connections were sent. */
    sent,
    upload,
    /** What the global middleware would have set, for a test that calls a route. */
    variables,
  };
};

/** The refusal `run` ends with, or `null` when it goes through. */
export const refusalOf = async (
  run: () => unknown,
): Promise<({ status: number } & ChatsErrorBody) | null> => {
  try {
    await run();

    return null;
  } catch (error) {
    if (!(error instanceof HTTPException) || !error.res) throw error;

    return {
      status: error.status,
      ...((await error.res.clone().json()) as ChatsErrorBody),
    };
  }
};

/** A document of one paragraph of the given text and nodes. */
export const doc = (
  ...content: (RichTextNode | string)[]
): RichTextDocument & { content: RichTextNode[] } => ({
  content: [
    {
      content: content.map(node =>
        typeof node === "string" ? { text: node, type: "text" } : node,
      ),
      type: "paragraph",
    },
  ],
  type: "doc",
});
