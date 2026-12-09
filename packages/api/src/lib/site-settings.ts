import { z } from "zod";

import type { MultiLangValue } from "./helpers/multi-lang";

import { resolveLangValue } from "./helpers/multi-lang";

/**
 * AdminCP → System → General: the site's name, branding, social sharing
 * defaults and web app manifest colors, saved as *overrides* of the code
 * defaults each consumer (the web app, the API) already has.
 *
 * Browser-safe. Everything here is serializable data, Zod schemas and pure
 * functions shared by the AdminCP form, the API that validates and stores it,
 * and the web app that renders it.
 *
 * ## Overrides
 *
 * A key that is **absent** inherits the consumer's code default. A key set to
 * `null` is an **explicit clear** of an optional value (no short name, no
 * description, no X profile): the inherited value is suppressed rather than
 * restored. Images are stored as `core_files` ids and served as their public
 * URLs.
 *
 * ## Languages
 *
 * The site name, short name, home title and description are
 * {@link SiteTranslatedText}: one value per language. A language without its
 * own value uses the default language's, then the first one saved. A plain
 * string applies to every language.
 */

/** Recommended ranges (editorial guidance) and hard caps (input bounds). */
export const SITE_SETTINGS_LIMITS = {
  siteName: { max: 120, recommendedMax: 60 },
  shortName: { max: 40, recommendedMax: 12 },
  homeTitle: { max: 120, recommendedMax: 60 },
  description: { max: 300, recommendedMax: 160, recommendedMin: 120 },
  /** X handles are 1-15 ASCII letters, digits or underscores, without `@`. */
  twitterSite: { max: 15, recommendedMax: 15 },
} as const;

/** The human-readable text fields that carry a character counter. */
export type SiteSettingsTextField = keyof typeof SITE_SETTINGS_LIMITS;

/** Images the General screen publishes. */
export const SITE_SETTINGS_IMAGE_KINDS = [
  "logo",
  "logoDark",
  "favicon",
  "socialImage",
] as const;

export type SiteSettingsImageKind = (typeof SITE_SETTINGS_IMAGE_KINDS)[number];

/** The MIME types each image slot accepts. */
export const SITE_SETTINGS_IMAGE_MIME_TYPES: Record<
  SiteSettingsImageKind,
  readonly string[]
> = {
  favicon: [
    "image/png",
    "image/svg+xml",
    "image/x-icon",
    "image/vnd.microsoft.icon",
  ],
  logo: ["image/png", "image/jpeg", "image/webp", "image/svg+xml", "image/gif"],
  logoDark: [
    "image/png",
    "image/jpeg",
    "image/webp",
    "image/svg+xml",
    "image/gif",
  ],
  // What social crawlers (Facebook, X, LinkedIn, Slack...) reliably render.
  socialImage: ["image/png", "image/jpeg", "image/webp", "image/gif"],
};

/** Every MIME type an uploaded branding image may have. */
export const SITE_SETTINGS_UPLOAD_MIME_TYPES = [
  ...new Set(Object.values(SITE_SETTINGS_IMAGE_MIME_TYPES).flat()),
];

/** The PWA icon sizes the General screen generates. */
export const SITE_SETTINGS_APP_ICON_SIZES = [192, 512] as const;

export const SITE_SETTINGS_UPLOAD_LIMITS = {
  /** Largest branding image upload, in bytes. */
  imageMaxBytes: 5 * 1024 * 1024,
  /** Largest generated PWA icon PNG, per size, in bytes. */
  appIconMaxBytes: { 192: 512 * 1024, 512: 2 * 1024 * 1024 },
} as const;

/** The `core_files.metadata.source` of a generated PWA icon. */
export const SITE_APP_ICON_SOURCE = "site-app-icon";

/** The `core_files.folder` branding uploads are stored in. */
export const SITE_SETTINGS_FOLDER = "branding";

/**
 * Grapheme clusters without `Intl.Segmenter`: a base character with its
 * combining marks, variation selectors and skin-tone modifiers, emoji joined
 * by ZWJ, and regional-indicator flag pairs each count once. Close to the
 * Unicode rules for everything an administrator types into a name.
 */
