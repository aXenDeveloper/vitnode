import {
  CheckIcon,
  EyeIcon,
  EyeSlashIcon,
  LockSimpleIcon,
  PencilSimpleIcon,
  TrashIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { useQueryClient } from "@tanstack/react-query";
import { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";
import {
  ActionSwapIcon,
  ActionSwapText,
} from "@vitnode/core/components/ui/action-swap";
import { Button } from "@vitnode/core/components/ui/button";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type {
  ForumPollDescriptor,
  ForumPollState,
  ForumPollViewer,
} from "@/polls/contract";

import { manifest } from "@/manifest.gen";
import { readForumPollError, zodForumPollState } from "@/polls/contract";

import { invalidateTopicPoll } from "./poll-queries";

/** Sends a change to the poll and says how it went. `busy` names the one in flight. */
export const usePollAction = ({
  onChange,
  topicId,
}: {
  onChange: (next: ForumPollState | null) => void;
  topicId: number;
}) => {
  const t = useTranslations("@vitnode/forum.polls.manage");
  const tErrors = useTranslations("@vitnode/forum.polls.errors");
  const queryClient = useQueryClient();
  const [busy, setBusy] = React.useState<null | string>(null);

  const run = async (
    key: string,
    request: () => Promise<Response>,
    success: { desc: string; title: string },
  ) => {
    setBusy(key);
    try {
      const res = await request();
      if (res.status === 204) {
        onChange(null);
      } else if (res.status === 200) {
        onChange(zodForumPollState.parse(await res.json()));
      } else {
        const error = await readForumPollError(res);
        // Something changed meanwhile: show it before anyone tries again.
        if (res.status === 409) await invalidateTopicPoll(queryClient, topicId);
        toast.error(t("failed"), {
          description: error ? tErrors(error.code) : tErrors("unknown"),
        });

        return;
      }
      toast.success(success.title, { description: success.desc });
    } catch {
      toast.error(t("failed"), { description: tErrors("unknown") });
    } finally {
      setBusy(null);
    }
  };

  return { busy, run };
};

interface PollActionProps extends ReturnType<typeof usePollAction> {
  topicId: number;
}

/** Applies or discards the change waiting for review. */
export const ReviewProposalButtons = ({
  busy,
  proposedAt,
  run,
  topicId,
}: PollActionProps & {
  /** Names the change that was reviewed. */
  proposedAt: string;
}) => {
  const t = useTranslations("@vitnode/forum.polls.manage.proposal");
  const review = async (apply: boolean) =>
    run(
      apply ? "apply" : "discard",
      async () =>
        await fetcher({
          plugin: manifest.id,
          module: "forum",
          method: "post",
          path: "/topics/{id}/poll/proposal",
          args: { params: { id: topicId }, body: { apply, proposedAt } },
        }),
      apply
        ? { desc: t("applied_desc"), title: t("applied") }
        : {
            desc: t("discarded_desc"),
            title: t("discarded"),
          },
    );

  return (
    <div className="flex flex-wrap gap-2 pt-2 max-sm:*:min-h-11">
      <Button
        disabled={busy !== null && busy !== "apply"}
        isLoading={busy === "apply"}
        onClick={() => void review(true)}
        size="sm"
      >
        <CheckIcon aria-hidden />
        {t("apply")}
      </Button>
      <Button
        disabled={busy !== null && busy !== "discard"}
        isLoading={busy === "discard"}
        onClick={() => void review(false)}
        size="sm"
        variant="outline"
      >
        <XIcon aria-hidden />
        {t("discard")}
      </Button>
    </div>
  );
};

const ReopenPollButton = ({
  busy,
  run,
  topicId,
  version,
}: PollActionProps & { version: number }) => {
  const t = useTranslations("@vitnode/forum.polls.manage.reopen");

  return (
    <ConfirmActionAlertDialog
      description={t("desc")}
      icon={<LockSimpleIcon aria-hidden weight="duotone" />}
      onSubmit={async ({ onClose }) => {
        await run(
          "reopen",
          async () =>
            await fetcher({
              plugin: manifest.id,
              module: "forum",
              method: "post",
              path: "/topics/{id}/poll/reopen",
              args: {
                params: { id: topicId },
                body: { expectedVersion: version },
              },
            }),
          { desc: t("done_desc"), title: t("done") },
        );
        onClose();
      }}
      submitVariant="default"
      textSubmit={t("confirm")}
      title={t("title")}
    >
      <Button
        type="button"
        disabled={busy !== null}
        size="sm"
        variant="outline"
      >
        <LockSimpleIcon aria-hidden weight="duotone" />
        {t("action")}
      </Button>
    </ConfirmActionAlertDialog>
  );
};

/** Closes the poll once confirmed. */
const ClosePollButton = ({ busy, run, topicId }: PollActionProps) => {
  const t = useTranslations("@vitnode/forum.polls.manage.close");

  return (
    <ConfirmActionAlertDialog
      description={t("desc")}
      icon={<LockSimpleIcon aria-hidden weight="duotone" />}
      onSubmit={async ({ onClose }) => {
        await run(
          "close",
          async () =>
            await fetcher({
              plugin: manifest.id,
              module: "forum",
              method: "post",
              path: "/topics/{id}/poll/close",
              args: { params: { id: topicId } },
            }),
          { desc: t("done_desc"), title: t("done") },
        );
        onClose();
      }}
      submitVariant="default"
      textSubmit={t("confirm")}
      title={t("title")}
    >
      <Button disabled={busy !== null} size="sm" variant="outline">
        <LockSimpleIcon aria-hidden weight="duotone" />
        {t("action")}
      </Button>
    </ConfirmActionAlertDialog>
  );
};

/** Hides the poll from readers, or shows it again. */
const SuppressPollButton = ({
  busy,
  run,
  suppressed,
  topicId,
}: PollActionProps & { suppressed: boolean }) => {
  const t = useTranslations("@vitnode/forum.polls.manage.suppress");

  return (
    <Button
      disabled={busy !== null && busy !== "suppress"}
      isLoading={busy === "suppress"}
      onClick={() => {
        void run(
          "suppress",
          async () =>
            await fetcher({
              plugin: manifest.id,
              module: "forum",
              method: "put",
              path: "/topics/{id}/poll/suppress",
              args: {
                params: { id: topicId },
                body: { suppressed: !suppressed },
              },
            }),
          suppressed
            ? {
                desc: t("shown_desc"),
                title: t("shown"),
              }
            : {
                desc: t("hidden_desc"),
                title: t("hidden"),
              },
        );
      }}
      size="sm"
      variant="ghost"
    >
      <ActionSwapIcon value={suppressed ? "show" : "hide"}>
        {suppressed ? (
          <EyeIcon aria-hidden weight="duotone" />
        ) : (
          <EyeSlashIcon aria-hidden weight="duotone" />
        )}
      </ActionSwapIcon>
      <ActionSwapText value={suppressed ? "show" : "hide"}>
        {suppressed ? t("show") : t("hide")}
      </ActionSwapText>
    </Button>
  );
};

/** Removes the poll from its topic, once confirmed. */
const RemovePollButton = ({ busy, run, topicId }: PollActionProps) => {
  const t = useTranslations("@vitnode/forum.polls.manage.remove");

  return (
    <ConfirmActionAlertDialog
      description={t("desc")}
      icon={<TrashIcon aria-hidden weight="duotone" />}
      onSubmit={async ({ onClose }) => {
        await run(
          "remove",
          async () =>
            await fetcher({
              plugin: manifest.id,
              module: "forum",
              method: "delete",
              path: "/topics/{id}/poll",
              args: { params: { id: topicId } },
            }),
          {
            desc: t("done_desc"),
            title: t("done"),
          },
        );
        onClose();
      }}
      textSubmit={t("confirm")}
      title={t("title")}
    >
      <Button disabled={busy !== null} size="sm" variant="destructive">
        <TrashIcon aria-hidden weight="duotone" />
        {t("action")}
      </Button>
    </ConfirmActionAlertDialog>
  );
};

/** Everything the viewer may do with the poll, each only while it's allowed. */
export const PollActions = ({
  onEdit,
  poll,
  viewer: { canClose, canEdit, canModerate, held, suppressed },
  ...actionProps
}: PollActionProps & {
  onEdit: () => void;
  poll: ForumPollDescriptor;
  viewer: ForumPollViewer;
}) => {
  const t = useTranslations("@vitnode/forum.polls.manage");

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 max-sm:*:min-h-11">
        {canEdit ? (
          <Button
            disabled={actionProps.busy !== null}
            onClick={onEdit}
            size="sm"
            variant="outline"
          >
            <PencilSimpleIcon aria-hidden weight="duotone" />
            {t("edit.action")}
          </Button>
        ) : null}
        {canClose ? <ClosePollButton {...actionProps} /> : null}
        {canModerate && poll.closedAt && !held ? (
          <ReopenPollButton version={poll.version} {...actionProps} />
        ) : null}
        {canModerate ? (
          <SuppressPollButton suppressed={suppressed} {...actionProps} />
        ) : null}
        {canEdit && !poll.locked ? <RemovePollButton {...actionProps} /> : null}
      </div>
      {poll.locked && poll.closedAt === null ? (
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
          {t("locked")}
        </p>
      ) : null}
    </>
  );
};
