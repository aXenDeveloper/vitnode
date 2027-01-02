import { buildConfig } from "@vitnode/core/vitnode.config";
import { CompassIcon } from "@phosphor-icons/react/ssr";

export const vitNodeConfig = buildConfig({
  i18n: {
    defaultLocale: "en",
    locales: [{ code: "en", name: "English" }],
    timeZone: "UTC",
  },
  metadata: {
    description: "{{DESCRIPTION}}",
    homeTitle: "{{TITLE}}",
    shortTitle: "{{TITLE}}",
    title: "{{TITLE}}",
  },
  navigation: {
    header: [
      { href: "/discover", icon: CompassIcon, title: "app.menu.discover" },
    ],
  },
  plugins: [],
  theme: {
    defaultTheme: "system",
  },
  webApp: {
    favicons: [{ href: "/icon.svg", rel: "icon", sizes: "any", type: "image/svg+xml" }],
    icons: [{ sizes: "any", src: "/icon.svg", type: "image/svg+xml" }],
  },
});

export type Locale = (typeof vitNodeConfig.i18n.locales)[number]["code"];
