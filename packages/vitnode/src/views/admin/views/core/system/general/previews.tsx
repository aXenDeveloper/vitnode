import type { PublicSiteSettings } from "@vitnode/api/lib/site-settings";

import { GlobeIcon, ImageBrokenIcon, XIcon } from "@phosphor-icons/react/ssr";
import { formatPageTitle } from "@vitnode/api/lib/metadata";
import { normalizeXHandle } from "@vitnode/api/lib/site-settings";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import type { SiteTextLanguage } from "@/tanstack/site-settings/web-app";
import type { VitNodeConfig } from "@/vitnode.config";

import {
  buildSiteWebManifest,
  resolveSiteIconLinks,
  resolveSiteLogo,
  resolveSiteMetadata,
  siteImageSizeAttrs,
} from "@/tanstack/site-settings/web-app";

import type { PreviewPart } from "./spotlight";

import { Spot } from "./spotlight";

/**
 * Everything the previews draw, resolved from the draft exactly as the live
 * site resolves the published settings - so what is previewed is what a save
 * publishes. Translated text is read in `language.locale`; the installed
 * app, like the real manifest, uses the default language. Pure; no request,
 * no image generation.
 */
export const previewModelOf = (
  config: Pick<VitNodeConfig, "logo" | "metadata" | "webApp">,
  draft: PublicSiteSettings,
  language: SiteTextLanguage = {},
) => {
  const metadata = resolveSiteMetadata(config.metadata, draft, language);
  const manifest = buildSiteWebManifest({
    defaultLocale: language.defaultLocale,
    metadata: config.metadata,
    settings: draft,
    webApp: config.webApp,
  });
  const favicon = resolveSiteIconLinks(config.webApp, draft).find(
    link => link.rel === "icon",
  );
  const icon =
    manifest.icons.find(item => item.sizes === "192x192" && !item.purpose) ??
    manifest.icons.find(item => !item.purpose) ??
    manifest.icons[0];

  return {
    favicon: favicon?.href ?? null,
    icon: icon?.src ?? null,
    logo: resolveSiteLogo(draft),
    manifest,
    metadata,
  };
};

type PreviewModel = ReturnType<typeof previewModelOf>;

type SocialCardImage =
  | { kind: "generated" }
  | { kind: "image"; url: string }
  | { kind: "none" };

/**
 * What fills a shared link's image slot: the draft's own choice, else the
 * config's `ogImage` - a URL there is an image, `false` none, otherwise the
 * generated card. Pure.
 */
export const socialCardImageOf = (
  social: PublicSiteSettings["socialImage"],
  ogImage: PreviewModel["metadata"]["ogImage"],
): SocialCardImage => {
  if (social?.mode === "image") return { kind: "image", url: social.image.url };
  if (social?.mode === "none" || ogImage === false) return { kind: "none" };
  if (!social && typeof ogImage === "string" && ogImage !== "generated") {
    return { kind: "image", url: ogImage };
  }

  return { kind: "generated" };
};

const NavPlaceholders = () => (
  <span aria-hidden="true" className="ms-4 hidden items-center gap-3 sm:flex">
    <span className="h-2 w-10 rounded-full bg-current/15" />
    <span className="h-2 w-8 rounded-full bg-current/15" />
    <span className="h-2 w-12 rounded-full bg-current/15" />
  </span>
);

const HeaderLogo = ({
  configuredLogo,
  scheme,
  model,
}: {
  configuredLogo: React.ReactNode;
  model: PreviewModel;
  scheme: "dark" | "light";
}) => {
  if (model.logo) {
    const logo = scheme === "dark" ? model.logo.dark : model.logo.light;

    return (
      <img
        alt={model.metadata.title}
        className="h-8 w-auto max-w-40 object-contain"
        src={logo.url}
        {...siteImageSizeAttrs(logo)}
      />
    );
  }

  return configuredLogo ? (
    <span className="flex h-8 items-center">{configuredLogo}</span>
  ) : (
    <span className="font-semibold">{model.metadata.title}</span>
  );
};

/** The site header bar in one color scheme. */
const HeaderPreview = ({
  configuredLogo,
  model,
  scheme,
}: {
  configuredLogo: React.ReactNode;
  model: PreviewModel;
  scheme: "dark" | "light";
}) => {
  const t = useTranslations("admin.system.general.preview");

  return (
    <figure className="flex flex-col gap-1.5">
      <figcaption className="text-muted-foreground text-xs">
        {t(`header.${scheme}`)}
      </figcaption>
      <div className={scheme === "dark" ? "dark" : undefined}>
        <div
          className={cn(
            "flex h-14 items-center overflow-hidden rounded-lg border px-4",
            // A fixed light palette: the light header must read as light
            // even while the AdminCP itself is in dark mode.
            scheme === "dark"
              ? "bg-card text-card-foreground"
              : "border-neutral-200 bg-white text-neutral-950 [--foreground:var(--color-neutral-950)]",
          )}
        >
          <HeaderLogo
            configuredLogo={configuredLogo}
            model={model}
            scheme={scheme}
          />
          <NavPlaceholders />
        </div>
      </div>
    </figure>
  );
};

