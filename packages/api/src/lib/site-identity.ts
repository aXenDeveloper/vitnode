import type { PublicSiteSettings, SiteTextValue } from "./site-settings";

import { resolveLangValue } from "./helpers/lang-value";

/** An X handle as stored: trimmed, without the leading `@`. */
export const normalizeXHandle = (value: string): string =>
  value.trim().replace(/^@/, "");

// Without the `u` flag `\w` is ASCII-only: letters, digits and `_`.
const X_HANDLE_PATTERN = /^\w{1,15}$/;

/** Whether a normalized handle is 1-15 ASCII letters, digits or underscores. */
export const isValidXHandle = (handle: string): boolean =>
  X_HANDLE_PATTERN.test(handle);

/** The `twitter:site` value of a handle, `@` included, or `undefined` when invalid. */
export const xHandleMeta = (
  value: null | string | undefined,
): string | undefined => {
  if (!value) return undefined;
  const handle = normalizeXHandle(value);

  return isValidXHandle(handle) ? `@${handle}` : undefined;
};

const nonBlank = (value: string): string | undefined =>
  value.trim() === "" ? undefined : value;

/** A consumer's code defaults for the text the General screen can override. */
export interface SiteIdentityDefaults {
  description?: string;
  /** The home page's whole `<title>`. Web only. */
  homeTitle?: string;
  /** `"generated"`, an image URL, or `false` for none. Web only. */
  ogImage?: false | string;
  shortTitle?: string;
  title: string;
  twitterSite?: string;
}

/** The effective identity after the overrides, in `VitNodeMetadata` terms. */
export interface SiteIdentity {
  description?: string;
  homeTitle?: string;
  ogImage: false | string;
  shortTitle: string;
  title: string;
  twitterSite?: string;
}

/**
 * Merges saved overrides over one consumer's code defaults. A missing
 * override keeps that consumer's default, so a web app and an API with
 * different configured titles keep theirs until a name is saved; `null` clears.
 *
 * - `shortTitle` falls back to the effective `title` when neither the
 *   override nor the default has one, or it was cleared.
 * - `ogImage`: `generated` → `"generated"`, an image → its URL, none → `false`.
 * - Translated text is read in `locale`, else `defaultLocale`, else the
 *   first language saved. Without a `locale`, `defaultLocale` is used.
 */
export const resolveSiteIdentity = (
  defaults: SiteIdentityDefaults,
  settings: null | Omit<Partial<PublicSiteSettings>, "version"> | undefined,
  {
    defaultLocale,
    locale,
  }: {
    /** The site's default language: the fallback for a missing translation. */
    defaultLocale?: string;
    /** The language to read translated text in. */
    locale?: string;
  } = {},
): SiteIdentity => {
  const read = (value: null | SiteTextValue | undefined) =>
    value === null || value === undefined
      ? value
      : nonBlank(
          resolveLangValue(value, {
            defaultLanguage: defaultLocale,
            locale: locale ?? defaultLocale ?? "",
          }),
        );
  const title = read(settings?.siteName) ?? defaults.title;
  const shortName = read(settings?.shortName);
  const shortTitle =
    shortName === null ? title : (shortName ?? defaults.shortTitle ?? title);
  const savedDescription = read(settings?.description);
  const description =
    savedDescription === null
      ? undefined
      : (savedDescription ?? defaults.description);
  const savedHomeTitle = read(settings?.homeTitle);
  const homeTitle =
    savedHomeTitle === null
      ? undefined
      : (savedHomeTitle ?? defaults.homeTitle);
  const twitterSite =
    settings?.twitterSite === null
      ? undefined
      : (settings?.twitterSite ?? defaults.twitterSite);

  let ogImage: false | string = defaults.ogImage ?? "generated";
  const social = settings?.socialImage;
  if (social?.mode === "generated") ogImage = "generated";
  else if (social?.mode === "none") ogImage = false;
  else if (social?.mode === "image") ogImage = social.image.url;

  return {
    ...(description === undefined ? {} : { description }),
    ...(homeTitle === undefined ? {} : { homeTitle }),
    ogImage,
    shortTitle,
    title,
    ...(twitterSite === undefined ? {} : { twitterSite }),
  };
};
