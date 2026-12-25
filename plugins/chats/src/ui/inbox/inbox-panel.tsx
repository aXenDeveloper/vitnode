import type { NavItemPanelProps } from "@vitnode/core/lib/nav-items";

import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ChatSlashIcon,
  NotePencilIcon,
  GearIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@vitnode/core/components/ui/alert";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@vitnode/core/components/ui/tabs";
import {
  TooltipGroup,
  TooltipWithContent,
} from "@vitnode/core/components/ui/tooltip";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { UnreadCountBadge } from "@vitnode/core/views/notifications/unread-count-badge";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { setCreateGroupOpen } from "@/client/compose-store";
import { openConversation, openMember } from "@/client/dock-store";
import { badgeQueryOptions, useViewerProfile } from "@/client/queries";
import { useViewerId } from "@/client/viewer";

import { useDelayed } from "../use-delayed";
import { InboxList } from "./inbox-list";
import {
  inboxScrollTop,
  keepInboxScrollTop,
  setInboxView,
  useInboxView,
} from "./inbox-view";
import { NewMessage } from "./new-message";
import { SearchInput } from "./search-input";

const FILTERS = ["all", "unread", "groups", "requests"] as const;
type Filter = (typeof FILTERS)[number];

const FRAME_BUTTON_CLASS_NAME = "hover:bg-popover dark:hover:bg-popover";

/** A scroller that comes back to where it was left. */
const KeptScroller = ({ children }: { children: React.ReactNode }) => {
  const restore = React.useCallback((node: HTMLDivElement | null) => {
    if (node) node.scrollTop = inboxScrollTop();
  }, []);

  return (
    <div
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
      onScroll={event => keepInboxScrollTop(event.currentTarget.scrollTop)}
      ref={restore}
    >
      {children}
    </div>
  );
};

const FrameButton = ({
  children,
  label,
  ...props
}: Omit<
  React.ComponentProps<typeof Button>,
  "aria-label" | "size" | "variant"
> & {
  label: string;
}) => (
  <TooltipWithContent text={label}>
    <Button
      aria-label={label}
      className={FRAME_BUTTON_CLASS_NAME}
      size="icon-sm"
      variant="ghost"
      {...props}
    >
      {children}
    </Button>
  </TooltipWithContent>
);

/**
 * What the Messages item opens: the viewer's conversations behind All / Unread /
 * Groups / Requests, a search, and starting a new one. The same content in the
 * header's popover and in the bottom bar's sheet.
 */
