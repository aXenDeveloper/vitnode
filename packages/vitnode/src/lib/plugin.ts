import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import type { AnyContentContainerDefinition } from "@vitnode/api/content/containers/types";
import type { ContentId } from "@vitnode/api/content/ids";
import type {
  AnyContentTypeDefinition,
  ContentSelect,
  ContentSystemField,
} from "@vitnode/api/content/types";
import type {
  AdminDashboardWidgetRows,
  AdminDashboardWidgetSettings,
  AdminDashboardWidgetSpan,
} from "@vitnode/api/lib/dashboard-widgets";
import type {
  LocaleFilesMap,
  LocaleMessagesMap,
} from "@vitnode/api/lib/i18n/types";
import type { PluginManifest } from "@vitnode/api/lib/plugin-manifest";
import type { AdminStaffPermissionRef } from "@vitnode/api/lib/staff-permissions";

import { assertPluginManifest } from "@vitnode/api/lib/plugin-manifest";

import type { EditorLinkProvider } from "@/lib/editor-previews";

import type { ItemAutoFormComponentProps } from "../components/form/auto-form";
import type { PluginRoutes } from "../routing/tree";
import type { AdminNavItem as ResolvedAdminNavItem } from "../views/admin/layouts/sidebar/nav/nav-model";
import type { ContentFormSkeletonControl } from "../views/admin/views/content/form/skeleton";
import type { EditorContribution } from "./editor-contributions";
import type { PluginNavigation } from "./nav-items";
import type { PluginProfile } from "./profile-menu";

import { assertPluginNavigation } from "./nav-items";
import { assertPluginProfile } from "./profile-menu";

export type {
  NavActionItemDefinition,
  NavItemAction,
  NavItemActionStatus,
  NavItemDefinition,
  NavItemPanelProps,
  NavLinkItemDefinition,
  PluginNavigation,
} from "./nav-items";
export { defineNavItem } from "./nav-items";
export type {
  PluginProfile,
  ProfileComponentLoader,
  ProfileExtensionProps,
  ProfileMenuActionItem,
  ProfileMenuContext,
  ProfileMenuDialogItem,
  ProfileMenuDialogProps,
  ProfileMenuItemDefinition,
  ProfileMenuLinkItem,
  ProfileSlotDefinition,
  ProfileTabDefinition,
} from "./profile-menu";
export {
  defineProfileMenuItem,
  defineProfileSlot,
  defineProfileTab,
} from "./profile-menu";

interface AdminNavItem extends Pick<
  ResolvedAdminNavItem,
  "href" | "icon" | "isOpenInNewTab"
> {
  /**
   * Builds the item's title key: `{pluginId}.admin.nav.{id}` in the plugin's
   * frontend messages (`{pluginId}.admin.nav.{parentId}.{id}` for a sub-item).
   */
  id: string;
  /**
   * Hides the item from admins without this admin permission - a reference
   * from `defineStaffPermissions`, checked against the plugin that declares
   * it. Omit to show it to every admin.
   */
  permission?: AdminStaffPermissionRef;
}

/**
 * A link a plugin adds to its own AdminCP sidebar group, below the entries of
 * its content types and containers.
 *
 * A parent with `items` is hidden when the admin may see none of them.
 *
 * @example
 * ```ts
 * admin: {
 *   nav: [
 *     {
 *       id: "reports",
 *       href: "/admin/blog/reports",
 *       icon: <FlagIcon />,
 *       permission: staffPermissions.admin.reports.canView,
 *     },
 *   ],
 * },
 * ```
 */
export type AdminNavDeclaration = {
  /** Nested links inherit the parent’s icon in the sidebar and search unless they supply their own. */
  items?: AdminNavItem[];
} & AdminNavItem;

/** A content type, as much of it as the sidebar reads: what it is, and its icon. */
export type AdminNavContentType = Pick<
  ContentTypeFrontendRegistration,
  "definition" | "icon"
>;

