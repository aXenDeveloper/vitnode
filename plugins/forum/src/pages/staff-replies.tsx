import { SealCheckIcon, XCircleIcon } from "@phosphor-icons/react/ssr";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ActionSwapIcon,
  ActionSwapText,
} from "@vitnode/core/components/ui/action-swap";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button } from "@vitnode/core/components/ui/button";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { manifest } from "@/manifest.gen";

export const useStaffReplies = (
  topicId: number,
  userId: number | undefined,
  enabled: boolean,
) => {
  const t = useTranslations("@vitnode/forum.official");
  const state = useQuery({
    enabled,
    queryKey: [manifest.id, "staff-replies", topicId, userId ?? null],
    staleTime: 0,
    queryFn: async () => {
      const r = await fetcher({
        plugin: manifest.id,
        module: "forum",
        method: "get",
        path: "/topics/{id}/staff-replies",
        args: { params: { id: topicId } },
      });
      if (r.status !== 200) throw new Error("Cannot read staff replies");
      return await r.json();
    },
  });
  const marks = new Set(state.data?.ids);
  const update = useMutation({
    mutationFn: async ({ id, marked }: { id: number; marked: boolean }) => {
      const r = await fetcher({
        plugin: manifest.id,
        module: "forum",
        method: "put",
        path: "/topics/{id}/staff-replies/{commentId}",
        args: { params: { id: topicId, commentId: id }, body: { marked } },
      });
      if (r.status !== 200) throw new Error("Cannot update staff reply");
    },
    onError: () => {
      toast.error(t("error"));
    },
    onSettled: async () => {
      await state.refetch();
    },
  });
  const action = (
    record: { id: number; author: { id: number } | null },
    hidden: boolean,
  ) => {
    const marked = marks.has(record.id);
    if (
      hidden ||
      !userId ||
      !state.data?.canMark ||
      (!marked && record.author?.id !== userId)
    )
      return null;
    const Icon = marked ? XCircleIcon : SealCheckIcon;
    return (
      <Button
        size="sm"
        variant="ghost"
        disabled={update.isPending}
        isLoading={update.isPending && update.variables.id === record.id}
        onClick={() => update.mutate({ id: record.id, marked: !marked })}
      >
        <ActionSwapIcon value={String(marked)}>
          <Icon aria-hidden="true" weight="duotone" />
        </ActionSwapIcon>
        <ActionSwapText value={String(marked)}>
          {marked ? t("remove") : t("mark")}
        </ActionSwapText>
      </Button>
    );
  };
  const badge = (id: number) =>
    marks.has(id) ? (
      <Badge variant="info">
        <SealCheckIcon aria-hidden="true" weight="duotone" />
        {t("label")}
      </Badge>
    ) : null;
  return { action, badge };
};
