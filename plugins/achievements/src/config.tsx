import { MedalIcon } from "@phosphor-icons/react/ssr";
import { buildPlugin, defineNavItem } from "@vitnode/core/lib/plugin";

import messages from "./locales";
import { manifest } from "./manifest.gen";
import { routes } from "./routes";

/** Register the member collection and AdminCP page with the web app. */
export const achievementsPlugin = () =>
  buildPlugin({
    manifest,
    messages,
    localeFiles: {
      en: "@vitnode/achievements/locales/en.json",
      pl: "@vitnode/achievements/locales/pl.json",
    },
    navigation: {
      items: [
        defineNavItem({
          id: "achievements",
          icon: MedalIcon,
          href: "/achievements",
          title: "@vitnode/achievements.title",
          description: "@vitnode/achievements.description",
        }),
      ],
    },
    routes,
  });