/** One sidebar category of a container's settings dialog. */
export interface ContentContainerSettingsCategory {
  /** A Phosphor icon component, such as `ChatsIcon`. */
  icon: PhosphorIcon;
  /** Titled by `{pluginId}.containers.{entity}.settings.{id}.title`. */
  id: string;
  sections: {
    /**
     * Field names in display order: the definition's own, plus `name`, `slug`
     * and `parentId` (shown while creating).
     */
    fields: string[];
    /** Titled by `{pluginId}.containers.{entity}.settings.{category}.sections.{id}.title`. */
    id: string;
  }[];
}

/** A content container the AdminCP lists in the plugin's sidebar group. */
export interface ContentContainerFrontendRegistration {
  /** The same definition the plugin registers on its API. */
  definition: AnyContentContainerDefinition;
  /**
   * Replaces the generated control of a field in the create and edit form, by
   * the field's name. Set it in `admin/content`, which loads with the screen.
   * `props.label` is absent in the `settings` dialog, whose row shows the
   * label, the description and the error itself: render only the control there.
   */
  fields?: Record<
    string,
    { component: (props: ItemAutoFormComponentProps) => React.ReactNode }
  >;
  /** Sidebar icon. */
  icon?: React.ReactNode;
  /**
   * Opens the create and edit form as a settings dialog, with a searchable
   * sidebar of these categories, instead of a side sheet. Use it once the
   * container has too many fields for one short list. A field shown by a
   * switch (`visibleWhen` with `equals: true`) nests under that switch by
   * itself; any other field left out ends up in the last section. Row
   * descriptions come from `{pluginId}.containers.{entity}.descriptions.{field}`.
   * Set it in `admin/content`, like `fields`.
   */
  settings?: ContentContainerSettingsCategory[];
}

/**
 * A plugin's AdminCP sidebar group - its content types, containers and extra
 * links - plus the widgets it offers on the AdminCP dashboard. A plugin exports
 * it as `adminNav` from its `admin/nav` module; the VitNode Vite plugin
 * discovers that export and lists it in the app's generated
 * `src/generated/admin-nav.gen.ts`, which the AdminCP shell loads. Browser-safe.
 *
 * @example
 * ```tsx
 * // src/admin/nav.tsx
 * export const adminNav = {
 *   pluginId: manifest.id,
 *   contentTypes: [{ definition: blogPostContentType, icon: <NotebookPenIcon /> }],
 * } satisfies AdminNavPluginSource;
 * ```
 */
export interface AdminNavPluginSource {
  admin?: {
    dashboard?: {
      /**
       * Widgets this plugin offers on the AdminCP dashboard. Their strings
       * live under `{pluginId}.admin.dashboard.widgets` in the plugin's
       * frontend messages.
       */
      widgets?: AdminDashboardWidget[];
    };
    /** Extra links in the plugin's sidebar group. */
    nav?: AdminNavDeclaration[];
  };
  containers?: ContentContainerFrontendRegistration[];
  contentTypes?: AdminNavContentType[];
  pluginId: string;
}

export type {
  AdminDashboardWidgetRows,
  AdminDashboardWidgetSettings,
  AdminDashboardWidgetSpan,
} from "@vitnode/api/lib/dashboard-widgets";

export interface AdminDashboardWidgetProps {
  /** This instance's saved settings; `{}` until the admin changes any. */
  settings: AdminDashboardWidgetSettings;
  /** The instance id, unique on the board even when the widget allows several copies. */
  widgetId: string;
}

/**
 * A widget a plugin offers on the AdminCP dashboard. Admins add, remove,
 * resize and reorder widgets themselves; the layout is saved per admin.
 *
 * Its title comes from `{pluginId}.admin.dashboard.widgets.{id}.title` and its
 * optional description from `...{id}.desc` in the plugin's frontend messages.
 */
