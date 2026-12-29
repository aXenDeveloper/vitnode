import { z } from "zod";

import type { MultiLangValue } from "./helpers/multi-lang";
import type { SiteTextGuidance, SiteTextLimits } from "./site-settings";

import {
  NAVIGATION_HREF_MAX_LENGTH,
  navigationHrefProblem,
} from "./navigation-href";
import { isSiteNavigationIconId } from "./site-navigation-display";
import {
  SITE_NAVIGATION_ID_PATTERN,
  SITE_NAVIGATION_PLUGIN_ID_PATTERN,
} from "./site-navigation-ids";
import {
  countGraphemes,
  normalizeSiteText,
  textGuidanceOf,
} from "./site-settings";

export * from "./site-navigation-display";

/**
 * AdminCP → System → Navigation: the public header and mobile bottom bar,
 * saved as one document that replaces the menus configured in code
 * (`navigation` in `buildConfig`) until it is reset.
 *
 * Browser-safe. Everything here is serializable data, Zod schemas and pure
 * functions shared by the AdminCP form, the API that validates and stores the
 * document, and the web app that renders it. React components (icons) and
 * message keys stay in the web app's config; a saved document holds plain
 * translated text and catalog icon ids instead.
 *
 * ## Inherit or override
 *
 * Until a document is saved - and again after "Restore menu from config" -
 * the site renders its configured menus (**inherit**). A saved document
 * (**override**) replaces both menus at once, and empty arrays are an
 * intentional empty menu, not inheritance.
 *
 * ## Text
 *
 * Labels and descriptions are {@link MultiLangValue}: one plain string per
 * language. The site's default language is required for every label; any
 * other language falls back to it (see {@link resolveSiteNavigationText}).
 * Values of languages a deployment does not list are kept as saved, so
 * disabling a language for a while does not lose its translations.
 */

/** Recommended lengths (editorial guidance) and hard caps, in characters. */
export const SITE_NAVIGATION_TEXT_LIMITS = {
  /** A header link, a dropdown and a dropdown link. */
  headerLabel: { max: 80, recommendedMax: 28 },
  /** A bottom-bar shortcut: the tab has room for a word or two. */
  mobileLabel: { max: 40, recommendedMax: 12 },
  /** The line under a dropdown link. */
  description: { max: 160, recommendedMax: 80 },
} as const satisfies Record<string, SiteTextLimits>;

/** A text the Navigation screen counts. */
export type SiteNavigationTextKind = keyof typeof SITE_NAVIGATION_TEXT_LIMITS;

/** Upload limits for a dropdown's featured card, shared with the file picker. */
export const SITE_NAVIGATION_IMAGE = {
  allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"],
  maxBytes: 5 * 1024 * 1024,
};

/** How many rows a saved document may hold. */
export const SITE_NAVIGATION_LIMITS = {
  /** Top-level header rows. */
  header: 20,
  /** Links inside one dropdown. */
  children: 12,
  /** Header rows in all, dropdown links included. */
  total: 60,
  /** Shortcuts in the mobile bottom bar, besides the built-in Menu. */
  mobileBottomBar: 3,
} as const;

/** The page-cache tag of every render that read the published menus. */
export const SITE_NAVIGATION_PAGE_CACHE_TAG = "core:site-navigation";

/** A label or description: one plain string per language. */
export type SiteNavigationText = MultiLangValue;

/**
 * A navigation item a plugin declares with `defineNavItem`, which a row shows
 * in place of a link of its own: the plugin keeps its address, icon and label
 * up to date. An id the site does not know (the plugin was removed) renders
 * nothing.
 */
export interface SiteNavigationItemRef {
  /** The item's id within its plugin. */
  itemId: string;
  /** The plugin that declares it, e.g. `@vitnode/core`. */
  pluginId: string;
}

