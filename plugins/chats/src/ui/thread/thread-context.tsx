import type { ContentPublicPerson } from "@vitnode/api/content/public-person";

import React from "react";
import { useTranslations } from "use-intl";

import type { Capabilities } from "@/contract/conversations";
import type { ChatMessage, ChatPeople } from "@/contract/messages";
import type { ConversationKind } from "@/contract/values";

/** What a row can ask of the thread. The object never changes while it is mounted. */
export interface ThreadCommands {
  discard: (clientId: string) => void;
  jumpTo: (sequence: number) => void;
  openMenu: (message: ChatMessage, anchor: HTMLElement) => void;
  react: (message: ChatMessage, emoji: string) => void;
  reply: (message: ChatMessage) => void;
  retry: (clientId: string) => void;
  toggleSelected: (messageId: number) => void;
}

export interface ThreadContextValue {
  capabilities: Capabilities;
  commands: ThreadCommands;
  conversationId: number;
  isSelecting: boolean;
  kind: ConversationKind;
  people: ChatPeople;
  viewerId: number;
}

const ThreadContext = React.createContext<null | ThreadContextValue>(null);

export const ThreadProvider = ThreadContext.Provider;

export const useThread = (): ThreadContextValue => {
  const value = React.use(ThreadContext);
  if (!value) throw new Error("useThread needs a ThreadProvider.");

  return value;
};

export const personName = (person: ContentPublicPerson): string =>
  person.fullName ?? person.name;

/** The name of anyone a message mentions; a missing person is a deleted account. */
export const usePersonName = () => {
  const t = useTranslations("@vitnode/chats.thread");
  const { people } = useThread();

  return (id: null | number): string => {
    const person = id === null ? undefined : people[id];

    return person ? personName(person) : t("deleted_member");
  };
};