export interface AdminDashboardWidget {
  /** Lets an admin place more than one copy, each with its own settings. */
  allowMultiple?: boolean;
  /**
   * Groups the widget in the "add widget" panel, titled by
   * `{pluginId}.admin.dashboard.widgets.categories.{category}` (the raw value
   * when that key is missing). Defaults to a group named after the plugin.
   */
  category?: string;
  /** Renders the widget's body. */
  component: React.ComponentType<AdminDashboardWidgetProps>;
  /**
   * Placed automatically, at the end of the board, for admins who have never
   * seen this widget. Admins who removed it keep it removed.
   */
  defaultEnabled?: boolean;
  /** Height when first placed. Defaults to `1`. */
  defaultRows?: AdminDashboardWidgetRows;
  /** Initial width in thirds. Medium widgets can share a fresh board equally. Defaults to `minSpan`. */
  defaultSpan?: AdminDashboardWidgetSpan;
  /**
   * Renders the body edge to edge inside the widget's panel, without its
   * padding, for lists whose rows draw their own dividers. Defaults to `false`.
   */
  flush?: boolean;
  icon?: React.ReactNode;
  /** Unique within the plugin; the board namespaces it as `{pluginId}:{id}`. */
  id: string;
  /** Minimum width. Values 1, 2 and 3 allow a quarter, two thirds and full width respectively. Defaults to `1`. */
  minSpan?: AdminDashboardWidgetSpan;
  /**
   * Hides the widget from admins without this admin permission - a reference
   * from `defineStaffPermissions`, checked against the plugin that declares it.
   */
  permission?: AdminStaffPermissionRef;
  /** A form for this instance's `settings`, shown when the admin edits the widget. */
  settingsComponent?: React.ComponentType<AdminDashboardWidgetProps>;
}

/** Props of a custom AdminCP list cell, registered through {@link contentTypeAdmin}. */
export interface ContentCellProps<
  TDefinition extends AnyContentTypeDefinition = AnyContentTypeDefinition,
> {
  /** The record the row shows, as the admin list returns it. */
  row: ContentSelect<TDefinition>;
}

/** What a custom create/edit form layout is told about the form it wraps. */
export interface ContentFormLayoutProps {
  contentTypeId: string;
  /** The record being edited; `undefined` while creating. */
  itemId?: ContentId;
  mode: "create" | "edit";
  pluginId: string;
  /** Whether the content type has the draft/published lifecycle. */
  publication: boolean;
  singular: string;
  /** The record's resolved title while editing, for headings. */
  title?: string;
}

/**
 * A component that replaces the generated create/edit page around a content
 * type's form. It changes presentation only: the fields, validation and saving
 * stay the Content Engine's.
 */
export type ContentFormLayout = (
  props: ContentFormLayoutProps,
) => React.ReactNode;

/** Custom form layouts for a content type's AdminCP create and edit pages. */
export interface ContentTypeFormsRegistration {
  /** The create page's layout, overriding `layout`. */
  create?: { layout?: ContentFormLayout };
  /** The edit page's layout, overriding `layout`. */
  edit?: { layout?: ContentFormLayout };
  /** Used by both create and edit unless one of them overrides it. */
  layout?: ContentFormLayout;
}

/** The layout for one action, or `undefined` for the generated one. */
export const resolveContentFormLayout = (
  forms: ContentTypeFormsRegistration | undefined,
  mode: "create" | "edit",
): ContentFormLayout | undefined =>
  forms?.[mode]?.layout ?? forms?.layout ?? undefined;

/**
 * A content type registration once its definition generic has been erased, so
 * one plugin can list content types with different field maps in one array.
 */
export interface ContentTypeFrontendRegistration {
  columns?: Record<
    string,
    { cell: (props: ContentCellProps) => React.ReactNode }
  >;
  definition: AnyContentTypeDefinition;
  fields?: Record<
    string,
    {
      component: (props: ItemAutoFormComponentProps) => React.ReactNode;
      skeleton?: ContentFormSkeletonControl;
    }
  >;
  /** Custom create/edit form layouts. Presentation only - see `forms`. */
  forms?: ContentTypeFormsRegistration;
  icon?: React.ReactNode;
}

