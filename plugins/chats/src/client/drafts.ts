import type { RichTextDocument } from "@vitnode/api/content/rich-text";

import type { ChatMessage, ContentReference } from "@/contract/messages";

import { createStore, useStore } from "./store";
import { onViewerChange } from "./viewer";

/** What a member has written but not sent. */
export interface ThreadDraft {
  body: null | RichTextDocument;
  /** The page the message is about. */
  context?: ContentReference | null;
  /** The message it answers. Not its text: that may be gone when the thread opens again. */
  replyTo?: null | Pick<ChatMessage, "id" | "senderId" | "sequence">;
}

/** A place on screen to come back to: the message at the top and how far into it. */
export interface ScrollAnchor {
  messageId: number;
  offset: number;
  sequence: number;
  /** The `anchor` of the history window it was read in; `null` is the newest messages. */
  window: null | number;
}

/** A conversation, or a member who has none with the viewer yet. */
export type ThreadTarget = { conversationId: number } | { memberId: number };

const keyOf = (target: ThreadTarget): string =>
  "conversationId" in target
    ? `conversation:${target.conversationId}`
    : `member:${target.memberId}`;

// Drafts are private text: kept in memory only, never in web storage, and gone
// as soon as another member (or nobody) is signed in.
const drafts = createStore<ReadonlyMap<string, ThreadDraft>>(new Map());
const anchors = new Map<number, ScrollAnchor>();
onViewerChange(() => {
  drafts.set(new Map());
  anchors.clear();
});

export const readDraft = (target: ThreadTarget): null | ThreadDraft =>
  drafts.get().get(keyOf(target)) ?? null;

/** The draft as it changes, also when a shared page is added to it from outside the thread. */
export const useDraft = (target: ThreadTarget): null | ThreadDraft => {
  const key = keyOf(target);

  return useStore(drafts, state => state.get(key) ?? null, null);
};

/** Replaces a draft; `null` forgets it. */
export const writeDraft = (
  target: ThreadTarget,
  draft: null | ThreadDraft,
): void => {
  const key = keyOf(target);
  drafts.set(state => {
    if (!draft && !state.has(key)) return state;
    const next = new Map(state);
    if (draft) next.set(key, draft);
    else next.delete(key);

    return next;
  });
};

/** Moves a member's draft into the conversation the two have. What was already written there stays first. */
export const moveDraft = (memberId: number, conversationId: number): void => {
  const from = { memberId };
  const draft = readDraft(from);
  if (!draft) return;
  const held = readDraft({ conversationId });
  const written = [held?.body, draft.body].flatMap(body => body?.content ?? []);
  writeDraft(
    { conversationId },
    {
      body: written.length > 0 ? { content: written, type: "doc" } : null,
      context: draft.context ?? held?.context ?? null,
      replyTo: held?.replyTo ?? draft.replyTo ?? null,
    },
  );
  writeDraft(from, null);
};

/** Where a thread was scrolled when it was last closed or minimized; `null` is the newest message. */
export const readScrollAnchor = (conversationId: number): null | ScrollAnchor =>
  anchors.get(conversationId) ?? null;

export const writeScrollAnchor = (
  conversationId: number,
  anchor: null | ScrollAnchor,
): void => {
  if (anchor) anchors.set(conversationId, anchor);
  else anchors.delete(conversationId);
};
