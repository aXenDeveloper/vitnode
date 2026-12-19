import {
  CaretDownIcon,
  SlidersHorizontalIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";

import type { SettingsNavItem } from "./settings-nav";

import { SettingsNavContent } from "./nav-content";

export const SettingsMobileNav = ({
  onNavigate,
  ...props
}: React.ComponentProps<typeof SettingsNavContent>) => {
  const t = useTranslations("core.auth.settings");
  const global = useTranslations("core.global");
  const [open, setOpen] = React.useState(false);
  const pending = React.useRef<null | SettingsNavItem>(null);

  // The drawer is portalled, so hiding its trigger alone leaves the page inert.
  React.useEffect(() => {
    if (!open) return;
    const desktop = window.matchMedia("(width >= 48rem)");
    const close = () => {
      setOpen(false);
    };
    desktop.addEventListener("change", close);
    return () => desktop.removeEventListener("change", close);
  }, [open]);

  return (
    <Drawer
      onOpenChange={setOpen}
      onOpenChangeComplete={opened => {
        // Wait for the drawer to release scroll lock and restore the page scale.
        if (opened || !pending.current) return;
        onNavigate?.(pending.current);
        pending.current = null;
      }}
      open={open}
    >
      <DrawerTrigger asChild>
        <Button
          className="h-11 max-w-1/2 shrink-0 gap-2 md:hidden"
          variant="outline"
        >
          <SlidersHorizontalIcon aria-hidden weight="duotone" />
          <span className="truncate">{t("title")}</span>
          <CaretDownIcon
            aria-hidden
            className="text-muted-foreground @max-xs:hidden"
            weight="duotone"
          />
        </Button>
      </DrawerTrigger>
      <DrawerContent aria-describedby={undefined}>
        <div className="flex shrink-0 items-center justify-between py-2 ps-5 pe-2">
          <DrawerTitle className="text-base font-semibold">
            {t("title")}
          </DrawerTitle>
          <DrawerClose asChild>
            <Button
              aria-label={global("close")}
              className="size-11"
              size="icon"
              variant="ghost"
            >
              <XIcon aria-hidden weight="duotone" />
            </Button>
          </DrawerClose>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-3 pb-[max(env(safe-area-inset-bottom),1rem)]">
          <SettingsNavContent
            {...props}
            onNavigate={item => {
              pending.current = item;
              setOpen(false);
            }}
          />
        </div>
      </DrawerContent>
    </Drawer>
  );
};
