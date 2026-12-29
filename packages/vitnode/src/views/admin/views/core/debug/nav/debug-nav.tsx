import {
  ClockIcon,
  CubeIcon,
  DatabaseIcon,
  ListChecksIcon,
  ListIcon,
  MagnifyingGlassIcon,
  PlugIcon,
  PuzzlePieceIcon,
  ScrollIcon,
  SparkleIcon,
  SquaresFourIcon,
  UserMinusIcon,
  WarningIcon,
  WarningOctagonIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import type { DebugTab } from "@/tanstack/admin/debug/route-search";

import {
  SideNav,
  SideNavGroup,
  SideNavLink,
  SideNavList,
} from "@/components/side-nav";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { lineIcon } from "@/lib/line-icon";
import { debugTabPath } from "@/tanstack/admin/debug/route-search";
import {
  DEBUG_DIAGNOSTIC_TABS,
  DEBUG_SYSTEM_TABS,
} from "@/tanstack/admin/debug/tabs";

import type { DebugHealth } from "../health/health";

import { isProblem } from "../health/health";

export const DEBUG_TAB_ICONS: Record<
  DebugTab,
  React.ComponentType<{ className?: string; weight?: "duotone" }>
> = {
  ai: SparkleIcon,
  cache: DatabaseIcon,
  cron: ClockIcon,
  deletions: UserMinusIcon,
  logs: ScrollIcon,
  overview: SquaresFourIcon,
  plugins: PuzzlePieceIcon,
  queue: lineIcon(ListChecksIcon),
  search: MagnifyingGlassIcon,
  services: PlugIcon,
  vitnode: CubeIcon,
};

const IssueBadge = ({
  count,
  tone,
}: {
  count: number;
  tone: "critical" | "warn";
}) => {
  const t = useTranslations("admin.debug.nav");
  const Icon = tone === "critical" ? WarningOctagonIcon : WarningIcon;

  return (
    <Badge
      className="h-5 min-w-5 gap-1 px-1.5 font-medium"
      variant={tone === "critical" ? "destructive" : "warning"}
    >
      <Icon aria-hidden="true" weight="duotone" />
      <SlidingNumber aria-hidden value={count} />
      <span className="sr-only">{t("issues", { count })}</span>
    </Badge>
  );
};

const NavItem = ({
  active,
  count,
  countTone,
  onNavigate,
  tab,
}: {
  active: boolean;
  count: number;
  countTone: "critical" | "warn";
  onNavigate?: () => void;
  tab: DebugTab;
}) => {
  const t = useTranslations("admin.debug.nav");

  return (
    <SideNavLink
      badge={
        count > 0 ? <IssueBadge count={count} tone={countTone} /> : undefined
      }
      icon={DEBUG_TAB_ICONS[tab]}
      isActive={active}
      label={t(tab)}
      onNavigate={onNavigate}
      to={debugTabPath(tab)}
    />
  );
};

const NavGroups = ({
  active,
  health,
  onNavigate,
  tabs,
}: {
  active: DebugTab;
  health: DebugHealth;
  onNavigate?: () => void;
  tabs: DebugTab[];
}) => {
  const t = useTranslations("admin.debug.nav");
  const hasCritical = health.issues.some(issue => issue.tone === "critical");
  const groups = [
    {
      id: "systems",
      tabs: DEBUG_SYSTEM_TABS.filter(tab => tabs.includes(tab)),
    },
    {
      id: "diagnostics",
      tabs: DEBUG_DIAGNOSTIC_TABS.filter(tab => tabs.includes(tab)),
    },
  ] as const;

  return (
    <>
      <SideNavGroup>
        <SideNavList>
          <NavItem
            active={active === "overview"}
            count={health.issues.length}
            countTone={hasCritical ? "critical" : "warn"}
            onNavigate={onNavigate}
            tab="overview"
          />
        </SideNavList>
      </SideNavGroup>
      {groups
        .filter(group => group.tabs.length > 0)
        .map(group => (
          <SideNavGroup key={group.id} title={t(group.id)}>
            <SideNavList>
              {group.tabs.map(tab => {
                const area = health.areas.find(entry => entry.id === tab);
                const issues =
                  area?.checks.filter(check => isProblem(check.tone)) ?? [];

                return (
                  <NavItem
                    active={active === tab}
                    count={issues.length}
                    countTone={area?.tone === "critical" ? "critical" : "warn"}
                    key={tab}
                    onNavigate={onNavigate}
                    tab={tab}
                  />
                );
              })}
            </SideNavList>
          </SideNavGroup>
        ))}
    </>
  );
};

export const DebugNav = ({
  active,
  health,
  tabs,
}: {
  active: DebugTab;
  health: DebugHealth;
  tabs: DebugTab[];
}) => {
  const t = useTranslations("admin.debug");
  const tGlobal = useTranslations("core.global");
  const [isOpen, setIsOpen] = React.useState(false);

  return (
    <>
      <div className="@2xl/debug:hidden">
        <Drawer onOpenChange={setIsOpen} open={isOpen}>
          <DrawerTrigger asChild>
            <Button className="h-11 w-full justify-start" variant="outline">
              <ListIcon aria-hidden />
              <span className="text-muted-foreground">{t("nav.menu")}</span>
              <span className="truncate">{t(`nav.${active}`)}</span>
            </Button>
          </DrawerTrigger>
          <DrawerContent aria-describedby={undefined}>
            <div className="flex items-center justify-between gap-2 px-4 py-2">
              <DrawerTitle className="text-base font-semibold">
                {t("title")}
              </DrawerTitle>
              <DrawerClose asChild>
                <Button
                  aria-label={tGlobal("close")}
                  size="icon"
                  variant="ghost"
                >
                  <XIcon aria-hidden />
                </Button>
              </DrawerClose>
            </div>
            <nav
              aria-label={t("nav.label")}
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pt-1 pb-[max(env(safe-area-inset-bottom),1rem)]"
            >
              <NavGroups
                active={active}
                health={health}
                onNavigate={() => {
                  setIsOpen(false);
                }}
                tabs={tabs}
              />
            </nav>
          </DrawerContent>
        </Drawer>
      </div>

      <SideNav
        aria-label={t("nav.label")}
        className="bg-card text-card-foreground ring-border/60 max-h-[calc(100dvh-7rem)] self-start overflow-y-auto rounded-xl p-2 ring-1 @max-2xl/debug:hidden @2xl/debug:sticky @2xl/debug:top-4 [&>div:not(:first-of-type)]:mt-3 [&>div:not(:first-of-type)]:border-t [&>div:not(:first-of-type)]:pt-3"
        glideActive
        variant="raised"
      >
        <NavGroups active={active} health={health} tabs={tabs} />
      </SideNav>
    </>
  );
};
