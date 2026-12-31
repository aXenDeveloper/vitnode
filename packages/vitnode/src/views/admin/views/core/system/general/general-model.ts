import type { MultiLangValue } from "@vitnode/api/lib/helpers/multi-lang";
import type { VitNodeMetadata } from "@vitnode/api/lib/metadata";
import type {
  PublicSiteImage,
  PublicSiteSettings,
  SiteSettingsOverrides,
  SiteTextValue,
} from "@vitnode/api/lib/site-settings";
import type {
  SiteSettingsAdmin,
  SiteSettingsAdminImage,
} from "@vitnode/api/modules/admin/site/general.schema";

import { getLangValue } from "@vitnode/api/lib/helpers/multi-lang";
import {
  isValidXHandle,
  normalizeHexColor,
  normalizeSiteText,
  normalizeXHandle,
  siteTextGuidance,
} from "@vitnode/api/lib/site-settings";

import type { VitNodeWebAppConfig } from "@/tanstack/site-settings/web-app";

import { DEFAULT_WEB_APP_THEME_COLOR } from "@/tanstack/site-settings/web-app";

/**
 * A text or color the General form edits: `inherit` keeps the config value
 * (shown in `value`, read-only); otherwise `value` is the override, and an
 * empty optional text is an explicit clear.
 */
export interface InheritableValue {
  inherit: boolean;
  value: string;
}

/**
 * A translatable text the General form edits: one value per language.
 * `inherit` keeps the config value (shown in the default language); otherwise
 * `value` is the override, a blank language falls back to the default one,
 * and an optional text blank in every language is an explicit clear.
 */
export interface InheritableTranslatedValue {
  inherit: boolean;
  value: MultiLangValue;
}

/** The General texts saved per language. */
export const TRANSLATED_FIELDS = [
  "siteName",
  "shortName",
  "homeTitle",
  "description",
] as const;

export type TranslatedField = (typeof TRANSLATED_FIELDS)[number];

export type SocialImageMode = "generated" | "image" | "inherit" | "none";

export interface GeneralFormValues {
  appIcon: null | { icon192FileId: number; icon512FileId: number };
  backgroundColor: InheritableValue;
  description: InheritableTranslatedValue;
  /** `null` inherits the configured favicon links. */
  favicon: null | number;
  homeTitle: InheritableTranslatedValue;
  /** `null` inherits the configured React logo. */
  logo: null | number;
  /** `null` falls back to the header logo. */
  logoDark: null | number;
  shortName: InheritableTranslatedValue;
  siteName: InheritableTranslatedValue;
  socialImage: { fileId: null | number; mode: SocialImageMode };
  themeColor: InheritableValue;
  twitterSite: InheritableValue;
}

/** What the form falls back to when a value is inherited: the web config. */
export interface GeneralDefaults {
  backgroundColor: string;
  /** The language the config's texts are shown in while inherited. */
  defaultLocale: string;
  description: string;
  homeTitle: string;
  ogImage: VitNodeMetadata["ogImage"];
  shortName: string;
  siteName: string;
  themeColor: string;
  twitterSite: string;
}

/** The web config's values, as the form shows them while inherited. */
export const generalDefaultsOf = ({
  i18n,
  metadata,
  webApp,
}: {
  /** Defaults to `en` when absent. */
  i18n?: { defaultLocale: string };
  metadata: VitNodeMetadata;
  webApp?: VitNodeWebAppConfig;
}): GeneralDefaults => {
  const themeColor =
    normalizeHexColor(webApp?.themeColor ?? "") ?? DEFAULT_WEB_APP_THEME_COLOR;

  return {
    backgroundColor:
      normalizeHexColor(webApp?.backgroundColor ?? "") ?? themeColor,
    defaultLocale: i18n?.defaultLocale ?? "en",
    description: metadata.description ?? "",
    homeTitle: metadata.homeTitle ?? "",
    ogImage: metadata.ogImage,
    shortName: metadata.shortTitle ?? "",
    siteName: metadata.title,
    themeColor,
    twitterSite: normalizeXHandle(metadata.twitterSite ?? ""),
  };
};

const text = (
  override: null | string | undefined,
  fallback: string,
): InheritableValue =>
  override === undefined
    ? { inherit: true, value: fallback }
    : { inherit: false, value: override ?? "" };

/** A translated text in one language, or `[]` for nothing. */
const inLanguage = (languageCode: string, value: string): MultiLangValue =>
  value === "" ? [] : [{ languageCode, value }];

const translated = (
  override: null | SiteTextValue | undefined,
  fallback: string,
  defaultLocale: string,
): InheritableTranslatedValue => {
  if (override === undefined) {
    return { inherit: true, value: inLanguage(defaultLocale, fallback) };
  }
  if (override === null) return { inherit: false, value: [] };

  return {
    inherit: false,
    value:
      typeof override === "string"
        ? inLanguage(defaultLocale, override)
        : override,
  };
};

