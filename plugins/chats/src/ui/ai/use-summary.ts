import { useQuery, useQueryClient } from "@tanstack/react-query";
import React from "react";
import { useLocale } from "use-intl";

import type { Summary } from "@/contract/ai";
import type { ViewerProfile } from "@/contract/settings";

import { patchSummary } from "@/client/acks";
import {
  acknowledge,
  type ChatsRequestError,
  deleteSummary,
  summarizeUnread,
} from "@/client/api";
import { chatsKeys, summaryQueryOptions } from "@/client/queries";

/** Whether there is enough unread for a summary to save any reading. */
export const isWorthSummary = (
  profile: undefined | ViewerProfile,
  unreadCount: number,
): boolean => !!profile && unreadCount >= profile.settings.summaryMinUnread;

export type SummaryState = ReturnType<typeof useSummary>;

/**
 * A summary of what is unread from `afterSequence` on. Making or reading one
 * changes nothing about what is read: only `markRead` does.
 */
export const useSummary = ({
  afterSequence,
  conversationId,
  isEnabled,
  viewerId,
}: {
  afterSequence: number;
  conversationId: number;
  isEnabled: boolean;
  viewerId: number;
}) => {
  const locale = useLocale();
  const queryClient = useQueryClient();
  const options = summaryQueryOptions({
    afterSequence,
    conversationId,
    locale,
    viewerId,
  });
  const { data } = useQuery({ ...options, enabled: isEnabled });
  const summary = data?.summary ?? null;
  const aborter = React.useRef<AbortController>(null);
  const [isGenerating, setIsGenerating] = React.useState(false);
  const [error, setError] = React.useState<ChatsRequestError | null>(null);

  const store = (next: null | Summary) => {
    queryClient.setQueryData(options.queryKey, { summary: next });
  };

  const generate = async () => {
    aborter.current?.abort();
    const controller = new AbortController();
    aborter.current = controller;
    setError(null);
    setIsGenerating(true);
    try {
      store(
        await summarizeUnread(
          conversationId,
          { afterSequence, locale },
          controller.signal,
        ),
      );
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure as ChatsRequestError);
    } finally {
      if (aborter.current === controller) {
        aborter.current = null;
        setIsGenerating(false);
      }
    }
  };

  const cancel = () => {
    aborter.current?.abort();
    aborter.current = null;
    setIsGenerating(false);
  };

  React.useEffect(() => () => aborter.current?.abort(), []);

  const dismiss = async () => {
    if (!summary) return;
    store(null);
    // Already gone from the screen; an unreachable server drops it when it expires.
    await deleteSummary(conversationId, summary.id).catch(() => undefined);
  };

  const markRead = async () => {
    if (!summary) return;
    const result = await acknowledge(conversationId, {
      readSequence: summary.throughSequence,
    });
    patchSummary(queryClient, viewerId, conversationId, item => ({
      ...item,
      unreadCount: result.unreadCount,
      unreadMentions: result.unreadCount === 0 ? 0 : item.unreadMentions,
      viewer: {
        ...item.viewer,
        isMarkedUnread: false,
        lastReadSequence: result.lastReadSequence,
      },
    }));
    void queryClient.invalidateQueries({ queryKey: chatsKeys.badge(viewerId) });
  };

  return {
    cancel,
    dismiss,
    error,
    generate,
    isGenerating,
    markRead,
    summary,
  };
};
