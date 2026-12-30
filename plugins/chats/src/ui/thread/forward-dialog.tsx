import {
  ArrowBendUpRightIcon,
  MagnifyingGlassIcon,
} from "@phosphor-icons/react/ssr";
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
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@vitnode/core/components/ui/input-group";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { ChatMessage } from "@/contract/messages";

import { forwardMessage } from "@/client/api";
import { useChatsErrorText } from "@/client/error-text";

import { newClientId } from "./client-id";
import { ForwardTargets } from "./forward-targets";

/** The most conversations one message can go to at once. */
const MAX_TARGETS = 5;
const SEARCH_DELAY_MS = 300;

/** Picks where a message goes. Its own conversation is not offered. */
const ForwardDialog = ({
  isOpen,
  message,
  onOpenChange,
  viewerId,
}: {
  isOpen: boolean;
  message: ChatMessage;
  onOpenChange: (isOpen: boolean) => void;
  viewerId: number;
}) => {
  const t = useTranslations("@vitnode/chats.thread");
  const errorText = useChatsErrorText();
  const [text, setText] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [selected, setSelected] = React.useState<ReadonlySet<number>>(
    () => new Set(),
  );
  const [isPending, setIsPending] = React.useState(false);
  // The same until it is sent, so trying again sends nothing twice.
  const [clientId, setClientId] = React.useState(newClientId);
  const [isSent, setIsSent] = React.useState(false);
  // It stays mounted: opening it once more starts over.
  if (isOpen && isSent) {
    setIsSent(false);
    setSelected(new Set());
    setText("");
    setSearch("");
  }

  React.useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(text.trim());
    }, SEARCH_DELAY_MS);

    return () => {
      clearTimeout(timer);
    };
  }, [text]);

  const submit = async () => {
    setIsPending(true);
    try {
      const { refused, sent } = await forwardMessage(
        { conversationId: message.conversationId, messageId: message.id },
        { clientId, conversationIds: [...selected] },
      );
      if (sent.length === 0) {
        toast.error(t("forward.none"), { description: t("forward.none_desc") });

        return;
      }
      if (refused.length > 0) {
        toast.warning(t("forward.partial"), {
          description: t("forward.partial_desc", { count: refused.length }),
        });
      } else {
        toast.success(t("forward.done"), {
          description: t("forward.done_desc", { count: sent.length }),
        });
      }
      setClientId(newClientId());
      setIsSent(true);
      onOpenChange(false);
    } catch (error) {
      toast.error(t("failed.forward"), { description: errorText(error) });
    } finally {
      setIsPending(false);
    }
  };

  return (
    <Dialog
      onOpenChange={next => {
        if (!isPending) onOpenChange(next);
      }}
      open={isOpen}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("forward.title")}</DialogTitle>
          <DialogDescription>
            {t("forward.desc", { limit: MAX_TARGETS })}
          </DialogDescription>
        </DialogHeader>
        <InputGroup>
          <InputGroupAddon>
            <MagnifyingGlassIcon aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            aria-label={t("forward.search")}
            onChange={event => {
              setText(event.target.value);
            }}
            placeholder={t("forward.search")}
            type="search"
            value={text}
          />
        </InputGroup>
        <div className="-mx-2 h-72 max-h-[40dvh] overflow-y-auto overscroll-contain">
          <ForwardTargets
            excludedId={message.conversationId}
            isFull={selected.size >= MAX_TARGETS}
            onToggle={id => {
              setSelected(current => {
                const next = new Set(current);
                if (!next.delete(id)) next.add(id);

                return next;
              });
            }}
            search={search}
            selected={selected}
            viewerId={viewerId}
          />
        </div>
        <DialogFooter>
          <DialogCancel disabled={isPending} />
          <Button
            disabled={selected.size === 0}
            isLoading={isPending}
            onClick={() => void submit()}
          >
            <ArrowBendUpRightIcon aria-hidden className="rtl:-scale-x-100" />
            {t("forward.submit", { count: selected.size })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ForwardDialog;