/** The inherited value of a translated field: the config text. */
export const inheritedTranslated = (
  fallback: string,
  defaultLocale: string,
): InheritableTranslatedValue => translated(undefined, fallback, defaultLocale);

/** The form's starting values: the saved overrides over the config. */
export const generalFormValuesOf = (
  data: Pick<SiteSettingsAdmin, "overrides">,
  defaults: GeneralDefaults,
): GeneralFormValues => {
  const { overrides } = data;

  return {
    appIcon: overrides.appIcon ?? null,
    backgroundColor: text(overrides.backgroundColor, defaults.backgroundColor),
    description: translated(
      overrides.description,
      defaults.description,
      defaults.defaultLocale,
    ),
    favicon: overrides.favicon?.fileId ?? null,
    logo: overrides.logo?.fileId ?? null,
    logoDark: overrides.logoDark?.fileId ?? null,
    homeTitle: translated(
      overrides.homeTitle,
      defaults.homeTitle,
      defaults.defaultLocale,
    ),
    shortName: translated(
      overrides.shortName,
      defaults.shortName,
      defaults.defaultLocale,
    ),
    siteName: translated(
      overrides.siteName,
      defaults.siteName,
      defaults.defaultLocale,
    ),
    socialImage: overrides.socialImage
      ? {
          fileId:
            overrides.socialImage.mode === "image"
              ? overrides.socialImage.fileId
              : null,
          mode: overrides.socialImage.mode,
        }
      : { fileId: null, mode: "inherit" },
    themeColor: text(overrides.themeColor, defaults.themeColor),
    twitterSite: text(overrides.twitterSite, defaults.twitterSite),
  };
};

/** Every value back to its config default, as one draft change. */
export const inheritedFormValues = (
  defaults: GeneralDefaults,
): GeneralFormValues => generalFormValuesOf({ overrides: {} }, defaults);

/** The languages with text, normalized; blank languages fall back. */
const filledLanguages = (value: MultiLangValue): MultiLangValue =>
  value
    .map(item => ({ ...item, value: normalizeSiteText(item.value) }))
    .filter(item => item.value !== "");

const optionalText = (
  value: InheritableTranslatedValue,
): MultiLangValue | null | undefined => {
  if (value.inherit) return undefined;
  const filled = filledLanguages(value.value);

  return filled.length === 0 ? null : filled;
};

/** The overrides one save publishes. Absent keys inherit. */
export const overridesOfFormValues = (
  values: GeneralFormValues & Pick<SiteSettingsOverrides, "editorProfiles">,
): SiteSettingsOverrides => {
  const overrides: SiteSettingsOverrides = {};
  if (values.editorProfiles?.length)
    overrides.editorProfiles = values.editorProfiles;
  if (!values.siteName.inherit) {
    overrides.siteName = filledLanguages(values.siteName.value);
  }
  const shortName = optionalText(values.shortName);
  if (shortName !== undefined) overrides.shortName = shortName;
  const homeTitle = optionalText(values.homeTitle);
  if (homeTitle !== undefined) overrides.homeTitle = homeTitle;
  const description = optionalText(values.description);
  if (description !== undefined) overrides.description = description;
  if (!values.twitterSite.inherit) {
    const handle = normalizeXHandle(values.twitterSite.value);
    overrides.twitterSite = handle === "" ? null : handle;
  }
  if (values.logo !== null) overrides.logo = { fileId: values.logo };
  if (values.logoDark !== null) {
    overrides.logoDark = { fileId: values.logoDark };
  }
  if (values.favicon !== null) overrides.favicon = { fileId: values.favicon };
  const { socialImage } = values;
  if (socialImage.mode === "image" && socialImage.fileId !== null) {
    overrides.socialImage = { fileId: socialImage.fileId, mode: "image" };
  } else if (socialImage.mode === "generated" || socialImage.mode === "none") {
    overrides.socialImage = { mode: socialImage.mode };
  }
  if (!values.themeColor.inherit) {
    const color = normalizeHexColor(values.themeColor.value);
    if (color) overrides.themeColor = color;
  }
  if (!values.backgroundColor.inherit) {
    const color = normalizeHexColor(values.backgroundColor.value);
    if (color) overrides.backgroundColor = color;
  }
  if (values.appIcon) overrides.appIcon = values.appIcon;

  return overrides;
};

/** One validation problem, as an i18n key under `admin.system.general`. */
export interface GeneralFormIssue {
  /** For `errors.over_limit`: the characters of the longest new value. */
  count?: number;
  field: keyof GeneralFormValues;
  message:
    | "errors.color"
    | "errors.over_limit"
    | "errors.site_name_required"
    | "errors.social_image"
    | "errors.x_handle";
}

