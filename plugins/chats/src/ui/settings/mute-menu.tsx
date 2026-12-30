import {
  AtIcon,
  BellIcon,
  BellSimpleSlashIcon,
  BellSlashIcon,
} from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@vitnode/core/components/ui/drawer";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@vitnode/core/components/ui/popover";
import {
  RadioGroup,
  RadioGroupItem,
} from "@vitnode/core/components/ui/radio-group";
import { TooltipWithContent } from "@vitnode/core/components/ui/tooltip";
import { useIsMobile } from "@vitnode/core/hooks/use-mobile";
import React from "react";
import { useFormatter, useTranslations } from "use-intl";

import type { ConversationSummary } from "@/contract/conversations";
import type { NotificationMode } from "@/contract/values";

import { NOTIFICATION_MODES } from "@/contract/values";

import { isAhead } from "./local-time";
import { UntilPicker } from "./until-picker";
import { useNotificationSetting } from "./use-notification-setting";

type Target = Pick<ConversationSummary, "id" | "kind" | "viewer">;

const MODE_ICONS = { all: BellIcon, mentions: AtIcon, none: BellSlashIcon };

/** Whether nothing of a conversation alerts the viewer now: muted for good, or for a while. */
export const isMuted = ({ viewer }: Pick<Target, "viewer">): boolean =>
  viewer.notificationMode === "none" || isAhead(viewer.mutedUntil);

/**
 * How one conversation notifies: all messages, mentions only or muted, and a
 * temporary mute that returns to the choice above it. Needs the
 * `@vitnode/chats.settings` messages. Put it in any popover, drawer or page.
 */
export const NotificationOptions = ({
  conversation,
}: {
  conversation: Target;
}) => {
  const t = useTranslations("@vitnode/chats.settings.mute");
  const format = useFormatter();
  const id = React.useId();
  const { isPending, mutate } = useNotificationSetting(conversation);
  const { viewer } = conversation;
  const pausedUntil = isAhead(viewer.mutedUntil) ? viewer.mutedUntil : null;
  // During a pause the mode that applies is "none"; the choice it returns to is the override.
  const mode =
    viewer.notificationOverride ??
    (conversation.kind === "global"
      ? "none"
      : pausedUntil
        ? "all"
        : viewer.notificationMode);

  return (
    <div className="flex flex-col gap-4">
      <RadioGroup
        aria-label={t("modes")}
        className="gap-1"
        disabled={isPending}
        onValueChange={value => {
          mutate({
            mutedUntil: null,
            notificationOverride: value as NotificationMode,
          });
        }}
        value={mode}
      >
        {NOTIFICATION_MODES.map(value => {
          const Icon = MODE_ICONS[value];

          return (
            <label
              className="hover:bg-muted flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm pointer-coarse:min-h-11"
              htmlFor={`${id}-${value}`}
              key={value}
            >
              <Icon
                aria-hidden="true"
                className="text-muted-foreground size-4 shrink-0"
                weight="duotone"
              />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-medium">{t(`mode.${value}`)}</span>
                <span className="text-muted-foreground text-xs leading-relaxed">
                  {t(
                    value === "none" && conversation.kind === "global"
                      ? "mode_desc.none_global"
                      : `mode_desc.${value}`,
                  )}
                </span>
              </span>
              <RadioGroupItem id={`${id}-${value}`} value={value} />
            </label>
          );
        })}
      </RadioGroup>

      {mode === "none" ? null : (
        <div className="flex flex-col gap-3 border-t pt-4">
          {pausedUntil ? (
            <div className="flex flex-col items-start gap-2">
              <p className="text-sm leading-relaxed">
                {t("paused_until", {
                  time: format.dateTime(new Date(pausedUntil), {
                    dateStyle: "medium",
                    timeStyle: "short",
                  }),
                })}
              </p>
              <Button
                isLoading={isPending}
                onClick={() => {
                  mutate({ mutedUntil: null });
                }}
                size="sm"
                variant="secondary"
              >
                <BellIcon aria-hidden="true" weight="duotone" />
                {t("resume")}
              </Button>
            </div>
          ) : (
            <>
              <p className="text-sm font-medium">{t("pause")}</p>
              <UntilPicker
                disabled={isPending}
                onUntil={mutedUntil => {
                  mutate({ mutedUntil });
                }}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
};

/**
 * The bell button of a conversation, opening {@link NotificationOptions} in a
 * popover, or in a bottom drawer on phones. Control it with `open` to open it
 * from a menu item; leave `trigger` out then.
 */
export const MuteMenu = ({
  conversation,
  onOpenChange,
  open: controlledOpen,
  trigger = true,
}: {
  conversation: Target;
  onOpenChange?: (open: boolean) => void;
  open?: boolean;
  /** `false` renders no button; opens in a drawer from `open` alone. */
  trigger?: boolean;
}) => {
  const t = useTranslations("@vitnode/chats.settings.mute");
  const isMobile = useIsMobile();
  const [ownOpen, setOwnOpen] = React.useState(false);
  const open = controlledOpen ?? ownOpen;
  const setOpen = (next: boolean) => {
    setOwnOpen(next);
    onOpenChange?.(next);
  };
  const button = (
    <Button
      aria-label={t("open")}
      onClick={
        isMobile
          ? () => {
              setOpen(true);
            }
          : undefined
      }
      size="icon-sm"
      variant="ghost"
    >
      {isMuted(conversation) ? (
        <BellSimpleSlashIcon aria-hidden="true" weight="duotone" />
      ) : (
        <BellIcon aria-hidden="true" weight="duotone" />
      )}
    </Button>
  );

  if (isMobile || !trigger) {
    return (
      <>
        {trigger ? (
          <TooltipWithContent text={t("open")}>{button}</TooltipWithContent>
        ) : null}
        <Drawer onOpenChange={setOpen} open={open}>
          <DrawerContent>
            <DrawerHeader>
              <DrawerTitle>{t("title")}</DrawerTitle>
              <DrawerDescription>{t("desc")}</DrawerDescription>
            </DrawerHeader>
            <div className="mx-auto w-full max-w-md overflow-y-auto overscroll-contain px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <NotificationOptions conversation={conversation} />
            </div>
          </DrawerContent>
        </Drawer>
      </>
    );
  }

  return (
    <Popover onOpenChange={setOpen} open={open}>
      <TooltipWithContent text={t("open")}>
        <PopoverTrigger render={button} />
      </TooltipWithContent>
      <PopoverContent
        align="end"
        className="max-h-(--available-height) w-80 overflow-y-auto"
      >
        <PopoverHeader>
          <PopoverTitle>{t("title")}</PopoverTitle>
          <PopoverDescription>{t("desc")}</PopoverDescription>
        </PopoverHeader>
        <NotificationOptions conversation={conversation} />
      </PopoverContent>
    </Popover>
  );
};
