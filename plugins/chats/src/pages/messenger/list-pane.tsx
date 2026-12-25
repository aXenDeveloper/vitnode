import {
  ArchiveIcon,
  ArrowLeftIcon,
  ChatSlashIcon,
  GearIcon,
  NotePencilIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@vitnode/core/components/ui/alert";
import { Button, buttonVariants } from "@vitnode/core/components/ui/button";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@vitnode/core/components/ui/toggle-group";
import { TooltipWithContent } from "@vitnode/core/components/ui/tooltip";
import { HrefLink, useHrefNavigate } from "@vitnode/core/tanstack/link";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { setCreateGroupOpen } from "@/client/compose-store";
import { badgeQueryOptions, useViewerProfile } from "@/client/queries";
import { InboxList } from "@/ui/inbox/inbox-list";
import { SearchInput } from "@/ui/inbox/search-input";
import { useDelayed } from "@/ui/use-delayed";

import type { ListKind } from "./state";

import { NewMessageDialog } from "./new-message";
import {
  LIST_HREF,
  listScrollTop,
  setInboxFilter,
  setListScrollTop,
  setListSearch,
  useMessengerView,
} from "./state";

/** The same names, in the same order, as in the Messages popover. */
const FILTERS = ["all", "unread", "groups", "requests"] as const;
type Filter = (typeof FILTERS)[number];

const isFilter = (value: string | undefined): value is Filter =>
  FILTERS.some(filter => filter === value);

const IconButton = ({
  children,
  label,
  onClick,
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
}) => (
  <TooltipWithContent text={label}>
    <Button
      aria-label={label}
      className="pointer-coarse:size-11"
      onClick={onClick}
      size="icon-sm"
      variant="ghost"
    >
      {children}
    </Button>
  </TooltipWithContent>
);

const IconLink = ({
  children,
  href,
  label,
}: {
  children: React.ReactNode;
  href: string;
  label: string;
}) => (
  <TooltipWithContent text={label}>
    <HrefLink
      aria-label={label}
      className={cn(
        buttonVariants({ size: "icon-sm", variant: "ghost" }),
        "pointer-coarse:size-11",
      )}
      href={href}
    >
      {children}
    </HrefLink>
  </TooltipWithContent>
);

const Header = ({
  onCompose,
}: {
  /** Left out when the member may not start a conversation. */
  onCompose?: () => void;
}) => {
  const t = useTranslations("@vitnode/chats.inbox");
  const tPages = useTranslations("@vitnode/chats.pages");
  const profile = useViewerProfile().data;

  return (
    <div className="flex h-14 shrink-0 items-center gap-1 border-b ps-4 pe-2">
      <h1 className="min-w-0 flex-1 truncate text-base font-semibold">
        {tPages("list")}
      </h1>
      {onCompose ? (
        <IconButton label={t("new_message")} onClick={onCompose}>
          <NotePencilIcon aria-hidden="true" weight="duotone" />
        </IconButton>
      ) : null}
      {profile?.settings.groupsEnabled && profile.limits.canCreateGroups ? (
        <IconButton
          label={t("new_group")}
          onClick={() => {
            setCreateGroupOpen(true);
          }}
        >
          <UsersThreeIcon aria-hidden="true" weight="duotone" />
        </IconButton>
      ) : null}
      <IconLink href={LIST_HREF.archived} label={tPages("archived.title")}>
        <ArchiveIcon aria-hidden="true" weight="duotone" />
      </IconLink>
      <IconLink href="/chats/settings" label={t("settings")}>
        <GearIcon aria-hidden="true" weight="duotone" />
      </IconLink>
    </div>
  );
};

/** Requests have their own address, so that filter goes there and the others come back. */
const Filters = ({ list, viewerId }: { list: ListKind; viewerId: number }) => {
  const t = useTranslations("@vitnode/chats.inbox");
  const navigate = useHrefNavigate();
  const { filter } = useMessengerView();
  const requests = useQuery(badgeQueryOptions(viewerId)).data?.requests ?? 0;

  const onValueChange = ([value]: string[]) => {
    if (!isFilter(value)) return;
    if (value === "requests") {
      void navigate(LIST_HREF.requests);

      return;
    }
    setInboxFilter(value);
    if (list !== "inbox") void navigate(LIST_HREF.inbox);
  };

  return (
    <ToggleGroup
      aria-label={t("filters_label")}
      className="w-full"
      onValueChange={onValueChange}
      value={[list === "requests" ? "requests" : filter]}
    >
      {FILTERS.map(value => (
        <ToggleGroupItem className="flex-auto px-2" key={value} value={value}>
          {t(`filter.${value}`)}
          {value === "requests" && requests > 0 ? (
            <span className="bg-foreground/10 text-foreground flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs tabular-nums">
              <span aria-hidden="true">{requests}</span>
              <span className="sr-only">
                {t("requests_count", { count: requests })}
              </span>
            </span>
          ) : null}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
};

const ArchivedTitle = () => {
  const t = useTranslations("@vitnode/chats.pages");

  return (
    <div className="flex min-h-9 items-center gap-1">
      <TooltipWithContent text={t("back")}>
        <HrefLink
          aria-label={t("back")}
          className={cn(
            buttonVariants({ size: "icon-sm", variant: "ghost" }),
            "pointer-coarse:size-11",
          )}
          data-page-transition="back"
          href={LIST_HREF.inbox}
        >
          <ArrowLeftIcon aria-hidden="true" className="rtl:-scale-x-100" />
        </HrefLink>
      </TooltipWithContent>
      <h2 className="truncate text-sm font-medium">{t("archived.title")}</h2>
    </div>
  );
};

/**
 * The conversations beside the open one. Filter, search and scroll stay while it
 * is hidden or left. Give it its `list` as `key`.
 */
export const ListPane = ({
  activeId,
  isShownOnPhones,
  list,
  onOpen,
  viewerId,
}: {
  activeId: null | number;
  isShownOnPhones: boolean;
  list: ListKind;
  onOpen: (conversationId: number) => void;
  viewerId: number;
}) => {
  const t = useTranslations("@vitnode/chats.inbox");
  const profile = useViewerProfile().data;
  const { filter: inboxFilter, search: searches } = useMessengerView();
  const applied = searches[list];
  const [text, setText] = React.useState(applied);
  const search = useDelayed(text.trim());
  const [isComposing, setIsComposing] = React.useState(false);
  const scroller = React.useRef<HTMLDivElement>(null);
  const isDirectOff = profile?.preferences.allowDirect === false;
  const canCompose = Boolean(
    profile?.settings.directEnabled && profile.limits.canStart && !isDirectOff,
  );
  const compose = () => {
    setIsComposing(true);
  };

  React.useEffect(() => {
    setListSearch(list, search);
  }, [list, search]);

  // A hidden element forgets where it was scrolled to.
  React.useLayoutEffect(() => {
    const element = scroller.current;
    if (element) element.scrollTop = listScrollTop(list);
  }, [applied, inboxFilter, isShownOnPhones, list]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Header onCompose={canCompose ? compose : undefined} />
      <div className="flex shrink-0 flex-col gap-2 border-b p-3">
        {list === "archived" ? (
          <ArchivedTitle />
        ) : (
          <Filters list={list} viewerId={viewerId} />
        )}
        <SearchInput
          label={t("search")}
          onChange={setText}
          placeholder={t("search_placeholder")}
          value={text}
        />
      </div>
      <div
        // The router marks the open conversation's link as the current page.
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
        onScroll={event => {
          const element = event.currentTarget;
          if (element.clientHeight > 0) {
            setListScrollTop(list, element.scrollTop);
          }
        }}
        ref={scroller}
      >
        {isDirectOff && list === "inbox" ? (
          <Alert className="m-1.5 w-auto" variant="info">
            <ChatSlashIcon aria-hidden="true" weight="duotone" />
            <AlertTitle>{t("direct_off.title")}</AlertTitle>
            <AlertDescription>{t("direct_off.desc")}</AlertDescription>
          </Alert>
        ) : null}
        <InboxList
          activeId={activeId}
          emptyAction={
            canCompose && list === "inbox" ? (
              <Button onClick={compose} size="sm" variant="outline">
                <NotePencilIcon aria-hidden="true" weight="duotone" />
                {t("new_message")}
              </Button>
            ) : undefined
          }
          filter={list === "inbox" ? inboxFilter : list}
          isGrouped
          onOpen={onOpen}
          search={applied}
          viewerId={viewerId}
        />
      </div>
      <NewMessageDialog
        isOpen={isComposing}
        onOpenChange={setIsComposing}
        viewerId={viewerId}
      />
    </div>
  );
};
