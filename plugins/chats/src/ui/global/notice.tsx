import type { RichTextNode } from "@vitnode/api/content/rich-text/document";

import {
  CaretRightIcon,
  PushPinIcon,
  TimerIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@vitnode/core/components/ui/button";
import { useTranslations } from "use-intl";

import type { Conversation } from "@/contract/conversations";

import { pinsQueryOptions } from "@/client/queries";
import { useViewerId } from "@/client/viewer";
import { bodyToText } from "@/ui/composer/body";
import { PinsTab } from "@/ui/group/pins-tab";

import { ResponsivePopup } from "./responsive-popup";

/** A body without what its spoilers hide. */
const masked = (node: RichTextNode): RichTextNode => ({
  ...node,
  content: node.content?.map(masked),
  text: node.marks?.some(mark => mark.type === "spoiler") ? "…" : node.text,
});

/** What moderators keep on top of the global chat: pinned messages and slow mode. */
export const GlobalNotice = ({
  conversation,
  onJump,
  slowModeSeconds,
}: {
  conversation: Conversation;
  onJump: (sequence: number) => void;
  slowModeSeconds: number;
}) => {
  const t = useTranslations("@vitnode/chats.global.notice");
  const viewerId = useViewerId() ?? 0;
  const pins =
    useQuery(pinsQueryOptions(viewerId, conversation.id)).data?.messages ?? [];
  const newest = pins[0];
  if (!newest && slowModeSeconds === 0) return null;
  const text = newest?.body ? bodyToText(masked(newest.body)).trim() : "";

  return (
    <div className="bg-muted/50 flex shrink-0 flex-col border-b text-xs">
      {newest ? (
        <ResponsivePopup
          description={t("desc")}
          title={t("title")}
          trigger={
            <Button
              aria-label={t("show")}
              className="h-auto min-h-9 w-full justify-start gap-2 rounded-none px-3 py-1.5 text-start text-xs font-normal"
              size="sm"
              variant="ghost"
            >
              <PushPinIcon
                aria-hidden="true"
                className="text-muted-foreground"
                weight="duotone"
              />
              <span className="min-w-0 flex-1 truncate">
                {pins.length > 1 || !text ? (
                  t("pinned_count", { count: pins.length })
                ) : (
                  <>
                    <span className="font-medium">{t("pinned")}</span> {text}
                  </>
                )}
              </span>
              <CaretRightIcon aria-hidden="true" />
            </Button>
          }
        >
          {close => (
            <PinsTab
              conversation={conversation}
              onJump={sequence => {
                close();
                onJump(sequence);
              }}
            />
          )}
        </ResponsivePopup>
      ) : null}
      {slowModeSeconds > 0 ? (
        <p className="text-muted-foreground flex min-h-8 items-center gap-2 px-3 py-1.5">
          <TimerIcon
            aria-hidden="true"
            className="size-4 shrink-0"
            weight="duotone"
          />
          {t("slow", {
            duration:
              slowModeSeconds % 60 === 0
                ? t("minutes", { count: slowModeSeconds / 60 })
                : t("seconds", { count: slowModeSeconds }),
          })}
        </p>
      ) : null}
    </div>
  );
};
