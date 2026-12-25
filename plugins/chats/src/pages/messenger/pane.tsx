import { ArrowLeftIcon } from "@phosphor-icons/react/ssr";
import { buttonVariants } from "@vitnode/core/components/ui/button";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import type { ListKind } from "./state";

import { LIST_HREF, useMessengerView } from "./state";

const BACK_LABEL = {
  archived: "back_to_archived",
  inbox: "back",
  requests: "back_to_requests",
} as const satisfies Record<ListKind, string>;

/** Back to the list on phones, where one pane is on screen at a time. */
export const BackToList = () => {
  const t = useTranslations("@vitnode/chats.pages");
  const { list } = useMessengerView();

  return (
    <HrefLink
      aria-label={t(BACK_LABEL[list])}
      className={cn(
        buttonVariants({ size: "icon-sm", variant: "ghost" }),
        "md:hidden pointer-coarse:size-11",
      )}
      data-page-transition="back"
      href={LIST_HREF[list]}
    >
      <ArrowLeftIcon aria-hidden="true" className="rtl:-scale-x-100" />
    </HrefLink>
  );
};

/** The bar over a pane: a way back on phones, who it is with, and its actions. */
export const PaneHeader = ({
  actions,
  children,
}: {
  actions?: React.ReactNode;
  children?: React.ReactNode;
}) => (
  <header className="flex h-14 shrink-0 items-center gap-1 border-b ps-2 pe-2 md:ps-4">
    <BackToList />
    <div className="flex min-w-0 flex-1 items-center gap-3">{children}</div>
    {actions}
  </header>
);
