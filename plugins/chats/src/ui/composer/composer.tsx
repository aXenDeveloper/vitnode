import type { RichTextDocument } from "@vitnode/api/content/rich-text/document";

import {
  ArrowBendUpLeftIcon,
  CheckIcon,
  LinkSimpleIcon,
  PaperclipIcon,
  PaperPlaneRightIcon,
  PencilSimpleIcon,
  TextAaIcon,
} from "@phosphor-icons/react/ssr";
import { ActionSwapIcon } from "@vitnode/core/components/ui/action-swap";
import { Button } from "@vitnode/core/components/ui/button";
import { InputGroup } from "@vitnode/core/components/ui/input-group";
import {
  TooltipGroup,
  TooltipWithContent,
} from "@vitnode/core/components/ui/tooltip";
import { useCoarsePointer } from "@vitnode/core/hooks/use-coarse-pointer";
import { cn } from "cn";
import React from "react";
import { useFormatter, useTranslations } from "use-intl";

import type { ThreadTarget } from "@/client/drafts";
import type { Capabilities, Conversation } from "@/contract/conversations";
import type { ChatFile } from "@/contract/messages";
import type { ViewerProfile } from "@/contract/settings";

import { readDraft, useDraft, writeDraft } from "@/client/drafts";
import { createTypingSignal, type TypingSignal } from "@/client/live-store";

import type { EditorHandle } from "./editor";

import { useStableCallback } from "../thread/use-stable-callback";
import { EMPTY_BODY, bodyToText, trimBody } from "./body";
import { ComposerBar } from "./composer-bar";
import { ComposerInput } from "./composer-input";
import { useCooldown } from "./cooldown";
import { EmojiButton } from "./emoji-button";
import { PendingFiles } from "./pending-files";
import { SendOptions } from "./send-options";
import { takeFiles } from "./uploads";
import { useAttach } from "./use-attach";

/** Part of the limit after which the count shows. */
const COUNT_FROM = 0.8;

export interface ComposerHandle {
  attach: (files: File[]) => void;
  focus: () => void;
}

export interface ComposerEdit {
  body: RichTextDocument;
  /** Files or a page stay in the message when its text goes. */
  canBeEmpty: boolean;
  id: number;
}

export interface ComposerProps {
  autoFocus: boolean;
  capabilities: Capabilities;
  /** `null` before the first message creates one. */
  conversation: Conversation | null;
  /** The message being changed: its text takes the place of the draft. */
  edit: ComposerEdit | null;
  hasContext?: boolean;
  isBusy?: boolean;
  label: string;
  onCancelEdit?: () => void;
  onCancelReply?: () => void;
  /** Starts editing the viewer's last message. `false` when there is none. */
  onEditLast?: () => boolean;
  onRemoveContext?: () => void;
  /**
   * Resolves to whether the change was saved. `onCancelEdit` follows, unless
   * the member has typed on or left that message by then.
   */
  onSaveEdit?: (id: number, body: RichTextDocument) => Promise<boolean>;
  onSend: (message: { body: RichTextDocument; files: ChatFile[] }) => void;
  profile: undefined | ViewerProfile;
  ref?: React.Ref<ComposerHandle>;
  reply?: { id: number; name: string; preview: string } | null;
  target: ThreadTarget;
  viewerId: number;
}

/**
 * Typing frames while there is text, none once it is gone. Turning the choice
 * off, closing the window or losing the connection ends it.
 */
const useTypingSignal = (conversationId: null | number, isShared: boolean) => {
  const ref = React.useRef<null | TypingSignal>(null);
  React.useEffect(() => {
    if (conversationId === null || !isShared) return;
    const signal = createTypingSignal(conversationId);
    ref.current = signal;

    return () => {
      signal.stop();
      ref.current = null;
    };
  }, [conversationId, isShared]);

  return ref;
};

