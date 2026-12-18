import { buildConfig } from "@vitnode/core/vitnode.config";
import { CompassIcon, MagnifyingGlassIcon } from "@phosphor-icons/react/ssr";


export const vitNodeConfig = buildConfig({
  i18n: {
    defaultLocale: "en",
    locales: [{ code: "en", name: "English" }],
    timeZone: "UTC",
  },
  metadata: {
    shortTitle: "VitNode",
    title: "VitNode",
  },
  navigation: {
    header: [
      { href: "/discover", icon: CompassIcon, title: "app.menu.discover" },
      { href: "/search", icon: MagnifyingGlassIcon, title: "app.menu.search" },
    ],
  },
  plugins: [],
  theme: {
    defaultTheme: "system",
  },
});

export type Locale = (typeof vitNodeConfig.i18n.locales)[number]["code"];
