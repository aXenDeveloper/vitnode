import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";

import type { PrefixLabel } from "@/content/prefix";

import { prefixName } from "@/content/prefix";

import {
  deleteTopic,
  forumQueryKeys,
  invalidateForumTopics,
  invalidateTopicActivity,
  saveTopicClosed,
  saveTopicHidden,
  saveTopicPin,
  topicPinnedQueryOptions,
  topicPinQueryOptions,
} from "./forum-queries";
import { saveTopicPrefix } from "./prefix-queries";

/**
 * The moderator actions of the topic's **More actions** menu: whether the
 * viewer may pin it and whether it is pinned, and the Pin, Close, Hide and
 * Delete mutations, each with its toast and the lists it refreshes. Deleting
 * leaves for `afterDelete`, the topic's forum.
 */
export const useTopicActions = (
  topicId: number,
  { afterDelete }: { afterDelete: string },
) => {
  const t = useTranslations("@vitnode/forum.topics.detail");
  const locale = useLocale();
  const queryClient = useQueryClient();
  const user = useSessionQuery().data?.user;
  const router = useRouter();
  const pinOptions = topicPinQueryOptions(user?.id ?? 0, topicId);
  const pin = useQuery({ ...pinOptions, enabled: user?.isModerator === true });
  const pinnedKey = topicPinnedQueryOptions(topicId).queryKey;
  const setPinned = (pinned: boolean) => {
    queryClient.setQueryData(pinOptions.queryKey, { canPin: true, pinned });
    queryClient.setQueryData(pinnedKey, pinned);
  };
  const pinMutation = useMutation({
    mutationFn: async (pinned: boolean) => {
      await saveTopicPin(topicId, pinned);

      return pinned;
    },
    // The title's pin moves the heading, so it changes with the click rather
    // than a round trip later, and goes back if the save fails.
    onMutate: async pinned => {
      await Promise.all([
        queryClient.cancelQueries({ queryKey: pinOptions.queryKey }),
        queryClient.cancelQueries({ queryKey: pinnedKey }),
      ]);
      setPinned(pinned);
    },
    onError: (_error, pinned) => {
      setPinned(!pinned);
      toast.error(t("close_failed.title"), {
        description: t("close_failed.desc"),
      });
    },
    onSuccess: async pinned => {
      toast.success(t(pinned ? "pin.pinned.title" : "pin.unpinned.title"), {
        description: t(pinned ? "pin.pinned.desc" : "pin.unpinned.desc"),
      });
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: forumQueryKeys.topicLists(),
        }),
        invalidateTopicActivity(queryClient),
      ]);
    },
  });

  const closeMutation = useMutation({
    mutationFn: async (close: boolean) => await saveTopicClosed(topicId, close),
    onError: () => {
      toast.error(t("close_failed.title"), {
        description: t("close_failed.desc"),
      });
    },
    onSuccess: async close => {
      await invalidateForumTopics(queryClient);
      await router.invalidate();
      const done = close ? "closed" : "reopened";
      toast.success(t(`${done}.title`), { description: t(`${done}.desc`) });
    },
  });

  const hideMutation = useMutation({
    mutationFn: async (hide: false | { reason: null | string }) =>
      await saveTopicHidden(topicId, hide),
    onError: () => {
      toast.error(t("close_failed.title"), {
        description: t("close_failed.desc"),
      });
    },
    onSuccess: async hidden => {
      await invalidateForumTopics(queryClient);
      await router.invalidate();
      const done = hidden ? "hidden" : "unhidden";
      toast.success(t(`${done}.title`), { description: t(`${done}.desc`) });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      await deleteTopic(topicId);
    },
    onError: () => {
      toast.error(t("delete.failed.title"), {
        description: t("delete.failed.desc"),
      });
    },
    // Leave first: refreshed in place, the page would ask for a topic that
    // is gone.
    onSuccess: async () => {
      await router.navigate({ href: afterDelete });
      toast.success(t("delete.done.title"), {
        description: t("delete.done.desc"),
      });
      await invalidateForumTopics(queryClient);
    },
  });

  const prefixMutation = useMutation({
    mutationFn: async (prefix: null | PrefixLabel) =>
      await saveTopicPrefix(topicId, prefix?.id ?? null),
    onError: () => {
      toast.error(t("prefix.failed.title"), {
        description: t("prefix.failed.desc"),
      });
    },
    onSuccess: async ({ waiting }, prefix) => {
      await invalidateForumTopics(queryClient);
      await router.invalidate();
      const done = waiting ? "waiting" : prefix ? "changed" : "removed";
      toast.success(t(`prefix.${done}.title`), {
        description: t(`prefix.${done}.desc`, {
          name: prefix ? prefixName(prefix, locale) : "",
        }),
      });
    },
  });

  return {
    canPin: pin.data?.canPin === true,
    closeMutation,
    deleteMutation,
    hideMutation,
    pinMutation,
    pinned: pin.data?.pinned === true,
    prefixMutation,
  };
};
