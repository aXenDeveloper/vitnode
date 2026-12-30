import type { ContentPublicPerson } from "@vitnode/api/content/public-person";
import type { RichTextDocument } from "@vitnode/api/content/rich-text";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "@testing-library/react";
import { setSessionData } from "@vitnode/core/tanstack/auth";
import { IntlProvider } from "use-intl";
import { vi } from "vitest";

import type { Conversation } from "@/contract/conversations";
import type { ChatMessage, MessagePage } from "@/contract/messages";
import type { ViewerProfile } from "@/contract/settings";

import { zodChatsPreferences, zodPublicSettings } from "@/contract/settings";
import en from "@/locales/en.json";

/** The signed-in member of browser tests; `PEER` is whoever they write with. */
export const VIEWER = 1;
export const PEER = 2;
export const CHAT = 10;
/** Every fixture's clock starts here. */
export const START = new Date("2026-03-10T12:00:00.000Z");

export const person = (
  id: number,
  change: Partial<ContentPublicPerson> = {},
): ContentPublicPerson => ({
  avatarColor: "#335577",
  avatarUrl: null,
  id,
  name: `Member ${id}`,
  nameCode: `member-${id}`,
  role: { color: null, prefix: null },
  ...change,
});

export const body = (text: string): RichTextDocument => ({
  content: [{ content: [{ text, type: "text" }], type: "paragraph" }],
  type: "doc",
});

/** A message of the peer. Its id and minute follow from the sequence. */
export const message = (
  sequence: number,
  change: Partial<ChatMessage> = {},
): ChatMessage => ({
  body: body(`text ${sequence}`),
  clientId: null,
  context: null,
  conversationId: CHAT,
  createdAt: new Date(START.getTime() + sequence * 60_000).toISOString(),
  editableUntil: null,
  editedAt: null,
  files: [],
  id: 100 + sequence,
  isDeleted: false,
  isForwarded: false,
  isIgnored: false,
  isPinned: false,
  mentionsMe: false,
  reactions: [],
  replyTo: null,
  senderId: PEER,
  sequence,
  system: null,
  version: 1,
  ...change,
});

export const messagePage = (
  messages: ChatMessage[],
  change: Partial<MessagePage> = {},
): MessagePage => ({
  hasAfter: false,
  hasBefore: false,
  messages,
  mutation: 1,
  people: {},
  ...change,
});

type ConversationChange = Partial<
  Omit<Conversation, "capabilities" | "viewer">
> & {
  capabilities?: Partial<Conversation["capabilities"]>;
  viewer?: Partial<Conversation["viewer"]>;
};

/** A direct conversation with everything allowed and all of it read. */
export const conversation = ({
  capabilities,
  viewer,
  ...change
}: ConversationChange = {}): Conversation => ({
  avatarUrl: null,
  createdAt: START.toISOString(),
  description: null,
  id: CHAT,
  kind: "direct",
  lastMessage: null,
  lastMessageAt: START.toISOString(),
  lastSequence: 0,
  maxMembers: null,
  memberCount: 2,
  members: [VIEWER, PEER].map(userId => ({
    joinedAt: START.toISOString(),
    role: "member" as const,
    userId,
  })),
  mutation: 1,
  name: null,
  ownerId: null,
  peerId: PEER,
  people: { [PEER]: person(PEER), [VIEWER]: person(VIEWER) },
  receipts: [],
  requestExpiresAt: null,
  shareHistory: true,
  status: "open",
  unreadCount: 0,
  unreadMentions: 0,
  version: 1,
  ...change,
  capabilities: {
    aiBlock: null,
    aiScope: "scope-1",
    canDeleteAny: false,
    canInvite: false,
    canManageGroup: false,
    canMentionAll: false,
    canPin: true,
    canReact: true,
    canReopen: false,
    canSchedule: true,
    canSummarize: true,
    canTranslate: true,
    canUpload: true,
    canWrite: true,
    isTextOnly: false,
    maxFileMb: 5,
    maxLength: 2000,
    writeBlock: null,
    ...capabilities,
  },
  viewer: {
    isArchived: false,
    isMarkedUnread: false,
    isPinned: false,
    lastReadSequence: 0,
    mutedUntil: null,
    notificationMode: "all",
    notificationOverride: null,
    role: "member",
    translationMode: "manual",
    translationOverride: null,
    ...viewer,
  },
});

export const profile = ({
  limits,
  preferences,
  settings,
}: {
  limits?: Partial<ViewerProfile["limits"]>;
  preferences?: Partial<ViewerProfile["preferences"]>;
  settings?: Partial<ViewerProfile["settings"]>;
} = {}): ViewerProfile => ({
  limits: {
    active: 0,
    canCreateGroups: true,
    canModerateGlobal: false,
    canPinGlobal: false,
    canPostGlobal: true,
    canReadGlobal: true,
    canSchedule: true,
    canSilenceGlobal: false,
    canStart: true,
    canSummarize: true,
    canTranslate: true,
    canUpload: true,
    canUse: true,
    maxActive: null,
    maxFileMb: 5,
    maxGroupMembers: 50,
    maxLength: 2000,
    maxOwnedGroups: null,
    newPerDay: null,
    nextStartAt: null,
    ownedGroups: 0,
    startedToday: 0,
    ...limits,
  },
  preferences: { ...zodChatsPreferences.parse({}), ...preferences },
  settings: { ...zodPublicSettings.parse({}), ...settings },
  timeZone: "UTC",
});

