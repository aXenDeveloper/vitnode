import type React from "react";

import { ChecksIcon, SlidersHorizontalIcon } from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TooltipGroup, TooltipWithContent } from "@/components/ui/tooltip";

import type { NotificationsFeedFilter } from "./notifications-query";

import { MarkAllReadConfirm } from "./mark-all-read-confirm";
import {
  NOTIFICATION_SETTINGS_HREF,
  NOTIFICATIONS_FEED_FILTERS,
} from "./notifications-query";
import { UnreadCountBadge } from "./unread-count-badge";

const FRAME_BUTTON_CLASS_NAME = "hover:bg-popover dark:hover:bg-popover";

export interface NotificationsPanelContentProps {
  filter: NotificationsFeedFilter;
  onClose: () => void;
  onFilterChange: (filter: NotificationsFeedFilter) => void;
  onMarkAllRead: () => Promise<void>;
  renderFeed: (filter: NotificationsFeedFilter) => React.ReactNode;
  /** `drawer` fits the feed to the phone's height. */
  surface: "drawer" | "popover";
  /** The surface's accessible title, wrapping the visible heading. */
  Title: React.ComponentType<{ children: React.ReactNode; className?: string }>;
  unread: number;
}

/**
 * The inbox the notifications item opens: heading with a settings link, the
 * Unread / All / Mentions tabs over the feed, and "Mark all as read". The
 * same content in the header's popover and the bottom bar's drawer.
 */
export const NotificationsPanelContent = ({
  filter,
  onClose,
  onFilterChange,
  onMarkAllRead,
  renderFeed,
  surface,
  Title,
  unread,
}: NotificationsPanelContentProps) => {
  const t = useTranslations("core.global.notifications");

  return (
    <div
      className={cn(
        "bg-muted flex min-h-0 flex-col gap-1 p-1",
        surface === "drawer" &&
          "flex-1 px-2 pb-[max(env(safe-area-inset-bottom),0.5rem)]",
      )}
      data-page-transition="fade"
    >
      <TooltipGroup>
        <Tabs
          className="min-h-0 flex-1 gap-1"
          onValueChange={value =>
            onFilterChange(value as NotificationsFeedFilter)
          }
          value={filter}
        >
          <div className="flex items-center justify-between gap-2 ps-3.5 pe-1 pt-0.5">
            <Title className="text-base">{t("title")}</Title>
            <TooltipWithContent text={t("settings")}>
              <Button
                aria-label={t("settings")}
                className={FRAME_BUTTON_CLASS_NAME}
                nativeButton={false}
                onClick={onClose}
                render={<Link to={NOTIFICATION_SETTINGS_HREF} />}
                size="icon-sm"
                variant="ghost"
              >
                <SlidersHorizontalIcon aria-hidden weight="duotone" />
              </Button>
            </TooltipWithContent>
          </div>
          <TabsList
            aria-label={t("filters_label")}
            // Blends into the frame; the active pill matches the feed card.
            className="**:data-[slot=tabs-indicator]:bg-popover! w-full bg-transparent ring-0"
          >
            {NOTIFICATIONS_FEED_FILTERS.map(value => (
              <TabsTrigger
                className={cn(
                  "min-w-0 max-sm:basis-auto max-sm:px-1.5",
                  // Only the longest label shortens on the narrowest phones.
                  value !== "unread" && "max-sm:shrink-0",
                )}
                key={value}
                value={value}
              >
                <span className="truncate">{t(`filter.${value}`)}</span>
                {value === "unread" ? (
                  <UnreadCountBadge
                    className="bg-foreground/10 text-foreground h-5 min-w-5 rounded-full px-1.5 text-xs tabular-nums"
                    count={unread}
                  />
                ) : null}
              </TabsTrigger>
            ))}
          </TabsList>

          <div
            className={cn(
              "bg-popover ring-border relative overflow-hidden rounded-lg shadow-xs ring-1",
              surface === "drawer" ? "h-[60dvh]" : "h-112 max-h-[60dvh]",
            )}
          >
            {NOTIFICATIONS_FEED_FILTERS.map(value => (
              <TabsContent className="h-full" key={value} value={value}>
                {renderFeed(value)}
              </TabsContent>
            ))}
          </div>
        </Tabs>

        <div className="flex items-center justify-end gap-2 px-1 pb-0.5">
          <MarkAllReadConfirm onConfirm={onMarkAllRead} unread={unread}>
            <Button
              className={FRAME_BUTTON_CLASS_NAME}
              disabled={unread === 0}
              size="sm"
              variant="ghost"
            >
              <ChecksIcon aria-hidden />
              {t("mark_all_read")}
            </Button>
          </MarkAllReadConfirm>
        </div>
      </TooltipGroup>
    </div>
  );
};
