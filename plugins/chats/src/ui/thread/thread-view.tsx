import { PaperclipIcon } from "@phosphor-icons/react/ssr";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@vitnode/core/components/ui/empty";
import { useCoarsePointer } from "@vitnode/core/hooks/use-coarse-pointer";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { Conversation } from "@/contract/conversations";
import type { ChatMessage } from "@/contract/messages";

import { writeScrollAnchor } from "@/client/drafts";
import { useReceipts } from "@/client/live-store";
import { useViewerProfile } from "@/client/queries";

import type { MessageAction, MessageMenuTarget } from "./message-menu";
import type { ThreadCommands } from "./thread-context";
import type { ThreadRow } from "./thread-rows";

import { SummaryPanel } from "../ai/summary-panel";
import { TranslationsProvider } from "../ai/translations";
import { useMessageTranslations } from "../ai/use-message-translations";
import { isWorthSummary, useSummary } from "../ai/use-summary";
import { toEditableBody } from "../composer/body";
import { Composer, type ComposerHandle } from "../composer/composer";
import { useFileDrop } from "../composer/use-attach";
import { MessageRow } from "../message/message-row";
import { OutgoingRow } from "../message/outgoing-row";
import { SystemEventRow } from "../message/system-event";
import { actionsFor, canEditNow } from "./message-actions";
import { MessageList, type MessageListHandle } from "./message-list";
import { copyableText } from "./message-text";
import { OfflineNote } from "./offline-note";
import { outboxKey, useOutgoing } from "./outbox";
import { DayRow, StartRow, UnreadRow } from "./rows";
import { SelectionBar } from "./selection-bar";
import { ThreadLoadError, ThreadSkeleton } from "./states";
import { personName, ThreadProvider } from "./thread-context";
import { type ThreadDialog, ThreadDialogs } from "./thread-dialogs";
import { RequestBar, WriteNotice } from "./thread-notice";
import { buildRows, messageKey } from "./thread-rows";
import { TypingRow } from "./typing-row";
import { useArrivals } from "./use-arrivals";
import { useComposeState } from "./use-compose-state";
import { useReadState } from "./use-read-state";
import { useStableCallback } from "./use-stable-callback";
import { useThreadActions } from "./use-thread-actions";
import { useJumpTarget, useThreadHistory } from "./use-thread-history";

const MessageMenu = React.lazy(async () => await import("./message-menu"));

const NO_SELECTION: ReadonlySet<number> = new Set();

const LABELS = {
  direct: "label",
  global: "label_global",
  group: "label_group",
} as const;

