import {
  ClipboardTextIcon,
  FlagIcon,
  MegaphoneIcon,
  WarningIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { SideNav, SideNavLink, SideNavList } from "@/components/side-nav";

import { announcementAccessQueryOptions } from "../announcements/announcements-api";
import { modcpNavCountsQueryOptions } from "./modcp-query";

export type ModcpNavKey =
  | "announcements"
  | "approvals"
  | "reports"
  | "warnings";

interface ModcpNavItem {
  href: string;
  icon: React.ComponentType<{ className?: string; weight?: "duotone" }>;
  key: ModcpNavKey;
}

export const MODCP_NAV_ITEMS: readonly ModcpNavItem[] = [
  { href: "/modcp/reports", icon: FlagIcon, key: "reports" },
  { href: "/modcp/approvals", icon: ClipboardTextIcon, key: "approvals" },
  { href: "/modcp/warnings", icon: WarningIcon, key: "warnings" },
  { href: "/modcp/announcements", icon: MegaphoneIcon, key: "announcements" },
];

/** The items this moderator may open: Announcements only with an announcement grant. */
const useModcpNavItems = (): readonly ModcpNavItem[] => {
  const access = useQuery(announcementAccessQueryOptions());

  return access.isSuccess
    ? MODCP_NAV_ITEMS
    : MODCP_NAV_ITEMS.filter(item => item.key !== "announcements");
};

export const isModcpNavItemActive = (
  item: ModcpNavItem,
  pathname: string,
): boolean => pathname === item.href || pathname.startsWith(`${item.href}/`);

const useNavCounts = (): Partial<Record<ModcpNavKey, number>> => {
  const queries = modcpNavCountsQueryOptions();
  const reports = useQuery(queries.reports);
  const approvals = useQuery(queries.approvals);

  return { approvals: approvals.data?.total, reports: reports.data?.total };
};

const ModcpNavChip = ({
  count,
  isActive,
  item,
}: {
  count?: number;
  isActive: boolean;
  item: ModcpNavItem;
}) => {
  const t = useTranslations("core.moderation.modcp");
  const Icon = item.icon;

  return (
    <Link
      aria-current={isActive ? "page" : undefined}
      className={cn(
        "focus-visible:ring-ring/50 flex h-11 items-center gap-2 rounded-full px-4 text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-3",
        isActive
          ? "bg-foreground text-background"
          : "bg-card text-muted-foreground ring-foreground/5 shadow-xs ring-1",
      )}
      data-page-transition="fade"
      to={item.href}
    >
      <Icon aria-hidden="true" className="size-4 shrink-0" weight="duotone" />
      {t(`${item.key}.title`)}
      {count ? (
        <span className="text-xs tabular-nums opacity-70">{count}</span>
      ) : null}
    </Link>
  );
};

export const ModcpNavContent = ({ pathname }: { pathname: string }) => {
  const t = useTranslations("core.moderation.modcp");
  const counts = useNavCounts();
  const items = useModcpNavItems();
  const chipsRef = React.useRef<HTMLElement>(null);

  // On a phone the open section's chip can sit past the edge of the row.
  React.useEffect(() => {
    const chips = chipsRef.current;
    const active = chips?.querySelector("[aria-current]");
    if (!chips || !active) return;
    const row = chips.getBoundingClientRect();
    const chip = active.getBoundingClientRect();
    chips.scrollLeft += chip.x + chip.width / 2 - (row.x + row.width / 2);
  }, [pathname]);

  return (
    <>
      <nav
        aria-label={t("title")}
        className="-mx-4 overflow-x-auto px-4 md:hidden"
        ref={chipsRef}
      >
        <ul className="flex w-max gap-2">
          {items.map(item => (
            <li key={item.key}>
              <ModcpNavChip
                count={counts[item.key]}
                isActive={isModcpNavItemActive(item, pathname)}
                item={item}
              />
            </li>
          ))}
        </ul>
      </nav>

      <SideNav aria-label={t("title")} className="max-md:hidden">
        <SideNavList>
          {items.map(item => (
            <SideNavLink
              count={counts[item.key]}
              icon={item.icon}
              isActive={isModcpNavItemActive(item, pathname)}
              key={item.key}
              label={t(`${item.key}.title`)}
              to={item.href}
            />
          ))}
        </SideNavList>
      </SideNav>
    </>
  );
};
