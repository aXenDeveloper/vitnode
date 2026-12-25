import { CaretDownIcon, TreeStructureIcon } from "@phosphor-icons/react/ssr";
import {
  PageWidgetsZone,
  usePageWidgetsZoneActive,
} from "@vitnode/core/tanstack/widgets";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { FORUM_PAGE_ZONE_IDS } from "@/editable-pages/forum-page";

import type { Forum, ForumTreeStats } from "./forum-data";

import { ForumDirectory, ForumTree } from "./forum-tree";

interface SidebarProps {
  stats: ReadonlyMap<number, ForumTreeStats>;
  subforums: Forum[];
}

/** The subforum directory, beside the feed or folded above it. */
export const ForumSidebar = ({ stats, subforums }: SidebarProps) => {
  const t = useTranslations("@vitnode/forum.forums");
  const hasWidgets = usePageWidgetsZoneActive(FORUM_PAGE_ZONE_IDS.sidebar);
  const widgets = (
    <PageWidgetsZone
      className="flex flex-col gap-4"
      id={FORUM_PAGE_ZONE_IDS.sidebar}
    />
  );
  if (!subforums.length) return widgets;
  const nodes = subforums.map(child => ({ ...child, children: [] }));

  return (
    <aside
      className={cn(
        "flex min-w-0 flex-col gap-4 lg:relative lg:z-20 lg:col-start-2 lg:row-start-1 lg:pt-2",
        !hasWidgets && "lg:sticky lg:top-20",
      )}
    >
      <details className="group bg-card text-card-foreground ring-border/50 min-w-0 rounded-xl p-1 ring-1 lg:hidden">
        <summary
          className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 text-sm font-medium"
          id="mobile-tree"
        >
          <TreeStructureIcon aria-hidden className="size-4" weight="duotone" />
          {t("subforums")}
          <span className="text-muted-foreground min-w-0 flex-1 truncate font-normal">
            {subforums.map(child => child.name).join(" · ")}
          </span>
          <CaretDownIcon
            aria-hidden
            className="size-4 shrink-0 group-open:rotate-180 motion-safe:transition-transform"
          />
        </summary>
        <div className="bg-popover text-popover-foreground ring-border rounded-lg p-1 ring-1">
          <ForumTree labelledBy="mobile-tree" nodes={nodes} stats={stats} />
        </div>
      </details>
      <ForumDirectory
        className="hidden lg:flex"
        nodes={nodes}
        stats={stats}
        title={t("subforums")}
      />
      {widgets}
    </aside>
  );
};
