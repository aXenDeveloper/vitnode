import type { VitNodeMetadata } from "@vitnode/api/lib/metadata";
import type {
  PublicSiteImage,
  PublicSiteSettings,
} from "@vitnode/api/lib/site-settings";

import { resolveSiteIdentity } from "@vitnode/api/lib/site-settings";

/** One icon of the web app manifest's `icons`. */
export interface VitNodeWebAppIcon {
  /** `maskable` for an icon designed with the safe zone; omit for `any`. */
  purpose?: "any" | "maskable" | "monochrome";
  /** e.g. `192x192`, or `any` for an SVG. */
  sizes: string;
  /** A path on the web app's origin or an absolute URL. */
  src: string;
  type?: string;
}

/** One `<link>` of the document head, e.g. a favicon. */
export interface VitNodeWebAppLink {
  href: string;
  rel: string;
  sizes?: string;
  type?: string;
}

/**
 * The installable web app: what the runtime `/site.webmanifest` and the
 * document `<head>` use when AdminCP → System → General sets nothing. The
 * identity fields (`id`, `startUrl`, `scope`, `display`) stay under
 * deployment control: the AdminCP never changes them, so an installed app
 * keeps its identity when the branding changes. Browser-safe.
 */
export interface VitNodeWebAppConfig {
  /**
   * The manifest's `background_color`: the splash screen behind the icon
   * while the app launches. Defaults to `themeColor`.
   */
  backgroundColor?: string;
  /** The manifest's `display`. Defaults to `standalone`. */
  display?: "browser" | "fullscreen" | "minimal-ui" | "standalone";
  /**
   * The browser chrome color per color scheme, as `<meta name="theme-color">`
   * with a `media` query. Defaults to `themeColor` for both. A theme color
   * saved in the AdminCP replaces both.
   */
  documentThemeColor?: { dark: string; light: string };
  /**
   * The favicon and touch icon `<link>`s of every page. A favicon saved in
   * the AdminCP replaces the `icon` links; an app icon saved there replaces
   * `apple-touch-icon`. Defaults to `/favicon.ico`.
   */
  favicons?: VitNodeWebAppLink[];
  /**
   * The manifest's default `icons`. An app icon saved in the AdminCP
   * replaces the whole set - a `maskable` icon here belongs to this set and
   * is dropped with it, because a custom icon has its own safe zone.
   */
  icons?: VitNodeWebAppIcon[];
  /**
   * The manifest's `id`. Leave it out to keep the identity browsers derive
   * from `startUrl`; once an app is installed, never change it.
   */
  id?: string;
  /** The manifest's `scope`. Defaults to `/`. */
  scope?: string;
  /** The manifest's `start_url`. Defaults to `/`. */
  startUrl?: string;
  /**
   * The manifest's `theme_color` and the default browser chrome color.
   * Defaults to `#ffffff`. Independent of the site theme's CSS `--primary`.
   */
  themeColor?: string;
}

export const DEFAULT_WEB_APP_THEME_COLOR = "#ffffff";

/** Which language to read the translated site name and description in. */
export interface SiteTextLanguage {
  /** The site's default language: the fallback for a missing translation. */
  defaultLocale?: string;
  /** The language being rendered. Defaults to `defaultLocale`. */
  locale?: string;
}

const DEFAULT_FAVICONS: VitNodeWebAppLink[] = [
  { href: "/favicon.ico", rel: "icon", sizes: "32x32", type: "image/x-icon" },
];

/** The path the runtime manifest is served at. */
export const SITE_WEB_MANIFEST_PATH = "/site.webmanifest";

/** The manifest's media type. */
export const WEB_MANIFEST_CONTENT_TYPE = "application/manifest+json";

/**
 * The site metadata after the saved overrides: name, short name,
 * description, X profile and default social image. A missing override keeps
 * the config value; `null` (cleared) suppresses it. Translated text is read
 * in `locale`, else `defaultLocale`. Browser-safe.
 */
export const resolveSiteMetadata = (
  metadata: VitNodeMetadata,
  settings: null | PublicSiteSettings | undefined,
  language: SiteTextLanguage = {},
): VitNodeMetadata => {
  if (!settings) return metadata;
  const identity = resolveSiteIdentity(metadata, settings, language);

  return {
    ...metadata,
    description: identity.description,
    homeTitle: identity.homeTitle,
    ogImage: identity.ogImage,
    shortTitle: identity.shortTitle,
    title: identity.title,
    twitterSite: identity.twitterSite,
  };
};

/**
 * The header logo images, when the AdminCP published one: each with its URL
 * and pixel size (`null` when the upload recorded none). `dark` falls back
 * to the light logo.
 */
