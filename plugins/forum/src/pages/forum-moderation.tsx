import {
  ArrowClockwiseIcon,
  BookmarkSimpleIcon,
  FolderOpenIcon,
  LockIcon,
  LockOpenIcon,
  PushPinIcon,
  PushPinSlashIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";
import { lazyDrawer } from "@vitnode/core/components/lazy-drawer";
import {
  BulkActionsDataTable,
  SelectionProviderDataTable,
  useDataTableSelection,
} from "@vitnode/core/components/table/selection";
import {
  ActionSwapIcon,
  ActionSwapText,
} from "@vitnode/core/components/ui/action-swap";
import { Button } from "@vitnode/core/components/ui/button";
import { Checkbox } from "@vitnode/core/components/ui/checkbox";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { PrefixOptions } from "@/content/prefix";

import { manifest } from "@/manifest.gen";

import type { FeedTopic } from "./forum-data";
import type { PrefixChoices } from "./prefix-queries";

import {
  deleteTopic,
  invalidateForumTopics,
  moveTopic,
  saveTopicClosed,
  saveTopicPin,
} from "./forum-queries";
import {
  needsNewPrefix,
  prefixChoicesOf,
  saveTopicPrefix,
  usePrefixOptions,
} from "./prefix-queries";

const { Drawer: MoveDialog, prepare: prepareMove } = lazyDrawer(
  async () => (await import("./topic-move-dialog")).TopicMoveDialog,
);

const { Drawer: PrefixDialog, prepare: preparePrefix } = lazyDrawer(
  async () => (await import("./topic-prefix-dialog")).TopicPrefixDialog,
);

const loadGrants = async (forumId: number) => {
  const response = await fetcher({
    plugin: manifest.id,
    module: "forum",
    method: "get",
    path: "/feed/moderation",
    args: { query: { forumId } },
  });
  if (response.status !== 200)
    throw new Error("Unable to load forum permissions");
  const { items } = await response.json();
  return new Map(
    items
      .filter(
        item => item.canClose || item.canDelete || item.canMove || item.canPin,
      )
      .map(item => [item.forumId, item]),
  );
};
type Grants = Awaited<ReturnType<typeof loadGrants>>;

interface ModerationProps {
  children: (controls: {
    selectAll?: React.ReactNode;
    selectTopic?: (topic: FeedTopic) => React.ReactNode;
  }) => React.ReactNode;
  forumId: number;
  onRefresh: () => void;
  topics: FeedTopic[];
}

/** Selection spans loaded cards, even when the virtual list unmounts them. */
export const ForumModeration = ({
  forumId,
  topics,
  children,
  onRefresh,
}: ModerationProps) => {
  const user = useSessionQuery().data?.user;
  const t = useTranslations("@vitnode/forum.forums.bulk");
  const permissions = useQuery({
    enabled: !!user?.isModerator,
    queryKey: [manifest.id, "feed-moderation", user?.id, forumId],
    queryFn: async () => await loadGrants(forumId),
    retry: false,
  });
  const grants = user?.isModerator ? permissions.data : undefined;
  // A ranking change between page loads can put the same topic on two pages.
  const eligible = new Map<number, FeedTopic>();
  if (grants) {
    for (const topic of topics) {
      if (grants.has(topic.forum)) eligible.set(topic.id, topic);
    }
  }
  return (
    <SelectionProviderDataTable rowIds={[...eligible.keys()]}>
      {user?.isModerator && permissions.isError ? (
        <div className="flex items-center gap-2 text-sm" role="alert">
          {t("load_error")}
          <Button
            isLoading={permissions.isFetching}
            onClick={() => void permissions.refetch()}
            size="sm"
            variant="outline"
          >
            <ArrowClockwiseIcon aria-hidden />
            {t("retry")}
          </Button>
        </div>
      ) : null}
      <ModeratedFeed
        grants={grants}
        onRefresh={onRefresh}
        topics={[...eligible.values()]}
      >
        {children}
      </ModeratedFeed>
    </SelectionProviderDataTable>
  );
};

const ModeratedFeed = ({
  children,
  grants,
  topics,
  onRefresh,
}: Omit<ModerationProps, "forumId"> & { grants?: Grants }) => {
  const t = useTranslations("@vitnode/forum.forums.bulk");
  const selection = useDataTableSelection();
  const [busy, setBusy] = React.useState(false);
  // Outside the bar, which goes as soon as an action clears the selection, and
  // kept after closing, so the dialog can animate away. Each opening has its
  // own key, so the last choice doesn't come back.
  const [dialog, setDialog] = React.useState<null | {
    action: Action;
    key: number;
    open: boolean;
    topics: FeedTopic[];
  }>(null);

  return (
    <>
      {children({
        selectAll:
          topics.length > 0 ? (
            <label className="text-muted-foreground flex min-h-11 shrink-0 cursor-pointer items-center gap-2 px-3 text-sm font-medium lg:ps-1">
              <Checkbox
                aria-label={t("all")}
                checked={selection.allSelected}
                disabled={busy}
                indeterminate={selection.someSelected}
                onCheckedChange={checked => selection.toggleAll(checked)}
              />
              <span className="max-lg:sr-only">{t("select_all")}</span>
            </label>
          ) : null,
        selectTopic: topic =>
          grants?.has(topic.forum) ? (
            <Checkbox
              aria-label={t("select", { title: topic.title })}
              checked={selection.isSelected(topic.id)}
              className="border-muted-foreground/60 mx-1.5 after:-inset-3.5"
              data-topic-select=""
              disabled={busy}
              onCheckedChange={() => selection.toggle(topic.id)}
            />
          ) : null,
      })}
      {grants ? (
        <BulkActionsDataTable
          actions={
            <TopicActions
              busy={busy}
              grants={grants}
              onAction={(action, selected) => {
                setDialog(last => ({
                  action,
                  key: (last?.key ?? 0) + 1,
                  open: true,
                  topics: selected,
                }));
              }}
              topics={topics.filter(topic => selection.isSelected(topic.id))}
            />
          }
          className="max-sm:bottom-20 max-sm:px-1"
          disabled={busy}
        />
      ) : null}
      {dialog ? (
        <TopicActionDialog
          action={dialog.action}
          busy={busy}
          key={dialog.key}
          onClose={() => {
            setDialog(last => last && { ...last, open: false });
          }}
          onRefresh={onRefresh}
          open={dialog.open}
          setBusy={setBusy}
          topics={dialog.topics}
        />
      ) : null}
    </>
  );
};

type Action =
  | "close"
  | "delete"
  | "move"
  | "pin"
  | "prefix"
  | "reopen"
  | "unpin";
const icons = {
  pin: PushPinIcon,
  unpin: PushPinSlashIcon,
  close: LockIcon,
  reopen: LockOpenIcon,
  move: FolderOpenIcon,
  prefix: BookmarkSimpleIcon,
  delete: TrashIcon,
};

/** The prefixes every one of these topics can have, whatever its forum. */
const commonChoices = (
  options: PrefixOptions | undefined,
  topics: readonly FeedTopic[],
): PrefixChoices => {
  const [first, ...rest] = [...new Set(topics.map(topic => topic.forum))].map(
    forumId => prefixChoicesOf(options, forumId),
  );
  if (!first) return { offered: [], required: false, usable: [] };

  return {
    offered: first.offered,
    required: first.required || rest.some(forum => forum.required),
    usable: first.usable.filter(prefix =>
      rest.every(forum => forum.usable.some(item => item.id === prefix.id)),
    ),
  };
};

/** Runs one action on `topics` and tells how it went. */
const useBulkSubmit = ({
  onRefresh,
  setBusy,
  topics,
}: {
  onRefresh: () => void;
  setBusy: (next: boolean) => void;
  topics: FeedTopic[];
}) => {
  const t = useTranslations("@vitnode/forum.forums.bulk");
  const options = usePrefixOptions();
  const { deselect } = useDataTableSelection();
  const queryClient = useQueryClient();
  const router = useRouter();

  // One request per topic, four at a time, so each is authorized and emits its
  // own events. Topics that fail stay selected for a retry.
  // `prefix` is the one to set, or the one topics get where theirs is not
  // offered when they move.
  return async (
    action: Action,
    { prefix, to }: { prefix?: null | number; to?: number } = {},
  ) => {
    setBusy(true);
    const done: number[] = [];
    const write = async (topic: FeedTopic) => {
      if (action === "move") {
        if (to === undefined) throw new Error("Missing destination");
        const current = topic.prefix?.id ?? null;
        const replaces = needsNewPrefix(prefixChoicesOf(options, to), current);
        if (
          topic.forum !== to &&
          (
            await moveTopic(
              topic.id,
              to,
              replaces && prefix ? prefix : undefined,
            )
          ).status !== 200
        )
          throw new Error("Move failed");
      } else if (action === "prefix") {
        if ((topic.prefix?.id ?? null) !== prefix) {
          await saveTopicPrefix(topic.id, prefix ?? null);
        }
      } else if (action === "delete") {
        await deleteTopic(topic.id);
      } else if (action === "pin" || action === "unpin") {
        const pinned = action === "pin";
        if (topic.pinned !== pinned) await saveTopicPin(topic.id, pinned);
      } else {
        const closed = action === "close";
        if (topic.closed !== closed) await saveTopicClosed(topic.id, closed);
      }
      done.push(topic.id);
    };
    try {
      for (let start = 0; start < topics.length; start += 4) {
        await Promise.allSettled(topics.slice(start, start + 4).map(write));
      }
      const failed = topics.length - done.length;
      deselect(done);
      if (failed && action === "delete")
        toast.error(t("delete_failed.title", { count: failed }), {
          description: t("delete_failed.desc", { count: done.length }),
        });
      else if (failed)
        toast.error(t("failed", { count: failed }), {
          description: t("failure_desc", { count: done.length }),
        });
      else
        toast.success(t(`done.${action}`, { count: done.length }), {
          description:
            action === "delete"
              ? t("deleted_desc", { count: done.length })
              : t(`desc.${action}`),
        });
      await invalidateForumTopics(queryClient);
      onRefresh();
      await router.invalidate();
    } finally {
      setBusy(false);
    }
  };
};

/** The selection bar's buttons, for what every selected topic allows. */
const TopicActions = ({
  topics,
  grants,
  busy,
  onAction,
}: {
  busy: boolean;
  grants: Grants;
  onAction: (action: Action, topics: FeedTopic[]) => void;
  topics: FeedTopic[];
}) => {
  const t = useTranslations("@vitnode/forum.forums.bulk");
  const options = usePrefixOptions();
  const hasSelection = topics.length > 0;
  // Selecting a topic comes before any dialog, which then opens at once.
  React.useEffect(() => {
    if (!hasSelection) return;
    prepareMove();
    preparePrefix();
  }, [hasSelection]);
  if (!hasSelection) return null;

  const pin = topics.every(topic => grants.get(topic.forum)?.canPin);
  const close = topics.every(topic => grants.get(topic.forum)?.canClose);
  const move = topics.every(topic => grants.get(topic.forum)?.canMove);
  const remove = topics.every(topic => grants.get(topic.forum)?.canDelete);
  // Editing topics is the same grant as pinning them.
  const setsPrefix = pin && commonChoices(options, topics).usable.length > 0;
  const button = (action: Action) => {
    const Icon = icons[action];
    const label = t(`action.${action}`);

    return (
      <Button
        aria-haspopup="dialog"
        aria-label={label}
        className="max-sm:size-11 max-sm:px-0"
        disabled={busy}
        onClick={() => {
          onAction(action, topics);
        }}
        size="sm"
        variant={action === "delete" ? "destructive" : "ghost"}
      >
        <ActionSwapIcon value={action}>
          <Icon aria-hidden weight="duotone" />
        </ActionSwapIcon>
        <span className="max-sm:hidden">
          <ActionSwapText value={action}>{label}</ActionSwapText>
        </span>
      </Button>
    );
  };

  return (
    <>
      {pin
        ? button(topics.every(topic => topic.pinned) ? "unpin" : "pin")
        : null}
      {close
        ? button(topics.every(topic => topic.closed) ? "reopen" : "close")
        : null}
      {move ? button("move") : null}
      {setsPrefix ? button("prefix") : null}
      {remove ? button("delete") : null}
      {!pin && !close && !move && !remove ? (
        <span className="text-muted-foreground px-2 text-sm">{t("mixed")}</span>
      ) : null}
    </>
  );
};

/** Asks what an action needs, then runs it on the topics it was opened for. */
const TopicActionDialog = ({
  action,
  busy,
  onClose,
  onRefresh,
  open,
  setBusy,
  topics,
}: {
  action: Action;
  busy: boolean;
  onClose: () => void;
  onRefresh: () => void;
  open: boolean;
  setBusy: (next: boolean) => void;
  topics: FeedTopic[];
}) => {
  const t = useTranslations("@vitnode/forum.forums.bulk");
  const options = usePrefixOptions();
  const submit = useBulkSubmit({ onRefresh, setBusy, topics });
  const count = topics.length;
  const onOpenChange = (next: boolean) => {
    if (!next && !busy) onClose();
  };

  if (action === "move") {
    return (
      <MoveDialog
        bulk={{
          count,
          submit: async (to, prefix) => {
            await submit("move", { prefix, to });
            onClose();
          },
        }}
        onOpenChange={onOpenChange}
        open={open}
        prefixes={topics.map(topic => topic.prefix?.id ?? null)}
      />
    );
  }
  if (action === "prefix") {
    return (
      <PrefixDialog
        choices={commonChoices(options, topics)}
        count={count}
        current={null}
        onOpenChange={onOpenChange}
        onSave={async prefix => {
          await submit("prefix", { prefix: prefix?.id ?? null });
          onClose();
        }}
        open={open}
      />
    );
  }
  const Icon = icons[action];

  return (
    <ConfirmActionAlertDialog
      description={t(`desc.${action}`, { count })}
      icon={<Icon aria-hidden weight="duotone" />}
      onOpenChange={onOpenChange}
      onSubmit={async () => {
        await submit(action);
        onClose();
      }}
      open={open}
      submitVariant={action === "delete" ? "destructive" : "default"}
      textSubmit={t(`submit.${action}`, { count })}
      title={t(`confirm.${action}`, { count })}
    />
  );
};
