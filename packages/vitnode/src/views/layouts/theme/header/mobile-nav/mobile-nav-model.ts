import type { HeaderNavItem, MobileNavBarItem } from "../header-nav";

import { bottomBarLinks } from "../header-nav";

export const navigationOutsideBottomBar = (
  navigation: readonly HeaderNavItem[],
  bottomBar: readonly MobileNavBarItem[],
): HeaderNavItem[] => {
  const inBar = new Set(bottomBarLinks(bottomBar).map(item => item.href));

  return navigation.filter(
    item => Boolean(item.items?.length) || !inBar.has(item.href),
  );
};
