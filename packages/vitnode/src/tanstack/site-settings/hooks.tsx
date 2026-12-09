import type {
  PublicSiteImage,
  PublicSiteSettings,
} from "@vitnode/api/lib/site-settings";

import { useQuery } from "@tanstack/react-query";
import { useMatches } from "@tanstack/react-router";
import React from "react";

import type { VitNodeLogo } from "@/components/logo-context";

import { getVitNodeConfig } from "@/vitnode.config";

import { useLocale } from "../i18n/locale";
import { siteSettingsQueryOptions } from "./query";
import {
  resolveSiteLogo,
  resolveSiteMetadata,
  resolveSiteThemeColors,
  siteImageSizeAttrs,
} from "./web-app";

/**
 * The public settings snapshot the root loader read, or `null` (a prerendered
 * page, an outage). Reads the query cache only - it never fetches on its own,
 * so a prerendered page keeps the values it was built with. Universal.
 */
export const useSiteSettings = (): null | PublicSiteSettings => {
  const { data } = useQuery({ ...siteSettingsQueryOptions(), enabled: false });

  return data ?? null;
};

/**
 * The site metadata after the saved overrides: name, description, X profile,
 * with translated text in the current UI language.
 */
export const useSiteMetadata = () => {
  const settings = useSiteSettings();
  const locale = useLocale();
  const { i18n, metadata } = getVitNodeConfig();

  return React.useMemo(
    () =>
      resolveSiteMetadata(metadata, settings, {
        defaultLocale: i18n.defaultLocale,
        locale,
      }),
    [i18n.defaultLocale, locale, metadata, settings],
  );
};

const SiteImageLogo = ({
  alt,
  dark,
  light,
}: {
  alt: string;
  dark: PublicSiteImage;
  light: PublicSiteImage;
}) => {
  const className = "h-8 w-auto max-w-48 object-contain";

  return light.url === dark.url ? (
    <img
      alt={alt}
      className={className}
      src={light.url}
      {...siteImageSizeAttrs(light)}
    />
  ) : (
    <>
      <img
        alt={alt}
        className={`${className} dark:hidden`}
        src={light.url}
        {...siteImageSizeAttrs(light)}
      />
      <img
        alt={alt}
        className={`${className} hidden dark:block`}
        src={dark.url}
        {...siteImageSizeAttrs(dark)}
      />
    </>
  );
};

/**
 * The header logo: the image published in AdminCP → System → General (its
 * dark variant in dark mode, falling back to the same image), or the
 * configured React logo when none is. Universal.
 */
export const useSiteLogoComponent = (
  configured: undefined | VitNodeLogo,
): undefined | VitNodeLogo => {
  const settings = useSiteSettings();
  const logo = resolveSiteLogo(settings);
  const alt = useSiteMetadata().title;
  const light = logo?.light;
  const dark = logo?.dark;

  return React.useMemo(() => {
    if (!light || !dark) return configured;

    const PublishedLogo = () => (
      <SiteImageLogo alt={alt} dark={dark} light={light} />
    );

    return PublishedLogo;
  }, [alt, configured, dark, light]);
};

const hasPageThemeColor = (
  matches: { meta?: (null | undefined | { name?: string })[] }[],
): boolean =>
  matches.some(match => match.meta?.some(tag => tag?.name === "theme-color"));

/**
 * The document's `<meta name="theme-color">` tags, in the root document's
 * `<head>`: a saved PWA theme color for both color schemes, otherwise the
 * config's light and dark document colors. A page that sets its own
 * `theme-color` in its `head` wins, and these step aside so the document has
 * one consistent set. Universal.
 */
export const SiteThemeColorMeta = () => {
  const settings = useSiteSettings();
  const pageOverrides = useMatches({ select: hasPageThemeColor });
  if (pageOverrides) return null;

  return resolveSiteThemeColors(getVitNodeConfig().webApp, settings).map(
    ({ color, media }) => (
      <meta
        content={color}
        key={media ?? "all"}
        media={media}
        name="theme-color"
      />
    ),
  );
};