/** Where a message is written, with everything that goes with it. */
export const Composer = ({
  autoFocus,
  capabilities,
  conversation,
  edit,
  hasContext = false,
  isBusy = false,
  label,
  onCancelEdit,
  onCancelReply,
  onEditLast,
  onRemoveContext,
  onSaveEdit,
  onSend,
  profile,
  ref,
  reply,
  target,
  viewerId,
}: ComposerProps) => {
  const t = useTranslations("@vitnode/chats.composer");
  const format = useFormatter();
  const isCoarse = useCoarsePointer();
  const conversationId = conversation?.id ?? null;
  const inputRef = React.useRef<EditorHandle>(null);
  const pickerRef = React.useRef<HTMLInputElement>(null);
  const statusId = React.useId();
  const [draft] = React.useState(() => readDraft(target)?.body ?? null);
  const [body, setBody] = React.useState<null | RichTextDocument>(draft);
  const [showsToolbar, setShowsToolbar] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);
  const { accept, attach, canAttach, files } = useAttach({
    capabilities,
    conversationId,
    profile,
  });
  const secondsLeft = useCooldown(conversationId);
  const typing = useTypingSignal(
    conversationId,
    profile?.preferences.shareTyping ?? false,
  );

  // The last body this field wrote or took over; any other came from outside.
  const knownBody = React.useRef(draft);
  const keepDraft = useStableCallback((next: null | RichTextDocument) => {
    knownBody.current = next;
    const { body: _body, ...rest } = readDraft(target) ?? { body: null };
    const isWorthKeeping =
      next !== null || Object.values(rest).some(value => value != null);
    writeDraft(target, isWorthKeeping ? { ...rest, body: next } : null);
  });

  // Editing borrows the field: the draft stays stored and comes back after.
  const editId = edit?.id ?? null;
  const shownEdit = React.useRef<null | number>(null);
  /** Something other than what is being saved is in the field. */
  const hasMovedOn = React.useRef(false);
  const swapBody = useStableCallback(() => {
    hasMovedOn.current = true;
    const stored = readDraft(target)?.body ?? null;
    if (!edit) knownBody.current = stored;
    const next = edit ? edit.body : stored;
    setBody(next);
    inputRef.current?.setBody(next);
    inputRef.current?.focus();
  });
  React.useEffect(() => {
    if (shownEdit.current === editId) return;
    shownEdit.current = editId;
    swapBody();
  }, [editId, swapBody]);

  // Sharing adds a link to what is stored, which always has the text typed so far.
  const storedBody = useDraft(target)?.body ?? null;
  const takeStored = useStableCallback((next: null | RichTextDocument) => {
    if (edit || next === knownBody.current) return;
    knownBody.current = next;
    setBody(next);
    inputRef.current?.setBody(next);
  });
  React.useEffect(() => {
    takeStored(storedBody);
  }, [storedBody, takeStored]);

  React.useImperativeHandle(ref, () => ({
    attach,
    focus: () => inputRef.current?.focus(),
  }));

  const text = React.useMemo(() => bodyToText(body).trim(), [body]);
  const { maxLength } = capabilities;
  const over = text.length - maxLength;
  const isUploading = files.some(file => file.status !== "done");
  const hasFailedFile = files.some(file => file.status === "error");
  const hasContent =
    text !== "" || (edit ? edit.canBeEmpty : files.length > 0 || hasContext);
  const canSend =
    hasContent &&
    over <= 0 &&
    !isBusy &&
    !isSaving &&
    (edit !== null || (!isUploading && secondsLeft === 0));

  const change = (next: null | RichTextDocument) => {
    setBody(next);
    hasMovedOn.current = true;
    if (edit) return;
    keepDraft(next);
    if (bodyToText(next).trim() === "") typing.current?.stop();
    else typing.current?.input();
  };

  const submit = () => {
    if (!canSend) return;
    typing.current?.stop();
    const message = trimBody(body) ?? EMPTY_BODY;
    if (edit) {
      if (!onSaveEdit) return;
      setIsSaving(true);
      hasMovedOn.current = false;
      void onSaveEdit(edit.id, message)
        .then(isSaved => {
          if (isSaved && !hasMovedOn.current) onCancelEdit?.();
        })
        .finally(() => {
          setIsSaving(false);
        });

      return;
    }
    onSend({
      body: message,
      files: conversationId === null ? [] : takeFiles(conversationId),
    });
    // A new conversation keeps the text until the server has accepted it.
    if (conversationId === null) return;
    setBody(null);
    inputRef.current?.setBody(null);
    keepDraft(null);
  };

  const sendLabel = t(edit ? "save" : "send");
  const formatLabel = t(showsToolbar ? "format_hide" : "format_show");
  const count = t("limit.count", {
    count: format.number(text.length),
    max: format.number(maxLength),
  });

  return (
    <div className="shrink-0 px-3 pb-3">
      <InputGroup className="h-auto flex-col items-stretch rounded-xl">
        {edit ? (
          <ComposerBar
            cancelLabel={t("edit.cancel")}
            icon={PencilSimpleIcon}
            onCancel={() => onCancelEdit?.()}
            title={t("edit.title")}
          />
        ) : reply ? (
          <ComposerBar
            cancelLabel={t("reply.cancel")}
            icon={ArrowBendUpLeftIcon}
            onCancel={() => onCancelReply?.()}
            preview={reply.preview}
            title={t("reply.title", { name: reply.name })}
          />
        ) : null}
        {hasContext && !edit && (
          <ComposerBar
            cancelLabel={t("context.remove")}
            icon={LinkSimpleIcon}
            onCancel={() => onRemoveContext?.()}
            title={t("context.title")}
          />
        )}
        {conversationId !== null && !edit && (
          <PendingFiles conversationId={conversationId} files={files} />
        )}
        <ComposerInput
          autoFocus={autoFocus}
          describedBy={statusId}
          hasTouchKeyboard={isCoarse}
          initialBody={draft}
          label={label}
          mentionAllLabel={t("mention.all")}
          mentions={{
            canMentionAll: capabilities.canMentionAll,
            conversation,
            viewerId,
          }}
          onArrowUp={() => (edit ? false : (onEditLast?.() ?? false))}
          onBlur={() => typing.current?.stop()}
          onChange={change}
          onEscape={() => {
            if (edit) onCancelEdit?.();
            else if (reply) onCancelReply?.();
            else return false;

            return true;
          }}
          onFiles={attach}
          onSubmit={submit}
          placeholder={t(edit ? "placeholder_edit" : "placeholder")}
          ref={inputRef}
          showsToolbar={showsToolbar}
        />
        <div className="flex items-center gap-0.5 p-1.5 pointer-coarse:gap-2.5">
          <TooltipGroup>
            {canAttach && !edit && (
              <>
                <input
                  accept={accept}
                  aria-label={t("attach")}
                  className="sr-only"
                  multiple
                  onChange={event => {
                    attach([...(event.target.files ?? [])]);
                    event.target.value = "";
                  }}
                  ref={pickerRef}
                  tabIndex={-1}
                  type="file"
                />
                <TooltipWithContent text={t("attach")}>
                  <Button
                    aria-label={t("attach")}
                    onClick={() => pickerRef.current?.click()}
                    size="icon-sm"
                    variant="ghost"
                  >
                    <PaperclipIcon
                      aria-hidden
                      className="size-4.5"
                      weight="duotone"
                    />
                  </Button>
                </TooltipWithContent>
              </>
            )}
            <TooltipWithContent text={formatLabel}>
              <Button
                aria-expanded={showsToolbar}
                aria-label={formatLabel}
                onClick={() => {
                  setShowsToolbar(!showsToolbar);
                }}
                onMouseDown={event => {
                  // Keeps the caret and selection in the text.
                  event.preventDefault();
                }}
                size="icon-sm"
                variant="ghost"
              >
                <TextAaIcon aria-hidden className="size-4.5" />
              </Button>
            </TooltipWithContent>
            <EmojiButton
              onSelect={emoji => inputRef.current?.insertText(emoji)}
            />
          </TooltipGroup>
          <p
            className={cn(
              "text-muted-foreground min-w-0 flex-1 truncate px-1 text-end text-xs tabular-nums",
              over > 0 && "text-warn font-medium",
            )}
            id={statusId}
          >
            {over > 0
              ? t("limit.over", { count: over })
              : secondsLeft > 0 && !edit
                ? t("cooldown", {
                    time: format.number(secondsLeft, {
                      style: "unit",
                      unit: "second",
                      unitDisplay: "short",
                    }),
                  })
                : isUploading && !edit
                  ? t(hasFailedFile ? "files.failed" : "files.wait")
                  : text.length >= maxLength * COUNT_FROM
                    ? count
                    : null}
          </p>
          <TooltipWithContent text={sendLabel}>
            <Button
              aria-label={sendLabel}
              disabled={!canSend}
              isLoading={isBusy || isSaving}
              onClick={submit}
              onMouseDown={event => {
                // The on-screen keyboard stays open between messages.
                event.preventDefault();
              }}
              size="icon-sm"
            >
              <ActionSwapIcon value={edit ? "save" : "send"}>
                {edit ? (
                  <CheckIcon aria-hidden />
                ) : (
                  <PaperPlaneRightIcon
                    aria-hidden
                    className="rtl:-scale-x-100"
                    weight="fill"
                  />
                )}
              </ActionSwapIcon>
            </Button>
          </TooltipWithContent>
          {conversation && capabilities.canSchedule && !edit && (
            <SendOptions
              canSchedule={hasContent && over <= 0 && !isUploading && !isBusy}
              conversation={conversation}
              hasContext={hasContext}
              getMessage={() => ({
                body: trimBody(body) ?? EMPTY_BODY,
                fileIds: files.flatMap(({ uploaded }) =>
                  uploaded ? [uploaded.id] : [],
                ),
                replyToId: reply?.id ?? null,
              })}
              onScheduled={() => {
                takeFiles(conversation.id);
                setBody(null);
                inputRef.current?.setBody(null);
                keepDraft(null);
                onCancelReply?.();
              }}
              viewerId={viewerId}
            />
          )}
        </div>
      </InputGroup>
    </div>
  );
};
