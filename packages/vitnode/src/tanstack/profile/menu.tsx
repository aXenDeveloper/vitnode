import { DotsThreeOutlineIcon } from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import React from "react";
import { useTranslations } from "use-intl";

import type { BuildPluginReturn } from "@/lib/plugin";
import type {
  ProfileMenuContext,
  ProfileMenuItemDefinition,
} from "@/lib/profile-menu";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { navigationMessageNamespace } from "@/lib/navigation";
import {
  isProfileMenuDialogItem,
  isProfileMenuLinkItem,
} from "@/lib/profile-menu";
import { fitNamespaceList } from "@/routing/namespaces";
import {
  BlockDialog,
  UserBlockMenuItems,
  useUserBlockActions,
} from "@/views/blocks/user-block-menu";
import { getVitNodeConfig } from "@/vitnode.config";

import { useLocale } from "../i18n/locale";
import { GLOBAL_NAMESPACE, intlQueryOptions } from "../i18n/query";
import { RouteMessages } from "../i18n/route-messages";
import { headerNavTranslator } from "../layout/navigation-messages";

interface RegisteredProfileMenuItem {
  item: ProfileMenuItemDefinition;
  /** `pluginId:itemId`. */
  key: string;
}

const registries = new WeakMap<
  readonly BuildPluginReturn[],
  { items: RegisteredProfileMenuItem[]; namespaces: string[] }
>();

/** Every plugin's profile menu items and the namespaces they render with. */
const profileMenuRegistry = (plugins: readonly BuildPluginReturn[]) => {
  const cached = registries.get(plugins);
  if (cached) return cached;

  const items = plugins.flatMap(plugin =>
    (plugin.profile?.menuItems ?? []).map(item => ({
      item,
      key: `${plugin.pluginId}:${item.id}`,
    })),
  );
  const registry = {
    items,
    namespaces:
      items.length === 0
        ? []
        : fitNamespaceList([
            GLOBAL_NAMESPACE,
            ...items.flatMap(({ item }) => [
              ...(item.messages ?? []),
              ...(navigationMessageNamespace(item.title) ?? []),
            ]),
          ]),
  };
  registries.set(plugins, registry);

  return registry;
};

/**
 * The "…" menu beside another member's name on their profile: the plugins'
 * items (`profile.menuItems` in `buildPlugin`), then Ignore and Block. Render
 * it only for a signed-in viewer who isn't `user`.
 */
export const ProfileMenu = ({
  className,
  user,
  viewerId,
}: ProfileMenuContext & { className?: string }) => {
  const t = useTranslations("core.profile.blocks");
  const locale = useLocale();
  const { items: registered, namespaces } = profileMenuRegistry(
    getVitNodeConfig().plugins,
  );
  // Started with the button, so the labels are there by the time it opens.
  const { data: messages } = useQuery({
    ...intlQueryOptions({ locale, namespaces }),
    enabled: namespaces.length > 0,
  });
  const translate = messages
    ? headerNavTranslator(locale, messages.messages)
    : null;
  const actions = useUserBlockActions({ user, viewerId });
  const [blockOpen, setBlockOpen] = React.useState(false);
  const [openDialog, setOpenDialog] = React.useState<null | string>(null);
  const [mountedDialogs, setMountedDialogs] = React.useState<
    ReadonlySet<string>
  >(() => new Set());

  const context: ProfileMenuContext = { user, viewerId };
  const items = registered.filter(
    ({ item }) => item.visible?.(context) ?? true,
  );
  const dialogs = registered.flatMap(({ item, key }) =>
    isProfileMenuDialogItem(item) && mountedDialogs.has(key)
      ? [{ Dialog: item.dialog, key }]
      : [],
  );

  const showDialog = (key: string) => {
    setMountedDialogs(previous => new Set(previous).add(key));
    setOpenDialog(key);
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              aria-label={t("menu", { name: user.name })}
              className={className}
              size="icon"
              variant="outline"
            />
          }
        >
          <DotsThreeOutlineIcon aria-hidden="true" weight="duotone" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {items.map(({ item, key }) => {
            const Icon = item.icon;
            const label = translate?.(item.title) ?? (
              <Skeleton className="h-4 w-24" />
            );
            const children = (
              <>
                <Icon aria-hidden="true" weight="duotone" />
                {label}
              </>
            );

            if (isProfileMenuLinkItem(item)) {
              return (
                <DropdownMenuItem
                  key={key}
                  render={<Link to={item.href(context)} />}
                  variant={item.variant}
                >
                  {children}
                </DropdownMenuItem>
              );
            }

            return (
              <DropdownMenuItem
                key={key}
                onClick={() => {
                  if (isProfileMenuDialogItem(item)) {
                    showDialog(key);

                    return;
                  }

                  void item.onSelect(context);
                }}
                variant={item.variant}
              >
                {children}
              </DropdownMenuItem>
            );
          })}
          {items.length > 0 ? <DropdownMenuSeparator /> : null}
          <UserBlockMenuItems
            actions={actions}
            onBlock={() => {
              setBlockOpen(true);
            }}
          />
        </DropdownMenuContent>
      </DropdownMenu>
      <BlockDialog
        onBlock={actions.block}
        onOpenChange={setBlockOpen}
        open={blockOpen}
        user={user}
      />
      {dialogs.length > 0 ? (
        <React.Suspense fallback={null}>
          <RouteMessages namespaces={namespaces}>
            {dialogs.map(({ Dialog, key }) => (
              <Dialog
                key={key}
                onOpenChange={open => {
                  setOpenDialog(open ? key : null);
                }}
                open={openDialog === key}
                user={user}
                viewerId={viewerId}
              />
            ))}
          </RouteMessages>
        </React.Suspense>
      ) : null}
    </>
  );
};
