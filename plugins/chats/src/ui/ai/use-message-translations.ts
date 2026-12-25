import { useQuery, useQueryClient } from "@tanstack/react-query";
import React from "react";
import { useLocale } from "use-intl";

import type { Translation } from "@/contract/ai";
import type { Conversation } from "@/contract/conversations";
import type { ChatMessage } from "@/contract/messages";
import type { ViewerProfile } from "@/contract/settings";

import { ChatsRequestError, translateMessages } from "@/client/api";
import { chatsKeys } from "@/client/queries";
import { TRANSLATE_MAX_MESSAGES } from "@/contract/values";

import type { TranslationEntry, TranslationsValue } from "./translations";

import { hasBodyText } from "../message/rich-text";
import { useStableCallback } from "../thread/use-stable-callback";

type Entries = Readonly<Record<number, TranslationEntry>>;

/** Waits for scrolling to settle, so messages only passed by are not translated. */
const SETTLE_MS = 500;
/** After an error without a time to come back, automatic translation rests this long. */
const REST_MS = 60_000;
const NONE: Entries = {};

const toEntry = (
  { body, sourceLocale, status }: Translation,
  version: number,
): TranslationEntry => ({ body, sourceLocale, status, version });

const loadingEntry = (version: number): TranslationEntry => ({
  body: null,
  sourceLocale: null,
  status: "loading",
  version,
});

/**
 * Translations of one open thread. Automatic mode asks only for messages that
 * stay on screen, several per request, and stops at the first refusal. They are
 * cached under the conversation's keys, so losing access drops them too.
 */
export const useMessageTranslations = ({
  conversation,
  profile,
  viewerId,
}: {
  conversation: Conversation;
  profile: undefined | ViewerProfile;
  viewerId: number;
}): TranslationsValue & {
  canTranslate: boolean;
  /** Tell it which messages are on screen now. */
  showing: (messages: readonly ChatMessage[]) => void;
} => {
  const locale = useLocale();
  const queryClient = useQueryClient();
  const conversationId = conversation.id;
  const target = profile?.preferences.translateTo ?? locale;
  const { canTranslate } = conversation.capabilities;
  const isAuto = canTranslate && conversation.viewer.translationMode === "auto";
  const queryKey = React.useMemo(
    () => [...chatsKeys.translations(viewerId, conversationId), target],
    [conversationId, target, viewerId],
  );
  const { data = NONE } = useQuery<Entries>({
    enabled: false,
    queryFn: () => NONE,
    queryKey,
    staleTime: Infinity,
  });
  const entries = canTranslate ? data : NONE;
  const asked = React.useRef(new Set<string>());
  const pausedUntil = React.useRef(0);
  const visible = React.useRef<readonly ChatMessage[]>([]);
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  const aborter = React.useRef<AbortController>(null);

  const write = (next: (entries: Entries) => Entries) => {
    queryClient.setQueryData<Entries>(queryKey, current =>
      next(current ?? NONE),
    );
  };

  const run = async (messages: readonly ChatMessage[], isManual: boolean) => {
    const versions = new Map(messages.map(({ id, version }) => [id, version]));
    aborter.current ??= new AbortController();
    const { signal } = aborter.current;
    try {
      const { translations } = await translateMessages(
        conversationId,
        {
          force: isManual,
          messageIds: [...versions.keys()],
          targetLocale: target,
        },
        signal,
      );
      write(current => ({
        ...current,
        ...Object.fromEntries(
          translations.flatMap(item => {
            const version = item.version || versions.get(item.messageId);

            return version === undefined
              ? []
              : [[item.messageId, toEntry(item, version)]];
          }),
        ),
      }));
    } catch (error) {
      if (signal.aborted) return;
      const retryAt =
        error instanceof ChatsRequestError ? error.retryAt?.getTime() : null;
      pausedUntil.current = retryAt ?? Date.now() + REST_MS;
      for (const { id, version } of messages) {
        asked.current.delete(`${id}:${version}`);
      }
      if (!isManual) return;
      write(current => ({
        ...current,
        ...Object.fromEntries(
          messages.map(({ id, version }) => [
            id,
            { ...loadingEntry(version), status: "failed" as const },
          ]),
        ),
      }));
    }
  };

  const request = useStableCallback((message: ChatMessage) => {
    write(current => ({
      ...current,
      [message.id]: loadingEntry(message.version),
    }));
    void run([message], true);
  });

  const flush = useStableCallback(() => {
    if (!isAuto || Date.now() < pausedUntil.current) return;
    const due = visible.current
      .filter(
        ({ body, id, isDeleted, isIgnored, senderId, system, version }) =>
          senderId !== viewerId &&
          !isDeleted &&
          !isIgnored &&
          !system &&
          hasBodyText(body) &&
          entries[id]?.version !== version &&
          !asked.current.has(`${id}:${version}`),
      )
      .slice(-TRANSLATE_MAX_MESSAGES);
    if (due.length === 0) return;
    for (const { id, version } of due) asked.current.add(`${id}:${version}`);
    void run(due, false);
  });

  const showing = useStableCallback((messages: readonly ChatMessage[]) => {
    if (!isAuto) return;
    visible.current = messages;
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, SETTLE_MS);
  });

  React.useEffect(
    () => () => {
      clearTimeout(timer.current);
      aborter.current?.abort();
      aborter.current = null;
    },
    [],
  );
  // Another target language starts over.
  React.useEffect(() => {
    asked.current.clear();
  }, [queryKey]);

  // Consent or the feature was withdrawn: the texts go, not only their display.
  React.useEffect(() => {
    if (canTranslate) return;
    asked.current.clear();
    aborter.current?.abort();
    aborter.current = null;
    queryClient.removeQueries({
      queryKey: chatsKeys.translations(viewerId, conversationId),
      type: "inactive",
    });
    queryClient.setQueriesData<Entries>(
      { queryKey: chatsKeys.translations(viewerId, conversationId) },
      NONE,
    );
  }, [canTranslate, conversationId, queryClient, viewerId]);

  const showsBoth = profile?.preferences.translateShowOriginal ?? false;

  return React.useMemo(
    () => ({ canTranslate, entries, request, showing, showsBoth }),
    [canTranslate, entries, request, showing, showsBoth],
  );
};