export const resolveSiteLogo = (
  settings: null | PublicSiteSettings | undefined,
): null | { dark: PublicSiteImage; light: PublicSiteImage } => {
  if (!settings?.logo) return null;

  return {
    dark: settings.logoDark ?? settings.logo,
    light: settings.logo,
  };
};

/**
 * The `width` and `height` attributes of a published image, so the browser
 * reserves its aspect ratio before it loads; none when either is unknown.
 */
export const siteImageSizeAttrs = (
  image: PublicSiteImage,
): { height?: number; width?: number } =>
  typeof image.width === "number" &&
  typeof image.height === "number" &&
  image.width > 0 &&
  image.height > 0
    ? { height: image.height, width: image.width }
    : {};

/** The browser chrome color tags: one per scheme, or one for both. */
export const resolveSiteThemeColors = (
  webApp: undefined | VitNodeWebAppConfig,
  settings: null | PublicSiteSettings | undefined,
): { color: string; media?: string }[] => {
  if (settings?.themeColor) return [{ color: settings.themeColor }];
  const fallback = webApp?.themeColor ?? DEFAULT_WEB_APP_THEME_COLOR;
  const document = webApp?.documentThemeColor;
  if (!document) return [{ color: fallback }];

  return [
    { color: document.light, media: "(prefers-color-scheme: light)" },
    { color: document.dark, media: "(prefers-color-scheme: dark)" },
  ];
};

/** The favicon, touch icon and manifest `<link>`s of every page. */
export const resolveSiteIconLinks = (
  webApp: undefined | VitNodeWebAppConfig,
  settings: null | PublicSiteSettings | undefined,
): VitNodeWebAppLink[] => {
  const defaults = webApp?.favicons ?? DEFAULT_FAVICONS;
  const favicon = settings?.favicon;
  const icons: VitNodeWebAppLink[] = favicon
    ? [
        {
          href: favicon.url,
          rel: "icon",
          ...(favicon.mimeType ? { type: favicon.mimeType } : {}),
        },
      ]
    : defaults.filter(link => link.rel !== "apple-touch-icon");
  const appIcon = settings?.appIcon?.icon192;
  const touch: VitNodeWebAppLink[] = appIcon
    ? [{ href: appIcon.url, rel: "apple-touch-icon", sizes: "192x192" }]
    : defaults.filter(link => link.rel === "apple-touch-icon");

  return [
    ...icons,
    ...touch,
    { href: SITE_WEB_MANIFEST_PATH, rel: "manifest" },
  ];
};

/** A web app manifest, as `/site.webmanifest` serves it. */
export interface SiteWebManifest {
  background_color: string;
  description?: string;
  display: string;
  icons: VitNodeWebAppIcon[];
  id?: string;
  name: string;
  scope: string;
  short_name: string;
  start_url: string;
  theme_color: string;
}

/**
 * The manifest from the config's `metadata` and `webApp`, with the saved
 * overrides: the same effective name, short name and description as the
 * pages, the PWA colors and the generated icons. `id`, `start_url`, `scope`
 * and `display` always come from the config. The manifest has one name, so
 * translated text is read in `defaultLocale`. Browser-safe and pure.
 */
export const buildSiteWebManifest = ({
  defaultLocale,
  metadata,
  settings,
  webApp,
}: {
  /** The site's default language, for the translated name and description. */
  defaultLocale?: string;
  metadata: VitNodeMetadata;
  settings: null | PublicSiteSettings | undefined;
  webApp: undefined | VitNodeWebAppConfig;
}): SiteWebManifest => {
  const identity = resolveSiteIdentity(metadata, settings, { defaultLocale });
  const themeColor =
    settings?.themeColor ?? webApp?.themeColor ?? DEFAULT_WEB_APP_THEME_COLOR;
  const backgroundColor =
    settings?.backgroundColor ??
    webApp?.backgroundColor ??
    webApp?.themeColor ??
    DEFAULT_WEB_APP_THEME_COLOR;
  const appIcon = settings?.appIcon;
  const icons: VitNodeWebAppIcon[] = appIcon
    ? [
        { sizes: "192x192", src: appIcon.icon192.url, type: "image/png" },
        { sizes: "512x512", src: appIcon.icon512.url, type: "image/png" },
      ]
    : (webApp?.icons ?? []);

  return {
    ...(webApp?.id === undefined ? {} : { id: webApp.id }),
    name: identity.title,
    short_name: identity.shortTitle,
    ...(identity.description ? { description: identity.description } : {}),
    start_url: webApp?.startUrl ?? "/",
    scope: webApp?.scope ?? "/",
    display: webApp?.display ?? "standalone",
    background_color: backgroundColor,
    theme_color: themeColor,
    icons,
  };
};
