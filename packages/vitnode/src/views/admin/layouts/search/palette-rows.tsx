import { ArrowUpRightIcon, ListIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";

import { Avatar } from "@/components/avatar";
import { SearchHighlightText } from "@/views/search/search-highlight-text";

import type { AdminSearchNavItem } from "./flatten-nav";
import type { AdminSearchUser } from "./search-users";

import { isExternalHref } from "../normalize-url";
import { adminSearchMatchedAltTitle } from "./rank";

const IconTile = ({
  active,
  children,
}: {
  active: boolean;
  children: React.ReactNode;
}) => (
  <span
    aria-hidden
    className={cn(
      "flex size-9 shrink-0 items-center justify-center rounded-md transition-colors duration-150 motion-reduce:transition-none [&_svg]:size-4",
      active
        ? "bg-popover text-foreground ring-border ring-1"
        : "bg-muted text-muted-foreground",
    )}
  >
    {children}
  </span>
);

export const PageRow = ({
  active,
  item,
  optionProps,
  pattern,
  query,
}: {
  active: boolean;
  item: AdminSearchNavItem;
  optionProps: React.HTMLAttributes<HTMLDivElement>;
  pattern: null | RegExp;
  query: string;
}) => {
  const altTitle = adminSearchMatchedAltTitle(item, query);
  const context = [item.groupTitle, item.parentTitle]
    .filter(Boolean)
    .join(" › ");
  const external = item.isOpenInNewTab === true || isExternalHref(item.href);

  return (
    <div
      className={cn(
        "flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2",
        active && "bg-accent text-accent-foreground",
      )}
      {...optionProps}
    >
      <IconTile active={active}>
        {item.icon ?? <ListIcon aria-hidden />}
      </IconTile>
      <span className="flex min-h-9 min-w-0 flex-1 flex-col justify-center">
        <span className="flex min-w-0 items-baseline gap-2 text-sm">
          <span className="text-foreground min-w-0 truncate font-medium">
            <SearchHighlightText pattern={pattern} text={item.title} />
          </span>
          {altTitle && (
            <span
              className="text-muted-foreground flex min-w-0 shrink items-baseline gap-1 text-xs"
              lang={altTitle.locale}
            >
              <span className="bg-muted rounded-sm px-1 font-medium uppercase">
                {altTitle.locale}
              </span>
              <span className="truncate">
                <SearchHighlightText pattern={pattern} text={altTitle.title} />
              </span>
            </span>
          )}
          <span className="text-muted-foreground ms-auto flex max-w-2/5 shrink-0 items-center gap-1 text-xs">
            <span className="truncate">{context}</span>
            {external && (
              <ArrowUpRightIcon aria-hidden className="size-3.5 shrink-0" />
            )}
          </span>
        </span>
        {item.description && (
          <span
            aria-hidden={!active}
            className={cn(
              "grid transition-[grid-template-rows,opacity] duration-150 ease-out motion-reduce:transition-none",
              active
                ? "grid-rows-[1fr] opacity-100"
                : "grid-rows-[0fr] opacity-0",
            )}
          >
            <span className="min-h-0 overflow-hidden">
              <span className="text-muted-foreground line-clamp-2 pt-0.5 text-sm leading-relaxed">
                {item.description}
              </span>
            </span>
          </span>
        )}
      </span>
    </div>
  );
};

export const UserRow = ({
  active,
  optionProps,
  pattern,
  user,
}: {
  active: boolean;
  optionProps: React.HTMLAttributes<HTMLDivElement>;
  pattern: null | RegExp;
  user: AdminSearchUser;
}) => (
  <div
    className={cn(
      "flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2",
      active && "bg-accent text-accent-foreground",
    )}
    {...optionProps}
  >
    <Avatar size={36} user={user} />
    <span className="flex min-w-0 flex-1 items-baseline gap-2 text-sm">
      <span className="text-foreground min-w-0 truncate font-medium">
        <SearchHighlightText pattern={pattern} text={user.name} />
      </span>
      <span className="text-muted-foreground ms-auto shrink-0 truncate text-xs">
        @{user.nameCode}
      </span>
    </span>
  </div>
);