const BrowserTab = ({
  active,
  favicon,
  title,
}: {
  active: boolean;
  favicon: null | string;
  title: string;
}) => (
  <div
    className={cn(
      "flex h-9 max-w-full min-w-0 items-center gap-2 rounded-t-md px-3 text-sm",
      active ? "bg-background" : "text-muted-foreground",
    )}
  >
    {favicon ? (
      <img alt="" className="size-4 shrink-0 object-contain" src={favicon} />
    ) : (
      <GlobeIcon
        aria-hidden="true"
        className="size-4 shrink-0"
        weight="duotone"
      />
    )}
    <span className="truncate" title={title}>
      {title}
    </span>
    {active ? (
      <XIcon
        aria-hidden="true"
        className="text-muted-foreground size-3.5 shrink-0"
      />
    ) : null}
  </div>
);

/**
 * Browser tabs with the favicon and a sample page title, plus the home
 * page's tab first when a home title is set.
 */
const BrowserTabPreview = ({ model }: { model: PreviewModel }) => {
  const t = useTranslations("admin.system.general.preview");
  const title = formatPageTitle(model.metadata, t("tab.sample_page"));
  const { homeTitle } = model.metadata;

  return (
    <figure className="flex flex-col gap-1.5">
      <figcaption className="text-muted-foreground text-xs">
        {t("tab.label")}
      </figcaption>
      <div className="bg-muted flex items-end gap-1 overflow-hidden rounded-lg border px-2 pt-2">
        {homeTitle ? (
          <BrowserTab active favicon={model.favicon} title={homeTitle} />
        ) : null}
        <BrowserTab active={!homeTitle} favicon={model.favicon} title={title} />
      </div>
    </figure>
  );
};

/** The image slot of a shared link card. */
const SocialCardMedia = ({
  description,
  image,
  shortTitle,
  title,
}: {
  description?: null | string;
  image: SocialCardImage;
  shortTitle?: string;
  title: string;
}) => {
  const t = useTranslations("admin.system.general.preview.social");

  if (image.kind === "image") {
    return (
      <img
        alt=""
        className="aspect-[1.91/1] w-full object-cover"
        src={image.url}
      />
    );
  }

  if (image.kind === "none") {
    return (
      <div className="text-muted-foreground bg-muted flex items-center gap-2 px-4 py-3 text-xs">
        <ImageBrokenIcon
          aria-hidden="true"
          className="size-4"
          weight="duotone"
        />
        {t("no_image")}
      </div>
    );
  }

  return (
    <div className="bg-muted flex aspect-[1.91/1] flex-col justify-end gap-1 p-4">
      <span className="text-muted-foreground text-xs">{shortTitle}</span>
      <span className="line-clamp-2 text-lg font-semibold text-balance">
        {title}
      </span>
      {description ? (
        <span className="text-muted-foreground line-clamp-2 text-xs leading-relaxed">
          {description}
        </span>
      ) : null}
    </div>
  );
};

const subscribeNever = () => () => {};

/** How a link to the home page unfurls in a chat app or feed. */
const SocialCardPreview = ({
  draft,
  model,
}: {
  draft: PublicSiteSettings;
  model: PreviewModel;
}) => {
  const t = useTranslations("admin.system.general.preview.social");
  const { metadata } = model;
  // The home page shares its home title when the site has one.
  const title = metadata.homeTitle ?? metadata.title;
  const image = socialCardImageOf(draft.socialImage, metadata.ogImage);
  const host = React.useSyncExternalStore(
    subscribeNever,
    () => window.location.host,
    () => "",
  );

  return (
    <figure className="flex flex-col gap-1.5">
      <figcaption className="text-muted-foreground text-xs">
        {t("label")}
      </figcaption>
      <div className="bg-card overflow-hidden rounded-lg border">
        <SocialCardMedia
          description={metadata.description}
          image={image}
          shortTitle={metadata.shortTitle}
          title={title}
        />
        <div className="flex flex-col gap-0.5 border-t p-3">
          {/* The host is only known in the browser: keep its line reserved. */}
          <span className="text-muted-foreground min-h-4 text-xs">{host}</span>
          <span className="line-clamp-1 text-sm font-medium">{title}</span>
          {metadata.description ? (
            <span className="text-muted-foreground line-clamp-2 text-xs leading-relaxed">
              {metadata.description}
            </span>
          ) : null}
          {metadata.twitterSite ? (
            <span className="text-muted-foreground text-xs">
              {t("x_profile", {
                handle: normalizeXHandle(metadata.twitterSite),
              })}
            </span>
          ) : null}
        </div>
      </div>
    </figure>
  );
};