/**
 * One row of a saved menu: a link of its own (`href`, `label`), or a plugin's
 * item (`item`), whose `label` and `icon` override the plugin's own when set
 * and whose `href` is `""`.
 */
export interface SiteNavigationLink {
  href: string;
  /** A catalog icon id ({@link SITE_NAVIGATION_ICON_IDS}). */
  icon?: string;
  /** Stable across reorders and edits. */
  id: string;
  isOpenInNewTab?: boolean;
  /** The plugin item this row shows, instead of its own link. */
  item?: SiteNavigationItemRef;
  label: SiteNavigationText;
}

/** Whether a row shows a plugin item rather than a link of its own. */
export const isSiteNavigationItemRow = (link: {
  item?: null | SiteNavigationItemRef;
}): link is { item: SiteNavigationItemRef } => Boolean(link.item);

/** A link inside a header dropdown, which can carry a description. */
export interface SiteNavigationDropdownLink extends SiteNavigationLink {
  description?: SiteNavigationText;
  /** Start a named group here, or show this destination as the dropdown’s featured card. */
  presentation?: SiteNavigationPresentation;
}

/** A header row: a link, and a dropdown when it has `items`. */
export interface SiteNavigationHeaderItem extends SiteNavigationLink {
  /** One level only. The parent keeps its own `href`. */
  items?: SiteNavigationDropdownLink[];
}

/** Both menus, saved and published together. */
export interface SiteNavigationDocument {
  header: SiteNavigationHeaderItem[];
  mobileBottomBar: SiteNavigationLink[];
}

const zodText = z.array(
  z.object({ languageCode: z.string().min(1).max(35), value: z.string() }),
);

/** Optional layout for a dropdown link. Plain links stay in the preceding group. */
export const zodSiteNavigationPresentation = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("group"), heading: zodText }),
  z.strictObject({
    type: z.literal("featured"),
    image: z
      .string()
      .max(NAVIGATION_HREF_MAX_LENGTH * 2)
      .optional(),
  }),
]);

export type SiteNavigationPresentation = z.output<
  typeof zodSiteNavigationPresentation
>;

const zodLinkShape = {
  id: z.string().regex(SITE_NAVIGATION_ID_PATTERN),
  label: zodText,
  href: z.string().max(NAVIGATION_HREF_MAX_LENGTH * 2),
  icon: z.string().max(64).nullable().optional(),
  isOpenInNewTab: z.boolean().optional(),
  item: z
    .strictObject({
      pluginId: z.string().regex(SITE_NAVIGATION_PLUGIN_ID_PATTERN),
      itemId: z.string().regex(SITE_NAVIGATION_ID_PATTERN),
    })
    .nullable()
    .optional(),
};

const zodStoredItemRef = z
  .object({ pluginId: z.string(), itemId: z.string() })
  .optional();

// Generous structural bounds: the exact limits are reported row by row by
// `siteNavigationIssues`, so an administrator learns which rows to fix.
const STRUCTURAL_MAX = 200;

/**
 * The document as the AdminCP sends it. Strict about shape; the limits that
 * depend on the site's languages are checked by {@link siteNavigationIssues}.
 */
export const zodSiteNavigationDocumentInput = z.strictObject({
  header: z
    .array(
      z.strictObject({
        ...zodLinkShape,
        items: z
          .array(
            z.strictObject({
              ...zodLinkShape,
              description: zodText.optional(),
              presentation: zodSiteNavigationPresentation.optional(),
            }),
          )
          .max(STRUCTURAL_MAX)
          .optional(),
      }),
    )
    .max(STRUCTURAL_MAX),
  mobileBottomBar: z.array(z.strictObject(zodLinkShape)).max(STRUCTURAL_MAX),
});

/** What `PUT /api/@vitnode/core/admin/site/navigation` accepts. */
export const zodSiteNavigationUpdate = z.object({
  /** The revision the form was loaded at; an older one is refused with `409`. */
  revision: z.number().int().min(0),
  /** The menus to publish, or `null` to inherit the configured menus again. */
  document: zodSiteNavigationDocumentInput.nullable(),
});