const FALLBACK_GRAPHEME =
  /\p{Regional_Indicator}{2}|(?:\P{M}|^)(?:\p{M}|️|︎|\p{Emoji_Modifier})*(?:‍\P{M}(?:\p{M}|️|︎|\p{Emoji_Modifier})*)*|\p{M}+/gsu;

/** Counts user-perceived characters without `Intl.Segmenter`. Exported for tests. */
export const countGraphemesFallback = (value: string): number =>
  value === "" ? 0 : (value.match(FALLBACK_GRAPHEME)?.length ?? 0);

type SegmenterConstructor = new (
  locales?: string,
  options?: { granularity: "grapheme" },
) => { segment: (input: string) => Iterable<unknown> };

const segmenterConstructor = (): SegmenterConstructor | undefined =>
  (globalThis.Intl as undefined | { Segmenter?: SegmenterConstructor })
    ?.Segmenter;

let segmenter: undefined | { segment: (input: string) => Iterable<unknown> };

/**
 * User-perceived characters in `value`: `Intl.Segmenter` graphemes where the
 * runtime has it, {@link countGraphemesFallback} elsewhere. `"Zażółć"` is 6,
 * a family emoji is 1. Does not trim; see {@link measureSiteText}.
 */
export const countGraphemes = (value: string): number => {
  if (value === "") return 0;
  const Segmenter = segmenterConstructor();
  if (!Segmenter) return countGraphemesFallback(value);

  segmenter ??= new Segmenter(undefined, { granularity: "grapheme" });
  let count = 0;
  for (const _ of segmenter.segment(value)) count += 1;

  return count;
};

/** Trims the edges and keeps internal spacing as typed. */
export const normalizeSiteText = (value: string): string => value.trim();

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

/** The counted text of a field: trimmed, and an X handle without its `@`. */
export const measureSiteText = (
  field: SiteSettingsTextField,
  value: string,
): number =>
  countGraphemes(
    field === "twitterSite"
      ? normalizeXHandle(value)
      : normalizeSiteText(value),
  );

/**
 * Where a text field stands against its guidance:
 *
 * - `empty` - nothing typed (neutral for optional fields);
 * - `ok` - inside the recommended range;
 * - `short` / `long` - outside the recommendation, still saves;
 * - `over_limit` - above the hard cap, does not save.
 */
export type SiteTextGuidanceState =
  | "empty"
  | "long"
  | "ok"
  | "over_limit"
  | "short";

export interface SiteTextGuidance {
  count: number;
  max: number;
  recommendedMax: number;
  recommendedMin?: number;
  state: SiteTextGuidanceState;
}

/** A text field's recommendation and hard cap, in grapheme clusters. */
export interface SiteTextLimits {
  max: number;
  recommendedMax: number;
  recommendedMin?: number;
}

/**
 * Where `count` user-perceived characters stand against `limits`: the shared
 * counter of AdminCP text fields (General, Navigation). Pair it with
 * {@link countGraphemes} on the normalized text.
 */
export const textGuidanceOf = (
  limits: SiteTextLimits,
  count: number,
): SiteTextGuidance => {
  let state: SiteTextGuidanceState = "ok";
  if (count === 0) state = "empty";
  else if (count > limits.max) state = "over_limit";
  else if (count > limits.recommendedMax) state = "long";
  else if (limits.recommendedMin !== undefined && count < limits.recommendedMin)
    state = "short";

  return {
    count,
    max: limits.max,
    recommendedMax: limits.recommendedMax,
    ...(limits.recommendedMin === undefined
      ? {}
      : { recommendedMin: limits.recommendedMin }),
    state,
  };
};

/** The counter of one text field for the value being typed. */
export const siteTextGuidance = (
  field: SiteSettingsTextField,
  value: string,
): SiteTextGuidance =>
  textGuidanceOf(SITE_SETTINGS_LIMITS[field], measureSiteText(field, value));

export const HEX_COLOR_PATTERN = /^#[\da-f]{6}$/;