/**
 * What blocks a save. Only newly supplied values are held to the limits: an
 * override saved before (`saved`) stays acceptable as it is, and inherited
 * values are never checked. A recommendation is guidance, never an error.
 */
export const generalFormIssues = (
  values: GeneralFormValues,
  saved: SiteSettingsAdmin["overrides"],
): GeneralFormIssue[] => {
  const issues: GeneralFormIssue[] = [];

  for (const field of TRANSLATED_FIELDS) {
    const value = values[field];
    if (value.inherit) continue;
    if (field === "siteName" && filledLanguages(value.value).length === 0) {
      issues.push({ field, message: "errors.site_name_required" });
      continue;
    }
    // A language saved over the limit before stays acceptable as it is.
    const overLimit = value.value
      .filter(
        item =>
          siteTextGuidance(field, item.value).state === "over_limit" &&
          getLangValue(saved[field] ?? undefined, item.languageCode) !==
            item.value,
      )
      .map(item => siteTextGuidance(field, item.value).count);
    if (overLimit.length > 0) {
      issues.push({
        count: Math.max(...overLimit),
        field,
        message: "errors.over_limit",
      });
    }
  }
  const handle = values.twitterSite;
  if (!handle.inherit) {
    const unchanged = (saved.twitterSite ?? "") === handle.value;
    const guidance = siteTextGuidance("twitterSite", handle.value);
    if (guidance.state === "over_limit" && !unchanged) {
      issues.push({
        count: guidance.count,
        field: "twitterSite",
        message: "errors.over_limit",
      });
    } else if (
      guidance.state !== "empty" &&
      !unchanged &&
      !isValidXHandle(normalizeXHandle(handle.value))
    ) {
      issues.push({ field: "twitterSite", message: "errors.x_handle" });
    }
  }
  for (const field of ["themeColor", "backgroundColor"] as const) {
    const value = values[field];
    if (!value.inherit && normalizeHexColor(value.value) === null) {
      issues.push({ field, message: "errors.color" });
    }
  }
  if (
    values.socialImage.mode === "image" &&
    values.socialImage.fileId === null
  ) {
    issues.push({ field: "socialImage", message: "errors.social_image" });
  }

  return issues;
};

const publicImage = (
  image: SiteSettingsAdminImage | undefined,
): PublicSiteImage | undefined =>
  image?.url
    ? {
        height: image.height,
        mimeType: image.mimeType,
        url: image.url,
        width: image.width,
      }
    : undefined;

/**
 * The draft as the public site would read it once saved - for the previews,
 * which then render through the same resolvers as the live site.
 */
export const draftPublicSettings = (
  values: GeneralFormValues,
  images: ReadonlyMap<number, SiteSettingsAdminImage>,
): PublicSiteSettings => {
  const overrides = overridesOfFormValues(values);
  const image = (id: number | undefined) =>
    id === undefined ? undefined : publicImage(images.get(id));
  const logo = image(overrides.logo?.fileId);
  const logoDark = image(overrides.logoDark?.fileId);
  const favicon = image(overrides.favicon?.fileId);
  const icon192 = image(overrides.appIcon?.icon192FileId);
  const icon512 = image(overrides.appIcon?.icon512FileId);
  const { socialImage } = overrides;
  let social: PublicSiteSettings["socialImage"];
  if (socialImage?.mode === "image") {
    const picked = image(socialImage.fileId);
    social = picked ? { image: picked, mode: "image" } : undefined;
  } else if (socialImage) {
    social = { mode: socialImage.mode };
  }

  return {
    version: "draft",
    ...(overrides.siteName === undefined
      ? {}
      : { siteName: overrides.siteName }),
    ...(overrides.shortName === undefined
      ? {}
      : { shortName: overrides.shortName }),
    ...(overrides.homeTitle === undefined
      ? {}
      : { homeTitle: overrides.homeTitle }),
    ...(overrides.description === undefined
      ? {}
      : { description: overrides.description }),
    ...(overrides.twitterSite === undefined
      ? {}
      : { twitterSite: overrides.twitterSite }),
    ...(logo ? { logo } : {}),
    ...(logo && logoDark ? { logoDark } : {}),
    ...(favicon ? { favicon } : {}),
    ...(social ? { socialImage: social } : {}),
    ...(overrides.themeColor ? { themeColor: overrides.themeColor } : {}),
    ...(overrides.backgroundColor
      ? { backgroundColor: overrides.backgroundColor }
      : {}),
    ...(icon192 && icon512 ? { appIcon: { icon192, icon512 } } : {}),
  };
};
