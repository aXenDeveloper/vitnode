import { ChatCircleSlashIcon, HouseIcon } from "@phosphor-icons/react/ssr";
import { useLocation } from "@tanstack/react-router";
import { buttonVariants } from "@vitnode/core/components/ui/button";
import { Card, CardPanel } from "@vitnode/core/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@vitnode/core/components/ui/empty";
import { HrefLink, useHrefNavigate } from "@vitnode/core/tanstack/link";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { useViewerProfile } from "@/client/queries";
import { useScrollLock, useVisualViewport } from "@/ui/dock/use-viewport";
import { useMedia } from "@/ui/global/use-media";

import { ListPane } from "./list-pane";
import { LIST_PANE, MESSENGER_CARD, MESSENGER_FRAME } from "./skeletons";
import {
  conversationOf,
  listOf,
  setMessengerView,
  useMessengerView,
} from "./state";

/** Whatever the site puts above the page, in `--chats-top`, so the messenger ends with the screen. */
const keepTop = (element: HTMLElement | null) => {
  if (!element) return;
  const measure = () => {
    const top = Math.round(
      element.getBoundingClientRect().top + window.scrollY,
    );
    element.style.setProperty("--chats-top", `${top}px`);
  };
  measure();
  window.addEventListener("resize", measure);

  return () => {
    window.removeEventListener("resize", measure);
  };
};

const NoAccess = () => {
  const t = useTranslations("@vitnode/chats.pages.no_access");

  return (
    <Empty className="min-h-80">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <ChatCircleSlashIcon aria-hidden="true" weight="duotone" />
        </EmptyMedia>
        <EmptyTitle>{t("title")}</EmptyTitle>
        <EmptyDescription>{t("desc")}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <HrefLink className={buttonVariants({ variant: "outline" })} href="/">
          <HouseIcon aria-hidden="true" weight="duotone" />
          {t("home")}
        </HrefLink>
      </EmptyContent>
    </Empty>
  );
};

/**
 * The frame of every `/chats` page: the list on one side, the page on the other.
 * Phones show one of the two. It stays mounted between the pages, so opening a
 * conversation does not reload or move the list.
 */
export const Messenger = ({
  children,
  viewerId,
}: {
  children: React.ReactNode;
  viewerId: number;
}) => {
  const pathname = useLocation({ select: location => location.pathname });
  const navigate = useHrefNavigate();
  const profile = useViewerProfile().data;
  const view = useMessengerView();
  const shownList = listOf(pathname);
  const isListOnPhones = shownList !== null;
  const list = shownList ?? view.list;
  // On phones one conversation has the whole screen, as it has from the Messages sheet.
  const isThread = conversationOf(pathname) !== null;
  const isFullScreen = useMedia("(width < 48rem)") && isThread;
  const fit = useVisualViewport();
  useScrollLock(isFullScreen);

  React.useEffect(() => {
    if (shownList) setMessengerView({ list: shownList });
  }, [shownList]);

  if (profile && !profile.limits.canUse) return <NoAccess />;

  return (
    <div className={MESSENGER_FRAME} ref={keepTop}>
      <Card className={MESSENGER_CARD} variant="secondary">
        <CardPanel className="min-h-0 flex-row max-md:rounded-none max-md:ring-0 [&>*:not(:last-child)]:border-b-0">
          <div className={cn(LIST_PANE, !isListOnPhones && "max-md:hidden")}>
            <ListPane
              activeId={conversationOf(pathname)}
              isShownOnPhones={isListOnPhones}
              key={list}
              list={list}
              onOpen={id => {
                void navigate(`/chats/${id}`);
              }}
              viewerId={viewerId}
            />
          </div>
          <div
            className={cn(
              "flex min-h-0 min-w-0 flex-1",
              isListOnPhones && "max-md:hidden",
              isThread &&
                "max-md:bg-card max-md:fixed max-md:inset-x-0 max-md:top-0 max-md:z-40 max-md:h-dvh max-md:pt-[env(safe-area-inset-top)] max-md:pb-[env(safe-area-inset-bottom)]",
            )}
            data-page-chrome={isThread ? "chats-thread" : undefined}
            ref={isFullScreen ? fit : undefined}
          >
            {children}
          </div>
        </CardPanel>
      </Card>
    </div>
  );
};
