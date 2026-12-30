import { createWebSocketChannel } from "@vitnode/api/ws/types";

/**
 * What a browser sends over the shared socket. Only things that are lost
 * without harm: messages, reads and settings go over HTTP. `tab` is a random
 * id per browser tab, because all tabs share one connection.
 */
export type ChatsClientMessage =
  | { conversationId: number; isTyping: boolean; type: "typing" }
  | { tab: string; type: "global.join" }
  | { tab: string; type: "global.leave" };

interface ChatsEventBase {
  conversationId: number;
  /** Random per event, the same for every recipient: use it to handle one event once per browser. */
  eventId: string;
}

/** How an incoming message concerns its recipient; the server has already applied blocks and ignores. */
export interface IncomingMessageSignal {
  actorId: number;
  kind: "direct" | "global" | "group";
  messageId: number;
  /** A real mention node for this member, or an allowed @all. */
  isMention: boolean;
  sentAt: string;
}

/**
 * What the server pushes. Events carry ids and counters, never message text:
 * the browser reads the change over HTTP, where access is checked again.
 */
export type ChatsServerMessage =
  | (ChatsEventBase & {
      /** Set for a new message the recipient may be alerted about. */
      incoming?: IncomingMessageSignal;
      mutation: number;
      /** What the reader may see of older messages changed too: read the loaded pages again. */
      reload?: true;
      /** Messages of the conversation changed: read `GET …/changes?since=`. */
      type: "messages";
    })
  | (ChatsEventBase & {
      /** Its members, settings, status or the viewer's state changed: read it and the inbox again. */
      type: "conversation";
    })
  | (ChatsEventBase & {
      deliveredSequence: number;
      readSequence: number;
      type: "receipt";
      userId: number;
    })
  | (ChatsEventBase & {
      expiresAt: string;
      isTyping: boolean;
      type: "typing";
      userId: number;
    })
  /** The viewer lost access: drop everything loaded of it. */
  | (ChatsEventBase & { type: "revoked" })
  /** Requests, invitations, preferences or limits changed: refresh the badge, inbox and profile. */
  | { eventId: string; type: "account" }
  /** The site's chats settings changed, such as the global chat going on or off. */
  | { eventId: string; type: "settings" }
  | { eventId: string; type: "global.joined" }
  | { eventId: string; type: "global.refused" };

/** The plugin's one channel on the shared WebSocket. */
export const chatsChannel = createWebSocketChannel<
  ChatsClientMessage,
  ChatsServerMessage
>({ pluginId: "@vitnode/chats", module: "chats", id: "live" });

export const GLOBAL_ROOM = "@vitnode/chats:global";
