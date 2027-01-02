import type { FeatureView } from "@vitnode/api/features/client";
import type { SiteNavigationIconId } from "@vitnode/api/lib/site-navigation";

import { FEATURES_PLUGIN_ID } from "@vitnode/api/features/plugin-id";

import type { AppFeatureLink } from "@/lib/app-features";
import type { PluginRoutes } from "@/routing";

import { setAppFeatureLinks, setAppFeatures } from "@/lib/app-features";
import { defineNavItem } from "@/lib/nav-items";
import { navigationIconOf } from "@/lib/navigation-icons";
import { featurePageLinkId, featureRouteTree } from "@/routing/feature-routes";

/** One of a feature's other pages, as its lists need to know it. */
export interface AppFeaturePage {
  name: string;
  nav: boolean;
  table: string;
  /** What its rows have in common; the main page leaves those out. */
  where: Readonly<Record<string, unknown>>;
}

/** One folder of the app's `src/features`, as the generated registry lists it. */
export interface AppFeatureEntry {
  /** The tables the AdminCP lists, each on a page. */
  admin?: readonly string[];
  /** What its `home` puts on the home page, `null` for nothing. */
  home?: null | {
    limit: number;
    table: string;
    title?: string;
    where: Readonly<Record<string, unknown>>;
  };
  icon?: SiteNavigationIconId;
  name: string;
  nav: boolean;
  /** Its `page.tsx`, or `null` for the built-in page. */
  page: (() => Promise<{ default: React.ComponentType }>) | null;
  pages: readonly AppFeaturePage[];
  /** The tables its page lists, loaded before it renders. */
  reads: readonly string[];
  /** The tables whose rows have a page each. */
  rowPages: readonly string[];
  /** What the site's search calls the rows of each table it finds. */
  searchTitles: Readonly<Record<string, string>>;
  views: () => Promise<{ featureViews: Record<string, FeatureView> }>;
}

const linksOf = ({
  icon,
  name,
  nav,
  pages,
}: AppFeatureEntry): AppFeatureLink[] => {
  const link = (id: string, href: string) =>
    defineNavItem({
      href,
      icon: navigationIconOf(icon),
      id,
      title: `${FEATURES_PLUGIN_ID}.nav.${id}`,
    });

  return [
    { inHeader: nav, item: link(name, `/${name}`) },
    ...pages.map(page => ({
      inHeader: page.nav,
      isSubPage: true,
      item: link(featurePageLinkId(name, page.name), `/${name}/${page.name}`),
    })),
  ];
};

/**
 * The pages and header links of an app's own features. Called by the generated
 * `src/generated/features.gen.ts`; a feature never calls it.
 */
export const appFeatureRoutes = (
  features: readonly AppFeatureEntry[],
): PluginRoutes => {
  setAppFeatures(features);
  setAppFeatureLinks(features.flatMap(linksOf));

  return featureRouteTree(
    features.map(
      ({ admin, icon, name, page, pages, reads, rowPages, views }) => ({
        admin,
        load: async place => {
          if (place.admin !== undefined) {
            const [{ featureAdminModule }, { featureViews }] =
              await Promise.all([import("@/features/admin-page"), views()]);

            return featureAdminModule({
              icon: navigationIconOf(icon),
              pages,
              table: place.admin,
              view: featureViews[name],
            });
          }
          const isMain = place.page === undefined && place.rowsOf === undefined;
          const [
            { featurePageModule, featureRowModule },
            { featureViews },
            own,
          ] = await Promise.all([
            import("@/features/page-module"),
            views(),
            isMain ? page?.() : undefined,
          ]);
          const site = {
            icon: navigationIconOf(icon),
            page: place.page,
            pages,
            view: featureViews[name],
          };

          return place.rowsOf === undefined
            ? featurePageModule({ ...site, Page: own?.default, reads })
            : featureRowModule({ ...site, table: place.rowsOf });
        },
        name,
        pages: pages.map(({ name: key }) => key),
        rowPages,
      }),
    ),
  );
};