/**
 * `#RGB`, `#RRGGBB` (any case, with or without `#`) as lowercase `#rrggbb`,
 * or `null` when it is not a hex color.
 */
export const normalizeHexColor = (value: string): null | string => {
  const raw = value.trim().replace(/^#/, "").toLowerCase();
  if (/^[\da-f]{3}$/.test(raw)) {
    return `#${[...raw].map(char => char + char).join("")}`;
  }

  return /^[\da-f]{6}$/.test(raw) ? `#${raw}` : null;
};

const graphemeMax = (field: SiteSettingsTextField) => (value: string) =>
  measureSiteText(field, value) <= SITE_SETTINGS_LIMITS[field].max;

const textOverride = (field: SiteSettingsTextField) =>
  z
    .string()
    .transform(normalizeSiteText)
    .refine(graphemeMax(field), {
      message: `At most ${SITE_SETTINGS_LIMITS[field].max} characters.`,
    });

/** Translatable text, one value per language. */
export type SiteTranslatedText = MultiLangValue;

/** A text saved per language, or as one string for every language. */
export type SiteTextValue = SiteTranslatedText | string;

const zodTranslatedText = z.array(
  z.object({ languageCode: z.string().min(1), value: z.string() }),
);

/** Stored or public text: per language, or one string for every language. */
const zodStoredText = z.union([z.string(), zodTranslatedText]);

/**
 * Translatable text as sent: one value per language (blank languages are
 * dropped, so they fall back to the default language), or one string for
 * every language. Each value is normalized and held to the field's hard cap.
 */
const translatedTextOverride = (field: SiteSettingsTextField) =>
  z.union([
    textOverride(field),
    z
      .array(
        z.object({
          languageCode: z.string().min(1),
          value: textOverride(field),
        }),
      )
      .transform(items => items.filter(item => item.value !== "")),
  ]);

const isBlankText = (value: SiteTextValue): boolean =>
  typeof value === "string" ? value === "" : value.length === 0;

/** A required name: non-empty, in at least one language. */
const zodSiteNameOverride = translatedTextOverride("siteName").refine(
  value => !isBlankText(value),
  { message: "The site name cannot be empty." },
);

/** An optional text: blank (in every language) is stored as an explicit clear. */
const optionalTextOverride = (field: SiteSettingsTextField) =>
  translatedTextOverride(field)
    .nullable()
    .transform(value => (value === null || isBlankText(value) ? null : value));

const zodXHandleOverride = z
  .string()
  .nullable()
  .transform(value => (value === null ? "" : normalizeXHandle(value)))
  .refine(handle => handle === "" || isValidXHandle(handle), {
    message: "Use 1-15 letters, digits or underscores.",
  })
  .transform(handle => (handle === "" ? null : handle));

const zodHexColor = z.string().transform((value, ctx) => {
  const color = normalizeHexColor(value);
  if (color === null) {
    ctx.addIssue({ code: "custom", message: "Use a hex color like #1f2937." });

    return z.NEVER;
  }

  return color;
});

const zodFileId = z.number().int().positive();

/** The default social image: the generated card, a chosen image, or none. */
export const zodSiteSocialImageOverride = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("generated") }),
  z.object({ mode: z.literal("none") }),
  z.object({ fileId: zodFileId, mode: z.literal("image") }),
]);

/**
 * What the AdminCP sends to replace the overrides: every key optional
 * (absent = inherit), optional text fields nullable (`null` = cleared).
 * Strict: the hard caps apply to every value that is sent.
 */
export const zodSiteSettingsOverridesInput = z.strictObject({
  siteName: zodSiteNameOverride.optional(),
  shortName: optionalTextOverride("shortName").optional(),
  homeTitle: optionalTextOverride("homeTitle").optional(),
  description: optionalTextOverride("description").optional(),
  twitterSite: zodXHandleOverride.optional(),
  logo: z.strictObject({ fileId: zodFileId }).optional(),
  logoDark: z.strictObject({ fileId: zodFileId }).optional(),
  favicon: z.strictObject({ fileId: zodFileId }).optional(),
  socialImage: zodSiteSocialImageOverride.optional(),
  themeColor: zodHexColor.optional(),
  backgroundColor: zodHexColor.optional(),
  appIcon: z
    .strictObject({ icon192FileId: zodFileId, icon512FileId: zodFileId })
    .optional(),
});

