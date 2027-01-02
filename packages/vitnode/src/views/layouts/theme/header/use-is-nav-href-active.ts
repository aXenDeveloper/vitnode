import { useMatchRoute } from "@tanstack/react-router";
import React from "react";

import { isExternalNavigationHref } from "@/lib/navigation";

/** The links side by side in one menu, of which only one is the current page. */
export const NavSiblingsContext = React.createContext<
  readonly { href: string }[]
>([]);

/**
 * Whether a menu link leads to the page that is open, or to one above it. Next
 * to a link further down, like `/recipes/contests` beside `/recipes`, only the
 * closest one is.
 */
export const useIsNavHrefActive = (
  given?: readonly { href: string }[],
): ((href: string) => boolean) => {
  const matchRoute = useMatchRoute();
  const inMenu = React.useContext(NavSiblingsContext);
  const siblings = given ?? inMenu;

  const leadsHere = (href: string): boolean =>
    !isExternalNavigationHref(href) &&
    Boolean(matchRoute({ fuzzy: href !== "/", to: href }));

  return href =>
    leadsHere(href) &&
    !siblings.some(
      other =>
        href !== "/" &&
        other.href.startsWith(`${href}/`) &&
        leadsHere(other.href),
    );
};
