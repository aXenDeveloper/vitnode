import { UserIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import { Avatar } from "@/components/avatar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useIdlePrepare } from "@/hooks/use-idle-prepare";

import type { HeaderNavItem } from "../header-nav";
import type { UserHeaderState } from "../user/user-header-model";

import { MobileUserMenuDrawer, prepareMenu } from "./mobile-nav-drawer";

export type MobileNavSignOut = () => Promise<void> | void;

export interface MobileUserMenuProps {
  currentLocale: string;
  hasNavigation?: boolean;
  navigation: HeaderNavItem[];
  onSelectLocale: (locale: string) => void;
  onSignOut: MobileNavSignOut;
  state: UserHeaderState;
}

export const MobileUserMenuContent = (props: MobileUserMenuProps) => {
  const t = useTranslations("core.global");
  const [open, setOpen] = React.useState<boolean | null>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const id = React.useId();
  const { state } = props;
  useIdlePrepare(prepareMenu);

  if (state.status === "loading") {
    return <Skeleton className="size-9 rounded-full" />;
  }

  return (
    <>
      <Button
        aria-controls={open ? id : undefined}
        aria-expanded={!!open}
        aria-haspopup="dialog"
        aria-label={t("mobile_nav.menu")}
        className="relative before:absolute before:-inset-1"
        onClick={() => setOpen(true)}
        onFocus={prepareMenu}
        onPointerDown={prepareMenu}
        ref={triggerRef}
        size="icon"
        variant="ghost"
      >
        {state.status === "authenticated" ? (
          <Avatar size={24} user={state.user} />
        ) : (
          <UserIcon aria-hidden weight="duotone" />
        )}
      </Button>
      {open !== null && (
        <MobileUserMenuDrawer
          {...props}
          id={id}
          onOpenChange={setOpen}
          open={open}
          triggerRef={triggerRef}
        />
      )}
    </>
  );
};
