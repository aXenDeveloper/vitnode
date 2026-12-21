import type { SiteNavigationItemRef } from "@vitnode/api/lib/site-navigation";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { siteNavigationItemKey } from "@vitnode/api/lib/site-navigation";
import React from "react";
import { useTranslations } from "use-intl";

import type { NavItemDefinition } from "@/lib/nav-items";
import type { NavItemResolver } from "@/tanstack/site-navigation/resolve";

import { isNavActionItem } from "@/lib/nav-items";
import {
  headerNavTranslator,
  navigationIntlQueryOptions,
} from "@/tanstack/layout/navigation-messages";
import {
  findRegisteredNavItem,
  registeredNavItems,
} from "@/tanstack/site-navigation/items";
import { getVitNodeConfig } from "@/vitnode.config";

import { useGeneralLanguage } from "../general/preview-language";

const NO_MESSAGES = {};

/** A pickable item, translated in the screen's preview language. */
export interface NavItemOption {
  description?: string;
  /** Where a link goes; actions have none. */
  href?: string;
  icon?: NavItemDefinition["icon"];
  isAction: boolean;
  /** `pluginId:itemId`. */
  key: string;
  /** The display name of the plugin that offers it. */
  pluginTitle: string;
  ref: SiteNavigationItemRef;
  title: string;
}

/** The items of one plugin, as the picker groups them. */
export interface NavItemGroup {
  options: NavItemOption[];
  pluginId: string;
  title: string;
}

export interface NavItemCatalog {
  /** The option a row points at, or `undefined` once its plugin is gone. */
  find: (ref: SiteNavigationItemRef) => NavItemOption | undefined;
  /** Every item, grouped by plugin: core first, then plugins in config order. */
  groups: NavItemGroup[];
  /** The same lookup the public header uses, for the preview. */
  resolver: NavItemResolver;
}

/**
 * The navigation items plugins offer (see `defineNavItem`), with titles and
 * descriptions in the screen's preview language. The form's loader warms
 * their messages with the menus', so this does not wait.
 */
export const useNavItemCatalog = (): NavItemCatalog => {
  const t = useTranslations("admin.system.navigation.picker");
  const { language } = useGeneralLanguage();
  const { plugins } = getVitNodeConfig();
  const { data } = useQuery({
    ...navigationIntlQueryOptions(language),
    placeholderData: keepPreviousData,
  });
  const messages = data?.messages ?? NO_MESSAGES;
  const coreTitle = t("core");

  return React.useMemo(() => {
    const translate = headerNavTranslator(language, messages);
    const groups: NavItemGroup[] = [];
    const byKey = new Map<string, NavItemOption>();
    for (const entry of registeredNavItems(plugins)) {
      const { item } = entry;
      const description =
        item.description === undefined
          ? undefined
          : translate(item.description);
      const option: NavItemOption = {
        isAction: isNavActionItem(item),
        key: entry.key,
        pluginTitle: entry.pluginTitle ?? coreTitle,
        ref: { itemId: item.id, pluginId: entry.pluginId },
        title: translate(item.title) ?? item.title,
        ...(description ? { description } : {}),
        ...(item.icon ? { icon: item.icon } : {}),
        ...(isNavActionItem(item) ? {} : { href: item.href }),
      };
      byKey.set(entry.key, option);
      const group = groups.find(current => current.pluginId === entry.pluginId);
      if (group) group.options.push(option);
      else {
        groups.push({
          options: [option],
          pluginId: entry.pluginId,
          title: entry.pluginTitle ?? coreTitle,
        });
      }
    }

    return {
      find: ref => byKey.get(siteNavigationItemKey(ref)),
      groups,
      resolver: {
        find: ref => findRegisteredNavItem(plugins, ref)?.item,
        translate,
      },
    };
  }, [coreTitle, language, messages, plugins]);
};
