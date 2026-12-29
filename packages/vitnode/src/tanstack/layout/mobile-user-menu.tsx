import type { HeaderNavItem } from "@/views/layouts/theme/header/header-nav";

import { MobileUserMenuContent } from "@/views/layouts/theme/header/mobile-nav/mobile-user-menu";
import { userHeaderState } from "@/views/layouts/theme/header/user/user-header-model";

import { useSessionQuery } from "../auth/session-query";
import { useLocale } from "../i18n/locale";
import { useSwitchLocale } from "../i18n/switch-locale";
import { useHeaderSignOut } from "./user-header";

export const MobileUserMenu = ({
  hasNavigation,
  navigation,
}: {
  hasNavigation: boolean;
  navigation: HeaderNavItem[];
}) => {
  const { data, isError } = useSessionQuery();
  const onSignOut = useHeaderSignOut();
  const locale = useLocale();
  const switchLocale = useSwitchLocale();

  return (
    <MobileUserMenuContent
      currentLocale={locale}
      hasNavigation={hasNavigation}
      navigation={navigation}
      onSelectLocale={switchLocale}
      onSignOut={onSignOut}
      state={userHeaderState({ isError, session: data })}
    />
  );
};