export type SiteNavigationUpdate = z.input<typeof zodSiteNavigationUpdate>;

/**
 * A stored or public document, read leniently: a row saved under older
 * limits stays readable, and unknown keys are ignored.
 */
export const zodStoredSiteNavigationDocument = z.object({
  header: z.array(
    z.object({
      id: z.string(),
      label: zodText,
      href: z.string(),
      icon: z.string().optional(),
      isOpenInNewTab: z.boolean().optional(),
      item: zodStoredItemRef,
      items: z
        .array(
          z.object({
            id: z.string(),
            label: zodText,
            href: z.string(),
            icon: z.string().optional(),
            isOpenInNewTab: z.boolean().optional(),
            item: zodStoredItemRef,
            presentation: zodSiteNavigationPresentation.optional(),
            description: zodText.optional(),
          }),
        )
        .optional(),
    }),
  ),
  mobileBottomBar: z.array(
    z.object({
      id: z.string(),
      label: zodText,
      href: z.string(),
      icon: z.string().optional(),
      isOpenInNewTab: z.boolean().optional(),
      item: zodStoredItemRef,
    }),
  ),
});

/**
 * What `GET /api/@vitnode/core/site/navigation` answers to anyone - and what
 * `GET /site/settings?include=navigation` adds as `navigation`: the published
 * menus, or `inherit` while the configured ones apply. The same for every
 * visitor and every language (labels carry all their translations).
 */
export const zodPublicSiteNavigation = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("inherit"),
    /** Changes with every save and reset; `0` before the first one. */
    revision: z.number().int(),
  }),
  z.object({
    mode: z.literal("override"),
    revision: z.number().int(),
    header: zodStoredSiteNavigationDocument.shape.header,
    mobileBottomBar: zodStoredSiteNavigationDocument.shape.mobileBottomBar,
  }),
]);

export type PublicSiteNavigation = z.output<typeof zodPublicSiteNavigation>;

const measureSiteNavigationText = (value: string): number =>
  countGraphemes(normalizeSiteText(value));

/** The counter of a navigation text as it is typed. */
export const siteNavigationTextGuidance = (
  kind: SiteNavigationTextKind,
  value: string,
): SiteTextGuidance =>
  textGuidanceOf(
    SITE_NAVIGATION_TEXT_LIMITS[kind],
    measureSiteNavigationText(value),
  );

const normalizeText = (
  value: readonly { languageCode: string; value: string }[] | undefined,
): SiteNavigationText => {
  const seen = new Set<string>();
  const items: SiteNavigationText = [];
  for (const item of value ?? []) {
    const text = normalizeSiteText(item.value);
    if (text === "" || seen.has(item.languageCode)) continue;
    seen.add(item.languageCode);
    items.push({ languageCode: item.languageCode, value: text });
  }

  return items.sort((a, b) => a.languageCode.localeCompare(b.languageCode));
};

interface LinkInput {
  presentation?: SiteNavigationPresentation;
  description?: readonly { languageCode: string; value: string }[];
  href: string;
  icon?: null | string;
  id: string;
  isOpenInNewTab?: boolean;
  item?: null | SiteNavigationItemRef;
  label: readonly { languageCode: string; value: string }[];
}

// A plugin item keeps no link of its own: the plugin owns where it goes.
const normalizeLink = (link: LinkInput): SiteNavigationLink =>
  link.item
    ? {
        href: "",
        ...(link.icon ? { icon: link.icon } : {}),
        id: link.id,
        item: { itemId: link.item.itemId, pluginId: link.item.pluginId },
        label: normalizeText(link.label),
      }
    : {
        href: link.href.trim(),
        ...(link.icon ? { icon: link.icon } : {}),
        id: link.id,
        ...(link.isOpenInNewTab ? { isOpenInNewTab: true } : {}),
        label: normalizeText(link.label),
      };