/** Overrides as validated, normalized and stored. */
export type SiteSettingsOverrides = z.output<
  typeof zodSiteSettingsOverridesInput
>;

/**
 * Stored overrides as they are read back. Lenient: a value saved under older
 * limits stays readable, and an unknown key is ignored rather than failing
 * every page.
 */
export const zodStoredSiteSettingsOverrides = z.object({
  siteName: zodStoredText.optional(),
  shortName: zodStoredText.nullable().optional(),
  homeTitle: zodStoredText.nullable().optional(),
  description: zodStoredText.nullable().optional(),
  twitterSite: z.string().nullable().optional(),
  logo: z.object({ fileId: zodFileId }).optional(),
  logoDark: z.object({ fileId: zodFileId }).optional(),
  favicon: z.object({ fileId: zodFileId }).optional(),
  socialImage: zodSiteSocialImageOverride.optional(),
  themeColor: z.string().regex(HEX_COLOR_PATTERN).optional(),
  backgroundColor: z.string().regex(HEX_COLOR_PATTERN).optional(),
  appIcon: z
    .object({ icon192FileId: zodFileId, icon512FileId: zodFileId })
    .optional(),
});

/** Overrides as stored and read back. */
export type SiteSettingsSavedOverrides = z.output<
  typeof zodStoredSiteSettingsOverrides
>;

/** What `PUT /api/@vitnode/core/admin/site/general` accepts. */
export const zodSiteSettingsUpdate = z.object({
  /**
   * The revision the form was loaded at. A save against an older revision is
   * refused with `409`, so two administrators never overwrite each other.
   */
  revision: z.number().int().min(0),
  overrides: zodSiteSettingsOverridesInput,
});

export type SiteSettingsUpdate = z.input<typeof zodSiteSettingsUpdate>;

/** A published branding image, as public pages and the manifest use it. */
export const zodPublicSiteImage = z.object({
  /** The public storage URL. Unique per file, so a replacement changes it. */
  url: z.string(),
  mimeType: z.string().nullable(),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
});

export type PublicSiteImage = z.output<typeof zodPublicSiteImage>;

/**
 * What `GET /api/@vitnode/core/site/settings` answers to anyone: the saved
 * overrides in public form - image ids replaced by public URLs - and the
 * revision as `version`. Absent keys inherit, `null` clears. No staff
 * identity, no storage ids. Each consumer merges it with its own code
 * defaults (see {@link resolveSiteIdentity}).
 */
export const zodPublicSiteSettings = z.object({
  /** Changes with every save; `"0"` before the first one. */
  version: z.string(),
  siteName: zodStoredText.optional(),
  shortName: zodStoredText.nullable().optional(),
  homeTitle: zodStoredText.nullable().optional(),
  description: zodStoredText.nullable().optional(),
  twitterSite: z.string().nullable().optional(),
  logo: zodPublicSiteImage.optional(),
  logoDark: zodPublicSiteImage.optional(),
  favicon: zodPublicSiteImage.optional(),
  socialImage: z
    .discriminatedUnion("mode", [
      z.object({ mode: z.literal("generated") }),
      z.object({ mode: z.literal("none") }),
      z.object({ image: zodPublicSiteImage, mode: z.literal("image") }),
    ])
    .optional(),
  themeColor: z.string().optional(),
  backgroundColor: z.string().optional(),
  appIcon: z
    .object({ icon192: zodPublicSiteImage, icon512: zodPublicSiteImage })
    .optional(),
});

export type PublicSiteSettings = z.output<typeof zodPublicSiteSettings>;

/** The public settings when nothing is saved: every value inherited. */
export const EMPTY_PUBLIC_SITE_SETTINGS: PublicSiteSettings = { version: "0" };

/** The page-cache tag every render that read the public settings carries. */
export const SITE_SETTINGS_PAGE_CACHE_TAG = "core:site-settings";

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