/**
 * A plugin's Content Engine AdminCP screens: custom cells, fields and form
 * layouts per content type. A plugin exports it as `adminContent` from its
 * `admin/content` module; the VitNode Vite plugin lists it in the app's
 * generated `src/generated/content-registry.gen.ts`, which the app loads lazily before an
 * `/admin/content` route runs. Browser-safe, but heavy - it carries editor code.
 */
export interface ContentFrontendPluginSource {
  containers?: ContentContainerFrontendRegistration[];
  contentTypes?: ContentTypeFrontendRegistration[];
  pluginId: string;
}

interface TypedContentTypeRegistration<
  TDefinition extends AnyContentTypeDefinition,
> {
  /** Replace the generated DataTable cell for a column. */
  columns?: Partial<
    Record<
      ContentSystemField | (keyof TDefinition["fields"] & string),
      { cell: (props: ContentCellProps<TDefinition>) => React.ReactNode }
    >
  >;
  /** The content type definition the plugin also registers on its API. */
  definition: TDefinition;
  /** Replace the generated AutoForm component for a field. */
  fields?: Partial<
    Record<
      keyof TDefinition["fields"] & string,
      {
        component: (props: ItemAutoFormComponentProps) => React.ReactNode;
        /** The loading placeholder shown while the form loads. */
        skeleton?: ContentFormSkeletonControl;
      }
    >
  >;

  /** Custom create/edit form layouts. Presentation only. */
  forms?: ContentTypeFormsRegistration;
  /** Sidebar icon. Defaults to a generic document icon. */
  icon?: React.ReactNode;
}

/**
 * Registers a content type's AdminCP customizations - list cells, form fields,
 * form layouts and the sidebar icon - in a plugin's `adminContent`
 * ({@link ContentFrontendPluginSource}).
 *
 * It only exists for type checking: `columns` and `fields` are keyed by the
 * definition's own field names, and the result is widened so content types with
 * different fields fit in one array. Everything else about the admin screens
 * comes from the definition itself.
 *
 * @example
 * ```tsx
 * // src/admin/content.tsx
 * import type { ContentFrontendPluginSource } from "@vitnode/core/lib/plugin";
 *
 * import { contentTypeAdmin } from "@vitnode/core/lib/plugin";
 *
 * export const adminContent = {
 *   pluginId: manifest.id,
 *   contentTypes: [
 *     contentTypeAdmin({
 *       definition: blogCategoryContentType,
 *       fields: { color: { component: CategoryColorField } },
 *       columns: { color: { cell: CategoryColorCell } },
 *     }),
 *   ],
 * } satisfies ContentFrontendPluginSource;
 * ```
 */
export function contentTypeAdmin<TDefinition extends AnyContentTypeDefinition>(
  registration: TypedContentTypeRegistration<TDefinition>,
): ContentTypeFrontendRegistration {
  return registration as ContentTypeFrontendRegistration;
}

/**
 * A plugin's frontend half, as {@link buildPlugin} returns it and an app's
 * `buildConfig({ plugins })` receives it.
 */
