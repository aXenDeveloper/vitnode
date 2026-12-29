import { CalendarIcon } from "@phosphor-icons/react/ssr";
import { buildPlugin, defineNavItem } from "@vitnode/core/lib/plugin";

import messages from "./locales";
import { manifest } from "./manifest.gen";
import { routes } from "./routes";

/** Register the public calendar and the optional calendar navigation item. */
export const calendarPlugin = () =>
  buildPlugin({
    manifest,
    localeFiles: { en: "@vitnode/calendar/locales/en.json" },
    messages,
    navigation: {
      items: [
        defineNavItem({
          description: "@vitnode/calendar.desc",
          href: "/calendar",
          icon: CalendarIcon,
          id: "calendar",
          title: "@vitnode/calendar.title",
        }),
      ],
    },
    routes,
  });
