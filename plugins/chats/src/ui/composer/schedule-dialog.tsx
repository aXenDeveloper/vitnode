import type { RichTextDocument } from "@vitnode/api/content/rich-text/document";

import { CheckIcon, ClockIcon } from "@phosphor-icons/react/ssr";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vitnode/core/components/ui/dialog";
import { InputGroup } from "@vitnode/core/components/ui/input-group";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { Conversation } from "@/contract/conversations";
import type { ScheduledMessage } from "@/contract/messages";

import { scheduleMessage, updateScheduled } from "@/client/api";
import { useChatsErrorText } from "@/client/error-text";
import { chatsKeys } from "@/client/queries";

import type { ScheduleContent } from "./send-options";

import { EMPTY_BODY, bodyToText, trimBody } from "./body";
import { ComposerInput } from "./composer-input";
import {
  browserTimeZone,
  ScheduleTimeField,
  useScheduledTimeText,
  useScheduleTime,
} from "./schedule-time";

const nothing = () => undefined;
const unhandled = () => false;

/**
 * Sets when a message is sent, or changes one that is still waiting. Give it a
 * new `key` each time it opens: what was typed and cancelled must not stay.
 */
const ScheduleDialog = ({
  conversation,
  isOpen,
  message,
  onDone,
  onOpenChange,
  scheduled,
  viewerId,
}: {
  conversation: Conversation;
  isOpen: boolean;
  /** What to send. For a waiting message, what it holds now. */
  message: ScheduleContent;
  onDone?: () => void;
  onOpenChange: (isOpen: boolean) => void;
  /** The waiting message being changed. */
  scheduled?: ScheduledMessage;
  viewerId: number;
}) => {
  const t = useTranslations("@vitnode/chats.composer");
  const errorText = useChatsErrorText();
  const timeText = useScheduledTimeText();
  const queryClient = useQueryClient();
  const time = useScheduleTime(scheduled?.sendAt);
  const [body, setBody] = React.useState<null | RichTextDocument>(message.body);
  const [isPending, setIsPending] = React.useState(false);
  const { canMentionAll, maxLength } = conversation.capabilities;
  const text = bodyToText(body).trim();
  const over = text.length - maxLength;
  const isEmpty = text === "" && (scheduled?.files.length ?? 0) === 0;

  const submit = async () => {
    const sendAt = time.check();
    if (!sendAt) return;
    const timeZone = browserTimeZone();
    setIsPending(true);
    try {
      if (scheduled) {
        await updateScheduled(scheduled.id, {
          body: trimBody(body) ?? EMPTY_BODY,
          sendAt,
          timeZone,
          version: scheduled.version,
        });
      } else {
        await scheduleMessage(conversation.id, {
          ...message,
          sendAt,
          timeZone,
        });
      }
      void queryClient.invalidateQueries({
        queryKey: chatsKeys.scheduled(viewerId, conversation.id),
      });
      const description = t(
        scheduled ? "schedule.saved_desc" : "schedule.done_desc",
        { time: timeText(sendAt) },
      );
      toast.success(t(scheduled ? "schedule.saved" : "schedule.done"), {
        description,
      });
      onOpenChange(false);
      onDone?.();
    } catch (error) {
      toast.error(t(scheduled ? "schedule.save_failed" : "schedule.failed"), {
        description: errorText(error),
      });
    } finally {
      setIsPending(false);
    }
  };

  return (
    <Dialog
      onOpenChange={next => {
        // Once saved it clears the composer, so nothing may be typed there yet.
        if (!isPending) onOpenChange(next);
      }}
      open={isOpen}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {t(scheduled ? "schedule.title_edit" : "schedule.title")}
          </DialogTitle>
          <DialogDescription>{t("schedule.desc")}</DialogDescription>
        </DialogHeader>
        {scheduled && (
          <div className="flex flex-col gap-1.5">
            <InputGroup className="h-auto flex-col items-stretch">
              <ComposerInput
                autoFocus={false}
                hasTouchKeyboard
                initialBody={message.body}
                label={t("schedule.text")}
                mentionAllLabel={t("mention.all")}
                mentions={{ canMentionAll, conversation, viewerId }}
                onArrowUp={unhandled}
                onBlur={nothing}
                onChange={setBody}
                onEscape={unhandled}
                onFiles={nothing}
                onSubmit={() => void submit()}
                placeholder={t("placeholder")}
                ref={null}
                showsToolbar={false}
              />
            </InputGroup>
            {over > 0 && (
              <p className="text-warn text-xs font-medium" role="alert">
                {t("limit.over", { count: over })}
              </p>
            )}
          </div>
        )}
        <ScheduleTimeField {...time} />
        <DialogFooter>
          <DialogCancel disabled={isPending} />
          <Button
            disabled={over > 0 || (!!scheduled && isEmpty)}
            isLoading={isPending}
            onClick={() => void submit()}
          >
            {scheduled ? (
              <CheckIcon aria-hidden />
            ) : (
              <ClockIcon aria-hidden weight="duotone" />
            )}
            {t(scheduled ? "schedule.save" : "schedule.submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ScheduleDialog;
