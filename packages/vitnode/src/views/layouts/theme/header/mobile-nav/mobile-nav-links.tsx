import React from "react";
import { useTranslations } from "use-intl";

import type { HeaderNavItem } from "../header-nav";

import { MobileNavItemList } from "./mobile-nav-parts";

export const mobileNavRowClassName =
  "flex min-h-11 w-full touch-manipulation items-center gap-3 rounded-lg px-3 text-start text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none active:bg-accent aria-[current=page]:bg-accent aria-[current=page]:text-foreground";

export const MobileNavSectionHeading = ({
  children,
  id,
}: {
  children: React.ReactNode;
  id?: string;
}) => (
  <h2 className="text-muted-foreground px-3 text-xs font-medium" id={id}>
    {children}
  </h2>
);

export const MobileNavLinks = ({
  navigation,
  onNavigate,
}: {
  navigation: HeaderNavItem[];
  onNavigate: () => void;
}) => {
  const t = useTranslations("core.global.mobile_nav");
  const headingId = React.useId();

  if (navigation.length === 0) return null;

  return (
    <nav aria-labelledby={headingId} className="flex flex-col gap-2">
      <MobileNavSectionHeading id={headingId}>
        {t("navigation")}
      </MobileNavSectionHeading>
      <MobileNavItemList
        navigation={navigation}
        onNavigate={onNavigate}
        rowClassName={mobileNavRowClassName}
      />
    </nav>
  );
};