export const InboxPanel = ({ close, surface, Title }: NavItemPanelProps) => {
  const t = useTranslations("@vitnode/chats.inbox");
  const viewerId = useViewerId() ?? 0;
  const { filter, search: text } = useInboxView();
  const [isComposing, setIsComposing] = React.useState(false);
  const search = useDelayed(text.trim());
  const profile = useViewerProfile().data;
  const badge = useQuery({
    ...badgeQueryOptions(viewerId),
    enabled: viewerId > 0,
  }).data;
  const canStart = profile?.limits.canStart ?? false;
  const canCreateGroups =
    (profile?.settings.groupsEnabled && profile.limits.canCreateGroups) ??
    false;
  const isDirectOff =
    profile?.settings.directEnabled && !profile.preferences.allowDirect;
  // Threads the panel opens go back to it, which only a phone offers.
  const from = surface === "drawer" ? "inbox" : "page";

  const open = (conversationId: number): void => {
    close();
    openConversation(conversationId, { focus: surface !== "drawer", from });
  };
  const count: Partial<Record<Filter, number>> = {
    requests: badge?.requests,
    unread: badge?.unread,
  };

  const newMessage = canStart ? (
    <Button onClick={() => setIsComposing(true)} size="sm" variant="outline">
      <NotePencilIcon aria-hidden="true" weight="duotone" />
      {t("new_message")}
    </Button>
  ) : undefined;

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
          onValueChange={value => setInboxView({ filter: value as Filter })}
          value={filter}
        >
          <div className="flex items-center gap-1 ps-3.5 pe-1 pt-0.5">
            {isComposing ? (
              <FrameButton
                label={t("compose.back")}
                onClick={() => setIsComposing(false)}
              >
                <ArrowLeftIcon aria-hidden="true" className="rtl:rotate-180" />
              </FrameButton>
            ) : null}
            <Title className="me-auto text-base">
              {isComposing ? t("compose.title") : t("title")}
            </Title>
            {isComposing ? null : (
              <>
                {canStart ? (
                  <FrameButton
                    label={t("new_message")}
                    onClick={() => setIsComposing(true)}
                  >
                    <NotePencilIcon aria-hidden="true" weight="duotone" />
                  </FrameButton>
                ) : null}
                {canCreateGroups ? (
                  <FrameButton
                    label={t("new_group")}
                    onClick={() => {
                      close();
                      setCreateGroupOpen(true);
                    }}
                  >
                    <UsersThreeIcon aria-hidden="true" weight="duotone" />
                  </FrameButton>
                ) : null}
                <FrameButton
                  label={t("settings")}
                  nativeButton={false}
                  onClick={close}
                  render={<HrefLink href="/chats/settings" />}
                >
                  <GearIcon aria-hidden="true" weight="duotone" />
                </FrameButton>
              </>
            )}
          </div>

          {isComposing ? null : (
            <TabsList
              aria-label={t("filters_label")}
              // Blends into the frame; the active pill matches the list's card.
              className="**:data-[slot=tabs-indicator]:bg-popover! w-full bg-transparent ring-0"
            >
              {FILTERS.map(value => (
                <TabsTrigger
                  // As wide as its words: longer languages scroll the row on
                  // small phones, and no label is ever cut.
                  className="shrink-0 basis-auto px-1.5"
                  key={value}
                  value={value}
                >
                  {t(`filter.${value}`)}
                  {value in count ? (
                    <UnreadCountBadge
                      className="bg-foreground/10 text-foreground h-5 min-w-5 rounded-full px-1.5 text-xs tabular-nums"
                      count={count[value] ?? 0}
                    />
                  ) : null}
                </TabsTrigger>
              ))}
            </TabsList>
          )}

          <div
            className={cn(
              "bg-popover ring-border relative overflow-hidden rounded-lg shadow-xs ring-1",
              surface === "drawer" ? "h-[60dvh]" : "h-112 max-h-[60dvh]",
            )}
          >
            {isComposing ? (
              <NewMessage
                onPick={person => {
                  close();
                  openMember(person.id, { from, person });
                }}
                viewerId={viewerId}
              />
            ) : (
              FILTERS.map(value => (
                <TabsContent
                  className="flex h-full min-h-0 flex-col"
                  key={value}
                  value={value}
                >
                  <div className="border-b p-2">
                    <SearchInput
                      label={t("search")}
                      onChange={next => setInboxView({ search: next })}
                      placeholder={t("search_placeholder")}
                      value={text}
                    />
                  </div>
                  <KeptScroller>
                    {isDirectOff ? (
                      <Alert className="m-1.5 w-auto" variant="info">
                        <ChatSlashIcon aria-hidden="true" weight="duotone" />
                        <AlertTitle>{t("direct_off.title")}</AlertTitle>
                        <AlertDescription>
                          {t("direct_off.desc")}
                        </AlertDescription>
                      </Alert>
                    ) : null}
                    <InboxList
                      emptyAction={
                        value === "requests" ? undefined : newMessage
                      }
                      filter={value}
                      onOpen={open}
                      search={search}
                      viewerId={viewerId}
                    />
                  </KeptScroller>
                </TabsContent>
              ))
            )}
          </div>
        </Tabs>

        <div className="flex items-center justify-end gap-2 px-1 pb-0.5">
          <Button
            className={FRAME_BUTTON_CLASS_NAME}
            nativeButton={false}
            onClick={close}
            render={<HrefLink href="/chats" />}
            size="sm"
            variant="ghost"
          >
            {t("view_all")}
            <ArrowRightIcon aria-hidden="true" className="rtl:rotate-180" />
          </Button>
        </div>
      </TooltipGroup>
    </div>
  );
};