const normalizePresentation = (
  presentation: SiteNavigationPresentation,
): SiteNavigationPresentation => {
  if (presentation.type === "group")
    return { type: "group", heading: normalizeText(presentation.heading) };
  const image = presentation.image?.trim();

  return { type: "featured", ...(image ? { image } : {}) };
};

/**
 * The document as stored: trimmed labels and hrefs, blank translations
 * dropped, languages in a stable order, no `null` icons or `false` flags,
 * and no `href` or new-tab flag on a row that shows a plugin item.
 * Two submissions that differ only in those ways normalize to the same
 * document, so saving one after the other changes nothing.
 */
export const normalizeSiteNavigationDocument = (document: {
  header: readonly (LinkInput & { items?: readonly LinkInput[] })[];
  mobileBottomBar: readonly LinkInput[];
}): SiteNavigationDocument => ({
  header: document.header.map(item => {
    const children = (item.items ?? []).map(child => {
      const description = normalizeText(child.description);

      return {
        ...normalizeLink(child),
        ...(child.presentation
          ? { presentation: normalizePresentation(child.presentation) }
          : {}),
        ...(description.length > 0 ? { description } : {}),
      };
    });

    return {
      ...normalizeLink(item),
      ...(children.length > 0 ? { items: children } : {}),
    };
  }),
  mobileBottomBar: document.mobileBottomBar.map(normalizeLink),
});

/** What is wrong with one part of a document. */
export type SiteNavigationIssueCode =
  | "description_over_limit"
  | "duplicate_id"
  | "duplicate_feature"
  | "image_invalid"
  | "href_empty"
  | "href_invalid"
  | "href_too_long"
  | "icon_unknown"
  | "label_over_limit"
  | "label_required"
  | "too_many_children"
  | "too_many_header"
  | "too_many_mobile"
  | "too_many_total";

/**
 * One problem, located by `path` into the document - such as
 * `["header", 2, "items", 0, "label"]` - and, for text, the language.
 */
export interface SiteNavigationIssue {
  code: SiteNavigationIssueCode;
  /** For text over its limit: the counted characters. */
  count?: number;
  /** For text: the language whose value is at fault. */
  languageCode?: string;
  /** For limits: the maximum. */
  max?: number;
  path: (number | string)[];
}

/** The languages a document is checked against. */
export interface SiteNavigationLanguages {
  /** Every label needs a value in this language. */
  defaultLocale: string;
}

const textIssues = (
  value: readonly { languageCode: string; value: string }[] | undefined,
  kind: SiteNavigationTextKind,
  path: (number | string)[],
  { required, defaultLocale }: { defaultLocale: string; required: boolean },
): SiteNavigationIssue[] => {
  const issues: SiteNavigationIssue[] = [];
  const { max } = SITE_NAVIGATION_TEXT_LIMITS[kind];
  if (
    required &&
    !(value ?? []).some(
      item => item.languageCode === defaultLocale && item.value.trim() !== "",
    )
  ) {
    issues.push({ code: "label_required", languageCode: defaultLocale, path });
  }
  for (const item of value ?? []) {
    const count = measureSiteNavigationText(item.value);
    if (count > max) {
      issues.push({
        code:
          kind === "description"
            ? "description_over_limit"
            : "label_over_limit",
        count,
        languageCode: item.languageCode,
        max,
        path,
      });
    }
  }

  return issues;
};