export interface BuildPluginReturn<P extends string = string> {
  /** Registered once by the web host, in plugin order. */
  editorContributions?: readonly EditorContribution[];
  /** What the plugin adds to the AdminCP. */
  admin?: {
    dashboard?: {
      /**
       * Widgets this plugin offers for the AdminCP dashboard, for hosts that
       * build the AdminCP from the config. A TanStack Start app reads them
       * from the plugin's `adminNav` instead ({@link AdminNavPluginSource}).
       */
      widgets?: AdminDashboardWidget[];
    };
    /**
     * Extra links in the plugin's sidebar group, for hosts that build the
     * navigation from the config. Usually declared on `adminNav` instead.
     */
    nav?: AdminNavDeclaration[];
  };
  linkProviders?: readonly EditorLinkProvider[];
  /** Content containers listed in the plugin's sidebar group. */
  containers?: ContentContainerFrontendRegistration[];
  /**
   * Content types listed in the plugin's sidebar group, for hosts that build
   * the AdminCP navigation from the config itself. A TanStack Start app reads
   * them from the plugin's `admin/nav` and `admin/content` modules instead - see
   * {@link AdminNavPluginSource} and {@link ContentFrontendPluginSource}.
   */
  contentTypes?: ContentTypeFrontendRegistration[];
  /**
   * Every locale file this plugin ships, as literal `*.json` specifiers an
   * app's bundler can resolve - `{ en: "@acme/blog/locales/en.json" }`.
   *
   * An app's translations are loaded from this. `messages` below is the
   * plugin's own barrel, whose `import("./en.json")` is relative to the
   * plugin's build output, which no host bundler can follow.
   */
  localeFiles?: LocaleFilesMap;
  /** The plugin's generated manifest (`src/manifest.gen.ts`). */
  manifest?: PluginManifest<P>;
  /**
   * Lazy loaders for the plugin's frontend messages, keyed by locale code -
   * usually the plugin's `src/locales` barrel. Deep-merged into the app's
   * messages as they are, so each file nests its keys under the plugin id
   * itself. Bundled apps load `localeFiles` instead.
   */
  messages?: LocaleMessagesMap;
  /**
   * Navigation items administrators can pick in AdminCP → System →
   * Navigation, and the action items shown in the header on every public
   * page. Declare each item with `defineNavItem`.
   *
   * @example
   * ```ts
   * navigation: {
   *   items: [forumsNavItem, messagesNavItem],
   *   headerActions: [messagesNavItem],
   * },
   * ```
   */
  navigation?: PluginNavigation;
  /** The plugin's npm package name, taken from `manifest.id`. */
  pluginId: P;
  /**
   * What the plugin adds to member profiles: items in the "…" menu
   * (`defineProfileMenuItem`), tabs after **Timeline** (`defineProfileTab`),
   * and blocks beside the name, above the timeline or in the profile card
   * (`defineProfileSlot`).
   *
   * @example
   * ```ts
   * profile: {
   *   menuItems: [reportMemberItem],
   *   tabs: [reviewsTab],
   *   sidebar: [ratingSlot],
   *   title: [writeReviewSlot],
   * },
   * ```
   */
  profile?: PluginProfile;

  /** The plugin's pages, mounted into the app's router. */
  routes?: PluginRoutes;
}

/** What {@link buildPlugin} accepts: everything it returns except `pluginId`, with `manifest` required. */
export type BuildPluginOptions<P extends string> = Omit<
  BuildPluginReturn<P>,
  "manifest" | "pluginId"
> & {
  manifest: PluginManifest<P>;
};

/**
 * Declares a plugin's frontend half: its pages and translations. Its API half is declared separately with `buildApiPlugin` from
 * `@vitnode/api/lib/plugin`; both take the same generated manifest, whose
 * `id` (the package name) is the plugin id every registration is keyed by.
 *
 * Browser-safe: it is imported by the app's frontend config, so keep server-only
 * code out of everything it references.
 *
 * @throws When `manifest` is malformed (an invalid icon name or update source
 * URL), `navigation` lists an item twice or a header action that is not
 * one of its action items, or `profile` lists an id twice or a tab id that is
 * not lowercase letters, digits and dashes.
 *
 * @example
 * ```ts
 * // src/config.tsx - registered in the app's `buildConfig({ plugins: [blogPlugin()] })`
 * import { buildPlugin } from "@vitnode/core/lib/plugin";
 *
 * import messages from "./locales";
 * import { manifest } from "./manifest.gen";
 * import { routes } from "./routes";
 *
 * export const blogPlugin = () =>
 *   buildPlugin({
 *     manifest,
 *     localeFiles: { en: "@vitnode/blog/locales/en.json" },
 *     messages,
 *     routes,
 *   });
 * ```
 */
export function buildPlugin<const P extends string>({
  manifest,
  ...props
}: BuildPluginOptions<P>): BuildPluginReturn<P> {
  assertPluginManifest(manifest.id, manifest, "buildPlugin()");
  assertPluginNavigation(manifest.id, props.navigation);
  assertPluginProfile(manifest.id, props.profile);

  return { ...props, manifest, pluginId: manifest.id };
}