/** The installed app: home-screen icon and label, and the launch screen. */
const AppPreview = ({ model }: { model: PreviewModel }) => {
  const t = useTranslations("admin.system.general.preview.app");
  const { manifest } = model;

  return (
    <figure className="flex flex-col gap-1.5">
      <figcaption className="text-muted-foreground text-xs">
        {t("label")}
      </figcaption>
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-muted flex flex-col items-center justify-center gap-1.5 rounded-lg border p-4">
          <span className="bg-card flex size-14 items-center justify-center overflow-hidden rounded-2xl border shadow-xs">
            {model.icon ? (
              <img alt="" className="size-full object-cover" src={model.icon} />
            ) : (
              <span aria-hidden="true" className="text-lg font-semibold">
                {manifest.short_name.slice(0, 1)}
              </span>
            )}
          </span>
          <span
            className="max-w-full truncate text-xs"
            title={manifest.short_name}
          >
            {manifest.short_name}
          </span>
          <span className="sr-only">{t("home_screen")}</span>
        </div>
        <div
          aria-label={t("launch")}
          className="flex flex-col overflow-hidden rounded-lg border"
          role="img"
          style={{ backgroundColor: manifest.background_color }}
        >
          <span
            className="h-3 shrink-0"
            style={{ backgroundColor: manifest.theme_color }}
          />
          <span className="flex flex-1 items-center justify-center p-3">
            {model.icon ? (
              <img alt="" className="size-10 object-contain" src={model.icon} />
            ) : null}
          </span>
        </div>
      </div>
      <dl className="text-muted-foreground grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        <dt>{t("theme_color")}</dt>
        <dd className="flex items-center gap-1.5 font-mono uppercase">
          <span
            aria-hidden="true"
            className="size-3 rounded-sm border"
            style={{ backgroundColor: manifest.theme_color }}
          />
          {manifest.theme_color}
        </dd>
        <dt>{t("background_color")}</dt>
        <dd className="flex items-center gap-1.5 font-mono uppercase">
          <span
            aria-hidden="true"
            className="size-3 rounded-sm border"
            style={{ backgroundColor: manifest.background_color }}
          />
          {manifest.background_color}
        </dd>
      </dl>
    </figure>
  );
};

/** A section of the General screen, by the previews its settings change. */
export type GeneralPreviewSection = "app" | "branding" | "identity" | "social";

/**
 * What one section's settings change for visitors, drawn from the draft:
 * identity the browser tab and shared link, branding the header in both
 * color schemes and the tab, social the shared link, app the installed app.
 * Updates as the form changes, without saving or generating images.
 */
export const GeneralSectionPreview = ({
  config,
  configuredLogo,
  draft,
  language,
  section,
  spotlight,
}: {
  config: Pick<VitNodeConfig, "logo" | "metadata" | "webApp">;
  configuredLogo: React.ReactNode;
  draft: PublicSiteSettings;
  /** The language to show translated text in. */
  language?: SiteTextLanguage;
  section: GeneralPreviewSection;
  /**
   * The setting of this section being hovered or edited: its parts are lit
   * and tagged with `label`, the others dimmed. `null` shows every part plain.
   */
  spotlight?: null | { label: string; parts: readonly PreviewPart[] };
}) => {
  const t = useTranslations("admin.system.general.preview");
  const model = previewModelOf(config, draft, language);
  const spot = (part: PreviewPart, node: React.ReactNode) => {
    let state: "idle" | "off" | "on" = "idle";
    if (spotlight) state = spotlight.parts.includes(part) ? "on" : "off";

    return (
      <Spot key={part} label={spotlight?.label ?? null} state={state}>
        {node}
      </Spot>
    );
  };

  return (
    <div
      aria-label={t("title")}
      className="flex max-w-md flex-col gap-9 pt-3"
      role="group"
    >
      {section === "identity" ? (
        <>
          {spot("tab", <BrowserTabPreview model={model} />)}
          {spot("social", <SocialCardPreview draft={draft} model={model} />)}
        </>
      ) : null}
      {section === "branding" ? (
        <>
          {spot(
            "headerLight",
            <HeaderPreview
              configuredLogo={configuredLogo}
              model={model}
              scheme="light"
            />,
          )}
          {spot(
            "headerDark",
            <HeaderPreview
              configuredLogo={configuredLogo}
              model={model}
              scheme="dark"
            />,
          )}
          {spot("tab", <BrowserTabPreview model={model} />)}
        </>
      ) : null}
      {section === "social"
        ? spot("social", <SocialCardPreview draft={draft} model={model} />)
        : null}
      {section === "app" ? spot("app", <AppPreview model={model} />) : null}
    </div>
  );
};