const linkIssues = (
  link: LinkInput,
  kind: "headerLabel" | "mobileLabel",
  path: (number | string)[],
  languages: SiteNavigationLanguages,
): SiteNavigationIssue[] => {
  const isItem = isSiteNavigationItemRow(link);
  // A plugin item brings its own label and link: both are optional here.
  const issues = textIssues(link.label, kind, [...path, "label"], {
    defaultLocale: languages.defaultLocale,
    required: !isItem,
  });
  const problem = isItem ? null : navigationHrefProblem(link.href);
  if (problem) {
    issues.push({
      code: `href_${problem}`,
      ...(problem === "too_long" ? { max: NAVIGATION_HREF_MAX_LENGTH } : {}),
      path: [...path, "href"],
    });
  }
  if (link.icon && !isSiteNavigationIconId(link.icon)) {
    issues.push({ code: "icon_unknown", path: [...path, "icon"] });
  }
  if (link.description !== undefined) {
    issues.push(
      ...textIssues(link.description, "description", [...path, "description"], {
        defaultLocale: languages.defaultLocale,
        required: false,
      }),
    );
  }

  return issues;
};

/**
 * Every problem of a document against the limits and the site's default
 * language; empty when it can be saved. A row showing a plugin item needs
 * neither a label nor an href, and whether the item exists is not checked
 * (the web app renders nothing for an unknown one). The API refuses a save
 * with any issue (`400`); the AdminCP shows them on the rows.
 */
export const siteNavigationIssues = (
  document: {
    header: readonly (LinkInput & { items?: readonly LinkInput[] })[];
    mobileBottomBar: readonly LinkInput[];
  },
  languages: SiteNavigationLanguages,
): SiteNavigationIssue[] => {
  const issues: SiteNavigationIssue[] = [];
  const ids = new Set<string>();
  const checkId = (id: string, path: (number | string)[]) => {
    if (ids.has(id)) issues.push({ code: "duplicate_id", path });
    ids.add(id);
  };

  if (document.header.length > SITE_NAVIGATION_LIMITS.header) {
    issues.push({
      code: "too_many_header",
      max: SITE_NAVIGATION_LIMITS.header,
      path: ["header"],
    });
  }
  let total = 0;
  document.header.forEach((item, index) => {
    const path = ["header", index];
    total += 1;
    checkId(item.id, path);
    issues.push(...linkIssues(item, "headerLabel", path, languages));
    const children = item.items ?? [];
    if (children.length > SITE_NAVIGATION_LIMITS.children) {
      issues.push({
        code: "too_many_children",
        max: SITE_NAVIGATION_LIMITS.children,
        path: [...path, "items"],
      });
    }
    let hasFeature = false;
    children.forEach((child, childIndex) => {
      const childPath = [...path, "items", childIndex];
      total += 1;
      checkId(child.id, childPath);
      issues.push(...linkIssues(child, "headerLabel", childPath, languages));
      const layout = child.presentation;
      if (!layout) return;
      const field = [...childPath, "presentation"];
      if (layout.type === "group") {
        issues.push(
          ...textIssues(layout.heading, "headerLabel", [...field, "heading"], {
            defaultLocale: languages.defaultLocale,
            required: true,
          }),
        );
        return;
      }
      if (hasFeature) issues.push({ code: "duplicate_feature", path: field });
      hasFeature = true;
      if (layout.image && navigationHrefProblem(layout.image)) {
        issues.push({ code: "image_invalid", path: [...field, "image"] });
      }
    });
  });
  if (total > SITE_NAVIGATION_LIMITS.total) {
    issues.push({
      code: "too_many_total",
      max: SITE_NAVIGATION_LIMITS.total,
      path: ["header"],
    });
  }

  if (
    document.mobileBottomBar.length > SITE_NAVIGATION_LIMITS.mobileBottomBar
  ) {
    issues.push({
      code: "too_many_mobile",
      max: SITE_NAVIGATION_LIMITS.mobileBottomBar,
      path: ["mobileBottomBar"],
    });
  }
  document.mobileBottomBar.forEach((link, index) => {
    const path = ["mobileBottomBar", index];
    checkId(link.id, path);
    issues.push(...linkIssues(link, "mobileLabel", path, languages));
  });

  return issues;
};
