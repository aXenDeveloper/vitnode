import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { manifest } from "@/manifest.gen";

import {
  forumQueryKeys,
  invalidateForumTopics,
  saveTopicPin,
  topicPinnedQueryOptions,
  topicPinQueryOptions,
} from "./forum-queries";

/** Closes the topic to new comments, or reopens it; resolves to `close`. */
const saveTopicClosed = async (topicId: number, close: boolean) => {
  const res = close
    ? await fetcher({
        plugin: manifest.id,
        method: "post",
        module: "content/topics",
        path: "/{id}/close",
        args: { params: { id: topicId } },
      })
    : await fetcher({
        plugin: manifest.id,
        method: "post",
        module: "content/topics",
        path: "/{id}/reopen",
        args: { params: { id: topicId } },
      });
  if (res.status !== 200) throw new Error(String(res.status));

  return close;
};

/**
 * The moderator actions of the topic's **More actions** menu: whether the
 * viewer may pin it and whether it is pinned, and the Pin and Close mutations,
 * each with its toast and the lists it refreshes.
 */
export const useTopicActions = (topicId: number) => {
  const t = useTranslations("@vitnode/forum.topics.detail");
  const tErrors = useTranslations("core.global.errors");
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
      await queryClient.cancelQueries({ queryKey: pinnedKey });
      setPinned(pinned);
    },
    onError: (_error, pinned) => {
      setPinned(!pinned);
      toast.error(tErrors("title"), {
        description: tErrors("internal_server_error"),
      });
    },
    onSuccess: async pinned => {
      toast.success(t(pinned ? "pin.pinned.title" : "pin.unpinned.title"), {
        description: t(pinned ? "pin.pinned.desc" : "pin.unpinned.desc"),
      });
      await queryClient.invalidateQueries({
        queryKey: forumQueryKeys.topicLists(),
      });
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

  return {
    canPin: pin.data?.canPin === true,
    closeMutation,
    pinMutation,
    pinned: pin.data?.pinned === true,
  };
};