/** One loaded conversation: its history, and what can be done in it. */
export const ThreadView = ({
  autoFocus,
  conversation,
  jumpToSequence,
  viewerId,
}: {
  autoFocus: boolean;
  conversation: Conversation;
  jumpToSequence?: number;
  viewerId: number;
}) => {
  const t = useTranslations("@vitnode/chats.thread");
  const tComposer = useTranslations("@vitnode/chats.composer");
  const isCoarse = useCoarsePointer();
  const profile = useViewerProfile().data;
  const { capabilities, id, kind, peerId } = conversation;
  const listRef = React.useRef<MessageListHandle>(null);
  const composerRef = React.useRef<ComposerHandle>(null);
  const { after, before, jumpFor, jumpTo, messages, people, ...history } =
    useThreadHistory({ conversation, jumpToSequence, viewerId });
  const outgoing = useOutgoing(outboxKey(viewerId, id));
  const actions = useThreadActions({ conversation, profile, viewerId });
  const readState = useReadState({ conversation, listRef, messages, viewerId });
  const translations = useMessageTranslations({
    conversation,
    profile,
    viewerId,
  });
  const summary = useSummary({
    afterSequence: readState.unreadAfter ?? 0,
    conversationId: id,
    isEnabled:
      capabilities.canSummarize &&
      readState.unreadAfter !== null &&
      isWorthSummary(profile, readState.unreadCount),
    viewerId,
  });
  const arrivals = useArrivals({
    isLoaded: history.query.isSuccess,
    isNewestWindow: !after.hasMore,
    lastSequence: conversation.lastSequence,
    messages,
    viewerId,
    windowKey: history.windowKey,
  });
  const compose = useComposeState({
    conversationId: id,
    isLoaded: history.query.isSuccess,
    messages,
    viewerId,
  });
  const receipts = useReceipts(id, conversation.receipts);

  const [selected, setSelected] = React.useState<null | ReadonlySet<number>>(
    null,
  );
  const [menu, setMenu] = React.useState<MessageMenuTarget | null>(null);
  const [isMenuOpen, setIsMenuOpen] = React.useState(false);
  const [dialog, setDialog] = React.useState<null | ThreadDialog>(null);
  const [isDialogOpen, setIsDialogOpen] = React.useState(false);

  // A summary being read keeps its place even when the member looks elsewhere.
  const { isViewed } = readState;
  const [wasViewed, setWasViewed] = React.useState(isViewed);
  if (wasViewed !== isViewed) {
    setWasViewed(isViewed);
    if (!isViewed && !summary.summary && !summary.isGenerating) {
      readState.refreeze();
    }
  }

  const person = peerId === null ? undefined : people[peerId];
  const name =
    kind === "direct"
      ? person
        ? personName(person)
        : t("deleted_member")
      : (conversation.name ?? "");
  const nameOf = (senderId: null | number) => {
    if (senderId === viewerId) return t("you");
    const sender = senderId === null ? undefined : people[senderId];

    return sender ? personName(sender) : t("deleted_member");
  };

  const openDialog = (next: ThreadDialog) => {
    setDialog(next);
    setIsDialogOpen(true);
  };
  const report = (message: ChatMessage) => {
    openDialog({ message, name: nameOf(message.senderId), type: "report" });
  };
  const goTo = useStableCallback((sequence: number) => {
    void jumpTo(sequence).then(isFound => {
      if (isFound) return;
      toast.error(t("load_error.title"), {
        description: t("load_error.desc"),
      });
    });
  });
  const goToLatest = useStableCallback(() => {
    if (after.hasMore) void history.showLatest();
    else listRef.current?.scrollToEnd();
  });

  const startReply = useStableCallback((message: ChatMessage) => {
    compose.setEditing(null);
    compose.setReply(message);
    composerRef.current?.focus();
  });
  const openMenu = useStableCallback(
    (message: ChatMessage, anchor: HTMLElement) => {
      const entry = translations.entries[message.id];
      setMenu({
        actions: actionsFor(message, {
          conversation,
          isTranslated:
            entry?.version === message.version &&
            (entry.status === "translated" || entry.status === "loading"),
          viewerId,
        }),
        anchor,
        canReact: capabilities.canReact,
        message,
      });
      setIsMenuOpen(true);
    },
  );
  const toggleSelected = useStableCallback((messageId: number) => {
    setSelected(current => {
      const next = new Set(current ?? NO_SELECTION);
      if (!next.delete(messageId)) next.add(messageId);

      return next;
    });
  });
  const react = useStableCallback((message: ChatMessage, emoji: string) => {
    void actions.react(message, emoji);
  });
  const retry = useStableCallback(actions.retry);
  const discard = useStableCallback(actions.discard);
  const commands = React.useMemo<ThreadCommands>(
    () => ({
      discard,
      jumpTo: goTo,
      openMenu,
      react,
      reply: startReply,
      retry,
      toggleSelected,
    }),
    [discard, goTo, openMenu, react, retry, startReply, toggleSelected],
  );

  const run = (action: MessageAction, opened: ChatMessage) => {
    // It may have changed while the menu was open.
    const message = messages.find(item => item.id === opened.id) ?? opened;
    if (action === "reply") startReply(message);
    else if (action === "copy") void actions.copy([message]);
    else if (action === "edit") compose.setEditing(message);
    else if (action === "pin") void actions.setPinned(message, true);
    else if (action === "unpin") void actions.setPinned(message, false);
    else if (action === "translate") translations.request(message);
    else if (action === "select") setSelected(new Set([message.id]));
    else if (action === "forward") openDialog({ message, type: "forward" });
    else if (action === "report") report(message);
    else {
      const isOwn = message.senderId === viewerId;
      openDialog({
        request: {
          canDeleteForAll: isOwn || capabilities.canDeleteAny,
          ids: [message.id],
          isModeration: !isOwn,
        },
        type: "delete",
      });
    }
  };

  const waiting = React.useMemo(() => {
    // Below a gap in the history they would look like they follow it.
    if (after.hasMore) return [];
    const known = new Set(messages.map(({ clientId }) => clientId));

    return outgoing.filter(({ clientId }) => !known.has(clientId));
  }, [after.hasMore, messages, outgoing]);
  const rows = React.useMemo(
    () =>
      buildRows({
        hasBefore: before.hasMore,
        messages,
        outgoing: waiting,
        unreadAfter: readState.unreadAfter,
        viewerId,
      }),
    [before.hasMore, messages, readState.unreadAfter, viewerId, waiting],
  );
  const jump = useJumpTarget(
    history.target,
    jumpFor(rows.some(({ type }) => type === "unread")),
  );
  const lastOwnId =
    kind === "global"
      ? null
      : (messages.findLast(
          message =>
            message.senderId === viewerId &&
            !message.isDeleted &&
            !message.system,
        )?.id ?? null);

  // The same page can ask for another message without opening the thread again.
  const askedFor = React.useRef(jumpToSequence);
  React.useEffect(() => {
    if (jumpToSequence === askedFor.current) return;
    askedFor.current = jumpToSequence;
    if (jumpToSequence !== undefined) goTo(jumpToSequence);
  }, [goTo, jumpToSequence]);

  const onViewChange = useStableCallback(() => {
    const list = listRef.current;
    if (!list) return;
    readState.report();
    translations.showing(
      list
        .visibleRows()
        .flatMap(row => (row.type === "message" ? [row.message] : [])),
    );
    const place = list.readingPlace();
    const message =
      place && messages.find(item => messageKey(item) === place.key);
    writeScrollAnchor(
      id,
      message
        ? {
            messageId: message.id,
            offset: place.offset,
            sequence: message.sequence,
            window: history.anchor,
          }
        : null,
    );
  });

  const canDrop =
    capabilities.canUpload &&
    !capabilities.isTextOnly &&
    !compose.editing &&
    !selected;
  const { dropProps, isOver } = useFileDrop(canDrop, files => {
    composerRef.current?.attach(files);
  });

  const renderRow = (row: ThreadRow) => {
    if (row.type === "message") {
      return (
        <MessageRow
          isSelected={selected?.has(row.message.id) ?? false}
          receipts={row.message.id === lastOwnId ? receipts : null}
          row={row}
        />
      );
    }
    if (row.type === "outgoing") return <OutgoingRow row={row} />;
    if (row.type === "day") return <DayRow date={row.date} />;
    if (row.type === "start") {
      return <StartRow conversation={conversation} name={name} />;
    }
    if (row.type === "unread") {
      return (
        <UnreadRow>
          <SummaryPanel
            conversation={conversation}
            profile={profile}
            state={summary}
            unreadCount={readState.unreadCount}
          />
        </UnreadRow>
      );
    }

    return row.message.system ? (
      <SystemEventRow event={row.message.system} />
    ) : null;
  };

  const context = React.useMemo(
    () => ({
      capabilities,
      commands,
      conversationId: id,
      isSelecting: selected !== null,
      kind,
      people,
      viewerId,
    }),
    [capabilities, commands, id, kind, people, selected, viewerId],
  );
  const label = t(LABELS[kind], { name });
  const { writeBlock } = capabilities;
  const newestIncoming = messages.findLast(
    message =>
      message.senderId !== null &&
      message.senderId !== viewerId &&
      !message.isDeleted &&
      !message.system,
  );
  const { editing, reply } = compose;

  return (
    <ThreadProvider value={context}>
      <TranslationsProvider value={translations}>
        <div
          {...dropProps}
          className="relative flex min-h-0 flex-1 flex-col"
          onKeyDown={event => {
            if (event.key !== "Escape" || !selected || event.defaultPrevented) {
              return;
            }
            event.stopPropagation();
            setSelected(null);
          }}
        >
          <OfflineNote />
          {history.query.isPending ? (
            <ThreadSkeleton label={t("history.loading")} />
          ) : history.query.isError && !history.query.data ? (
            <ThreadLoadError
              isRetrying={history.query.isFetching}
              onRetry={() => void history.query.refetch()}
            />
          ) : rows.length === 0 ? (
            <Empty className="min-h-0 flex-1">
              <EmptyHeader>
                <EmptyTitle>{t("empty.title")}</EmptyTitle>
                {capabilities.canWrite && (
                  <EmptyDescription>{t("empty.desc")}</EmptyDescription>
                )}
              </EmptyHeader>
            </Empty>
          ) : (
            <MessageList
              after={after}
              before={before}
              footer={<TypingRow />}
              jump={jump}
              key={history.windowKey}
              label={label}
              newCount={arrivals.countBelow}
              onEndChange={arrivals.onEndChange}
              onLatest={goToLatest}
              onViewChange={onViewChange}
              ref={listRef}
              renderRow={renderRow}
              rows={rows}
            />
          )}

          <p className="sr-only" role="status">
            {arrivals.latest && isViewed && (
              <span key={arrivals.latest.id}>
                {t("new_from", { name: nameOf(arrivals.latest.senderId) })}
              </span>
            )}
          </p>

          {selected ? (
            <SelectionBar
              count={selected.size}
              onCancel={() => {
                setSelected(null);
              }}
              onCopy={() => {
                void actions.copy(
                  messages.filter(
                    message =>
                      selected.has(message.id) &&
                      copyableText(message.body) !== "",
                  ),
                );
                setSelected(null);
              }}
              onDelete={() => {
                openDialog({
                  request: {
                    canDeleteForAll: false,
                    ids: [...selected],
                    isModeration: false,
                  },
                  type: "delete",
                });
              }}
            />
          ) : writeBlock === "request_received" ? (
            <RequestBar
              conversationId={id}
              name={name}
              onReport={
                newestIncoming &&
                (() => {
                  report(newestIncoming);
                })
              }
              viewerId={viewerId}
            />
          ) : writeBlock ? (
            <WriteNotice
              block={writeBlock}
              canReopen={capabilities.canReopen}
              conversationId={id}
              viewerId={viewerId}
            />
          ) : (
            <>
              <Composer
                autoFocus={autoFocus && !isCoarse}
                capabilities={capabilities}
                conversation={conversation}
                edit={
                  editing?.body
                    ? {
                        body: toEditableBody(editing.body),
                        canBeEmpty:
                          editing.files.length > 0 || editing.context !== null,
                        id: editing.id,
                      }
                    : null
                }
                hasContext={compose.context !== null}
                label={tComposer(LABELS[kind], { name })}
                onCancelEdit={() => {
                  compose.setEditing(null);
                }}
                onCancelReply={() => {
                  compose.setReply(null);
                }}
                onEditLast={() => {
                  const last = messages.findLast(
                    message => message.senderId === viewerId,
                  );
                  if (!last || !canEditNow(last)) return false;
                  compose.setEditing(last);

                  return true;
                }}
                onRemoveContext={() => {
                  compose.setContext(null);
                }}
                onSaveEdit={async (_id, body) => {
                  if (!editing) return false;
                  const saved = await actions.saveEdit(editing, body);
                  // The next save has to build on this one.
                  if (saved) {
                    compose.setEditing(now =>
                      now?.id === saved.id ? saved : now,
                    );
                  }

                  return saved !== null;
                }}
                onSend={({ body, files }) => {
                  actions.send({
                    body,
                    context: compose.context,
                    files,
                    replyTo: reply && {
                      id: reply.id,
                      preview: reply.message
                        ? copyableText(reply.message.body)
                        : "",
                      senderId: reply.senderId,
                      sequence: reply.sequence,
                      state: "available",
                    },
                  });
                  if (reply) compose.setReply(null);
                  if (compose.context) compose.setContext(null);
                  // Once the new row is in the list.
                  requestAnimationFrame(goToLatest);
                }}
                profile={profile}
                ref={composerRef}
                reply={
                  reply && {
                    id: reply.id,
                    name: nameOf(reply.senderId),
                    preview: reply.message
                      ? copyableText(reply.message.body) || t("reply.file")
                      : "",
                  }
                }
                target={compose.target}
                viewerId={viewerId}
              />
            </>
          )}

          {isOver && (
            <div className="bg-card/90 border-primary pointer-events-none absolute inset-2 z-10 flex items-center justify-center gap-2 rounded-xl border-2 border-dashed text-sm font-medium">
              <PaperclipIcon
                aria-hidden
                className="text-primary size-5"
                weight="duotone"
              />
              {tComposer("drop")}
            </div>
          )}
        </div>

        {menu && (
          <React.Suspense fallback={null}>
            <MessageMenu
              isOpen={isMenuOpen}
              onAction={action => {
                run(action, menu.message);
              }}
              onOpenChange={setIsMenuOpen}
              onReact={(opened, emoji) => {
                react(
                  messages.find(message => message.id === opened.id) ?? opened,
                  emoji,
                );
              }}
              target={menu}
            />
          </React.Suspense>
        )}
        <ThreadDialogs
          dialog={dialog}
          isOpen={isDialogOpen}
          kind={kind}
          onOpenChange={setIsDialogOpen}
          onRemove={async (ids, options) => {
            const isDone = await actions.remove(ids, options);
            if (isDone) setSelected(null);

            return isDone;
          }}
          viewerId={viewerId}
        />
      </TranslationsProvider>
    </ThreadProvider>
  );
};
