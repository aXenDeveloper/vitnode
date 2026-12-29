import type { HeaderNavItem } from "./header-nav";

import { MobileNavItemList } from "./mobile-nav/mobile-nav-parts";

const rowClassName =
  "flex min-h-9 pointer-coarse:min-h-11 w-full items-center gap-2.5 rounded-lg px-3 text-start text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none hover:bg-accent aria-[current=page]:bg-accent aria-[current=page]:text-foreground";

/**
 * The site's menus as a vertical list, for a sidebar: each item with its icon,
 * its children indented below it. The current page is marked with
 * `aria-current`.
 */
export const VerticalNav = ({
  className,
  label,
  navigation,
}: {
  className?: string;
  /** The landmark's accessible name. */
  label: string;
  navigation: HeaderNavItem[];
}) => {
  if (navigation.length === 0) return null;

  return (
    <nav aria-label={label} className={className}>
      <MobileNavItemList navigation={navigation} rowClassName={rowClassName} />
    </nav>
  );
};
