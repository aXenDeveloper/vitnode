import type { PublicSiteSettings } from "@vitnode/api/lib/site-settings";

import { describe, expect, it } from "vitest";

import type { VitNodeWebAppConfig } from "./web-app";

import {
  buildSiteWebManifest,
  resolveSiteIconLinks,
  resolveSiteLogo,
  resolveSiteMetadata,
  resolveSiteThemeColors,
} from "./web-app";

const image = (url: string, size = 512) => ({
  height: size,
  mimeType: "image/png",
  url,
  width: size,
});

const metadata = {
  description: "Config description",
  shortTitle: "Cfg",
  title: "Config title",
  twitterSite: "@cfg",
};

const webApp: VitNodeWebAppConfig = {
  backgroundColor: "#ffffff",
  display: "standalone",
  documentThemeColor: { dark: "#000000", light: "#fafafa" },
  favicons: [
    { href: "/favicon.ico", rel: "icon", sizes: "32x32" },
    {
      href: "/apple-touch-icon.png",
      rel: "apple-touch-icon",
      sizes: "180x180",
    },
  ],
  icons: [
    { sizes: "192x192", src: "/icon-192.png", type: "image/png" },
    {
      purpose: "maskable",
      sizes: "512x512",
      src: "/maskable.png",
      type: "image/png",
    },
  ],
  scope: "/app/",
  startUrl: "/app/?source=pwa",
  themeColor: "#fafafa",
};

const saved: PublicSiteSettings = {
  appIcon: {
    icon192: image("https://cdn/192.png", 192),
    icon512: image("https://cdn/512.png"),
  },
  backgroundColor: "#111111",
  description: "Saved description",
  favicon: { ...image("https://cdn/fav.svg", 32), mimeType: "image/svg+xml" },
  shortName: "Saved",
  siteName: "Saved site",
  themeColor: "#1f2937",
  version: "7",
};

describe("buildSiteWebManifest", () => {
  it("is the config manifest while nothing is saved", () => {
    expect(buildSiteWebManifest({ metadata, settings: null, webApp })).toEqual({
      background_color: "#ffffff",
      description: "Config description",
      display: "standalone",
      icons: webApp.icons,
      name: "Config title",
      scope: "/app/",
      short_name: "Cfg",
      start_url: "/app/?source=pwa",
      theme_color: "#fafafa",
    });
  });

  it("uses the saved identity, colors and icons, never the deployment identity", () => {
    const manifest = buildSiteWebManifest({
      metadata,
      settings: saved,
      webApp,
    });

    expect(manifest).toMatchObject({
      background_color: "#111111",
      description: "Saved description",
      name: "Saved site",
      scope: "/app/",
      short_name: "Saved",
      start_url: "/app/?source=pwa",
      theme_color: "#1f2937",
    });
    // The deployment's maskable icon belongs to its own icon set.
    expect(manifest.icons).toEqual([
      { sizes: "192x192", src: "https://cdn/192.png", type: "image/png" },
      { sizes: "512x512", src: "https://cdn/512.png", type: "image/png" },
    ]);
  });

  it("keeps an implied identity: no id unless the config sets one", () => {
    expect(
      buildSiteWebManifest({ metadata, settings: saved, webApp }),
    ).not.toHaveProperty("id");
    expect(
      buildSiteWebManifest({
        metadata,
        settings: saved,
        webApp: { ...webApp, id: "/" },
      }).id,
    ).toBe("/");
  });

  it("falls back to the site name for a cleared short name and drops a cleared description", () => {
    const manifest = buildSiteWebManifest({
      metadata,
      settings: { description: null, shortName: null, version: "2" },
      webApp,
    });

    expect(manifest.short_name).toBe("Config title");
    expect(manifest).not.toHaveProperty("description");
  });
});

describe("resolveSiteThemeColors", () => {
  it("uses the config's light and dark document colors by default", () => {
    expect(resolveSiteThemeColors(webApp, null)).toEqual([
      { color: "#fafafa", media: "(prefers-color-scheme: light)" },
      { color: "#000000", media: "(prefers-color-scheme: dark)" },
    ]);
  });

  it("uses one saved theme color for both schemes", () => {
    expect(resolveSiteThemeColors(webApp, saved)).toEqual([
      { color: "#1f2937" },
    ]);
  });
});

describe("resolveSiteIconLinks", () => {
  it("keeps the config links and adds the manifest", () => {
    expect(resolveSiteIconLinks(webApp, null)).toEqual([
      ...(webApp.favicons ?? []),
      { href: "/site.webmanifest", rel: "manifest" },
    ]);
  });

  it("replaces the favicon and the touch icon with saved images", () => {
    expect(resolveSiteIconLinks(webApp, saved)).toEqual([
      { href: "https://cdn/fav.svg", rel: "icon", type: "image/svg+xml" },
      {
        href: "https://cdn/192.png",
        rel: "apple-touch-icon",
        sizes: "192x192",
      },
      { href: "/site.webmanifest", rel: "manifest" },
    ]);
  });
});

describe("resolveSiteLogo and resolveSiteMetadata", () => {
  it("falls back from the dark logo to the header logo, and to the config without one", () => {
    expect(
      resolveSiteLogo({ logo: image("https://cdn/l.png"), version: "1" }),
    ).toEqual({
      dark: image("https://cdn/l.png"),
      light: image("https://cdn/l.png"),
    });
    expect(
      resolveSiteLogo({ logoDark: image("https://cdn/d.png"), version: "1" }),
    ).toBeNull();
  });

  it("keeps the config metadata while nothing is loaded", () => {
    expect(resolveSiteMetadata(metadata, null)).toBe(metadata);
  });
});
