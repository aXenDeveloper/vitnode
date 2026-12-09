import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { SearchIcon } from "lucide-react";
import React from "react";
import { useTranslations } from "use-intl";

import type { NavItemActionStatus, NavItemPanelProps } from "@/lib/nav-items";

import { defineNavItem } from "@/lib/nav-items";

import { useLocale } from "../i18n/locale";

const importContent = async () => await import("./header-search-content");

// One preparation per language: the search messages and popular searches.
const prepared = new Map<string, ReturnType<typeof importContent>>();

/**
 * The search panel: the header's search (field, suggestions, recent and
 * popular searches), in the drawer the bottom bar opens. Loads with the
 * panel, then follows a picked result once the drawer has closed.
 */
const SearchNavPanel = ({ close, Title }: NavItemPanelProps) => {
  const t = useTranslations("core.global.nav_items");
  const queryClient = useQueryClient();
  const router = useRouter();
  const locale = useLocale();
  let preparing = prepared.get(locale);
  if (!preparing) {
    preparing = importContent().then(async module => {
      await module.prepareHeaderSearch({ locale, queryClient });

      return module;
    });
    prepared.set(locale, preparing);
  }
  const { HeaderSearchContent } = React.use(preparing);

  return (
    <div className="flex flex-col gap-1 p-2 pb-[max(env(safe-area-inset-bottom),0.5rem)]">
      <Title className="sr-only">{t("search")}</Title>
      <HeaderSearchContent
        onNavigate={href => {
          close();
          void router.navigate({ href });
        }}
        open
      />
    </div>
  );
};

const SHOWN: NavItemActionStatus = {};

/**
 * Core's search action: opens the site search in a drawer from the mobile
 * bottom bar, the same search the header opens with ⌘K. Shown to everyone.
 * Where actions cannot go (the header menu), add the `/search` page as a
 * custom link instead.
 */
export const searchNavItem = defineNavItem({
  action: {
    panel: SearchNavPanel,
    useStatus: () => SHOWN,
  },
  description: "core.global.nav_items.search_desc",
  icon: SearchIcon,
  id: "search",
  title: "core.global.nav_items.search",
});
