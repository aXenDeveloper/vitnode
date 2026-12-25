import type { Conversation } from "@/contract/conversations";
import type { ChatMessage } from "@/contract/messages";

import type { MessageAction } from "./message-menu";

import { hasBodyText } from "../message/rich-text";
import { copyableText } from "./message-text";

export const canEditNow = (message: ChatMessage): boolean =>
  message.editableUntil !== null &&
  !message.isDeleted &&
  new Date(message.editableUntil).getTime() > Date.now();

/** What the menu offers for one message. The server checks each of them again. */
export const actionsFor = (
  message: ChatMessage,
  {
    conversation: { capabilities, viewer },
    isTranslated,
    viewerId,
  }: {
    conversation: Pick<Conversation, "capabilities" | "viewer">;
    isTranslated: boolean;
    viewerId: number;
  },
): ReadonlySet<MessageAction> => {
  const actions = new Set<MessageAction>();
  if (message.isDeleted || message.system) return actions;
  const isOwn = message.senderId === viewerId;
  if (capabilities.canWrite) actions.add("reply");
  if (copyableText(message.body) !== "") actions.add("copy");
  if (isOwn && canEditNow(message) && hasBodyText(message.body)) {
    actions.add("edit");
  }
  if (capabilities.canPin) actions.add(message.isPinned ? "unpin" : "pin");
  actions.add("forward");
  if (
    !isOwn &&
    !isTranslated &&
    capabilities.canTranslate &&
    viewer.translationMode !== "off" &&
    hasBodyText(message.body)
  ) {
    actions.add("translate");
  }
  actions.add("select");
  if (!isOwn && message.senderId !== null) actions.add("report");
  actions.add("delete");

  return actions;
};