export interface ApiCall {
  body: unknown;
  query: Record<string, string>;
  /** Such as `GET messages/10/changes`. */
  route: string;
}

/** An answer, or what makes one from the request. A `Response` goes out as it is. */
type Answer = ((call: ApiCall) => unknown) | object;

/**
 * Answers the chats API at `fetch`, by route. A route without an answer is a
 * lost connection. Returns every request that was made.
 */
export const stubApi = (answers: Record<string, Answer>): ApiCall[] => {
  const calls: ApiCall[] = [];
  vi.stubGlobal("fetch", async (url: URL | string, init: RequestInit = {}) => {
    const { pathname, searchParams } = new URL(url);
    const call: ApiCall = {
      body: typeof init.body === "string" ? JSON.parse(init.body) : null,
      query: Object.fromEntries(searchParams),
      route: `${init.method} ${pathname.replace("/api/@vitnode/chats/", "")}`,
    };
    calls.push(call);
    const answer = answers[call.route];
    if (!answer) throw new TypeError("Failed to fetch");
    const result: unknown = await (typeof answer === "function"
      ? answer(call)
      : answer);
    init.signal?.throwIfAborted();

    return result instanceof Response ? result : Response.json(result ?? null);
  });

  return calls;
};

/**
 * The API's refusal, as `stubApi` answers it. With `settle()` use any status but
 * 403, for which the core fetcher loads a module first.
 */
export const refusal = (
  status: number,
  details: { code: string; limit?: number; retryAt?: string },
): Response => Response.json(details, { status });

/** One upload in progress, answered by the test. */
export interface Upload {
  answer: (status: number, body: unknown) => void;
  fail: () => void;
  isAborted: boolean;
  progress: (loaded: number, total: number) => void;
  url: string;
}

/** Stands in for `XMLHttpRequest`: uploads wait until the test answers them. */
export const stubUploads = (): Upload[] => {
  const uploads: Upload[] = [];
  class FakeRequest extends EventTarget {
    responseText = "";
    status = 0;
    upload = new EventTarget();
    withCredentials = false;
    #upload: null | Upload = null;
    #url = "";

    abort() {
      if (this.#upload) this.#upload.isAborted = true;
      this.#end("abort");
    }

    open(_method: string, url: URL | string) {
      this.#url = String(url);
    }

    send() {
      this.#upload = {
        answer: (status, answer) => {
          this.status = status;
          this.responseText =
            typeof answer === "string" ? answer : JSON.stringify(answer);
          this.#end("load");
        },
        fail: () => this.#end("error"),
        isAborted: false,
        progress: (loaded, total) => {
          this.upload.dispatchEvent(
            Object.assign(new Event("progress"), {
              lengthComputable: true,
              loaded,
              total,
            }),
          );
        },
        url: this.#url,
      };
      uploads.push(this.#upload);
    }

    #end(type: string) {
      this.dispatchEvent(new Event(type));
      this.dispatchEvent(new Event("loadend"));
    }
  }
  vi.stubGlobal("XMLHttpRequest", FakeRequest);

  return uploads;
};

/** A query client of a browser where `viewerId` is signed in; `null` is a guest. */
export const createBrowser = (viewerId: null | number = VIEWER) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { refetchOnMount: false, retry: false } },
  });
  const signIn = (id: null | number) => {
    setSessionData(queryClient, {
      user: id === null ? null : { id },
    } as Parameters<typeof setSessionData>[1]);
  };
  signIn(viewerId);

  return {
    queryClient,
    signIn,
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <IntlProvider locale="en" messages={en} timeZone="UTC">
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      </IntlProvider>
    ),
  };
};

/** Whether the browser window is in front with this tab showing. */
export const setLooking = (isLooking: boolean): void => {
  vi.spyOn(document, "hasFocus").mockReturnValue(isLooking);
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(
    isLooking ? "visible" : "hidden",
  );
};

/**
 * Lets requests that were answered reach the screen, and what the screen then
 * asks for, under fake timers. The clock moves on by a few milliseconds.
 */
export const settle = async (): Promise<void> => {
  for (let render = 0; render < 4; render += 1) {
    // oxlint-disable-next-line no-await-in-loop -- one render after the other.
    await act(async () => {
      // Reading a refusal alone takes several turns.
      for (let turn = 0; turn < 10; turn += 1) {
        // oxlint-disable-next-line no-await-in-loop -- one turn after the other.
        await vi.advanceTimersByTimeAsync(0);
      }
      // What a timer schedules in turn is due a millisecond later.
      await vi.advanceTimersByTimeAsync(1);
    });
  }
};
