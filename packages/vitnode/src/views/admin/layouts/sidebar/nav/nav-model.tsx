import type { AnalyticsReportId } from "@vitnode/api/lib/analytics/contract";
import type {
  PermissionsStaffArgs,
  StaffPermissionSet,
} from "@vitnode/api/lib/permission-staff";

import {
  AddressBookIcon,
  BellIcon,
  CalendarCheckIcon,
  ChartLineUpIcon,
  FileTextIcon,
  FlagIcon,
  FolderIcon,
  FunnelIcon,
  GaugeIcon,
  GavelIcon,
  GearSixIcon,
  HardDrivesIcon,
  IdentificationCardIcon,
  KeyIcon,
  LayoutIcon,
  LightningIcon,
  ListChecksIcon,
  NewspaperIcon,
  PuzzlePieceIcon,
  ScalesIcon,
  ShieldCheckIcon,
  ShieldStarIcon,
  SmileyIcon,
  SparkleIcon,
  SquaresFourIcon,
  StackIcon,
  TagIcon,
  TreeStructureIcon,
  UsersIcon,
  UsersThreeIcon,
  WarningIcon,
} from "@phosphor-icons/react/ssr";
import {
  contentContainerAdminHref,
  contentContainerNamespace,
  contentContainerNouns,
} from "@vitnode/api/content/admin/containers";
import {
  contentEntityKey,
  type ContentLabelTranslator,
  contentNouns,
} from "@vitnode/api/content/admin/labels";
import { CONTENT_PERMISSIONS } from "@vitnode/api/content/const";
import { contentAdminHref } from "@vitnode/api/content/registry";
import { analyticsReportPath } from "@vitnode/api/lib/analytics/identity";
import { coreStaffPermissions } from "@vitnode/api/lib/core-staff-permissions";
import { hasStaffPermission } from "@vitnode/api/lib/staff-permission";
import { staffPermissionArgs } from "@vitnode/api/lib/staff-permissions";

import type {
  AdminAnalyticsContentType,
  AdminDashboardWidget,
} from "@/lib/plugin";
import type { VitNodeConfig } from "@/vitnode.config";

import { fitNamespaceList, MAX_NAMESPACES } from "@/routing";

/** A resolved sub-item, as the sidebar and the search index read it. */
export interface AdminNavSubItem {
  href: string;
  /** Shown beside the link in the sidebar and search. */
  icon?: React.ReactNode;
  isOpenInNewTab?: boolean;
  title: string;
}

/** A resolved top-level item, with whatever sub-items survived the filter. */
export interface AdminNavItem extends AdminNavSubItem {
  items?: AdminNavSubItem[];
  /**
   * Search params the link or its children carry over from a sibling page,
   * such as the date range every analytics report shares.
   */
  keepSearch?: readonly string[];
}

export interface NavAdminParent {
  /** Where the group's own breadcrumb leads. Defaults to `/admin/{id}`. */
  href?: string;
  /** Unique in the navigation. A plugin's group uses the plugin id. */
  id: string;
  items: AdminNavItem[];
  title: string;
}

export type AdminNavTranslator = ContentLabelTranslator;

export type AdminNavTitle =
  | { contentTypeId: string; kind: "content"; pluginId: string }
  | { definitionId: string; kind: "container"; pluginId: string }
  | {
      key: string;
      kind: "key";

      namespace: string;
    };

/** A sub-item as declared: a destination, a permission, an un-translated title. */
export interface AdminNavSubItemDeclaration {
  /** Optional messages for the AdminCP search palette, within the title namespace. */
  searchNamespace?: string;
  /** Hides the entry from admins who hold none of these. */
  anyPermission?: PermissionsStaffArgs[];
  href: string;
  /** Shown beside the link in the sidebar and search. */
  icon?: React.ReactNode;
  isOpenInNewTab?: boolean;
  /** Hides the entry from admins who do not hold it, or all of a list. */
  permission?: PermissionsStaffArgs | PermissionsStaffArgs[];
  title: AdminNavTitle;
}

/** A top-level declaration, which may carry an icon and sub-items. */
export interface AdminNavItemDeclaration extends AdminNavSubItemDeclaration {
  items?: AdminNavSubItemDeclaration[];
  /** See {@link AdminNavItem.keepSearch}. */
  keepSearch?: readonly string[];
}

export type AdminNavConfig = Pick<VitNodeConfig, "plugins">;

/** One sidebar heading and everything declared under it. */
export interface AdminNavGroupDeclaration {
  /** Where the group's own breadcrumb leads. Defaults to `/admin/{id}`. */
  href?: string;
  /** Unique in the navigation. A plugin's group uses the plugin id. */
  id: string;
  items: AdminNavItemDeclaration[];
  title: AdminNavTitle;
}

/** One un-translated title, resolved. */
const resolveTitle = (title: AdminNavTitle, t: AdminNavTranslator): string => {
  if (title.kind === "key") return t(title.key);
  if (title.kind === "container") {
    return contentContainerNouns({ id: title.definitionId }, title.pluginId, t)
      .title;
  }

  // The same resolution the screen's own heading uses, so the sidebar and the
  // page it opens cannot disagree about what the records are called.
  return contentNouns({ id: title.contentTypeId }, title.pluginId, t).title;
};

const isAllowed = (
  { anyPermission, permission }: AdminNavSubItemDeclaration,
  set: StaffPermissionSet,
): boolean =>
  [permission ?? []].flat().every(args => hasStaffPermission(set, args)) &&
  (!anyPermission || anyPermission.some(args => hasStaffPermission(set, args)));

const resolveSubItem = (
  { href, icon, isOpenInNewTab, title }: AdminNavSubItemDeclaration,
  t: AdminNavTranslator,
): AdminNavSubItem => ({
  href,
  icon,
  isOpenInNewTab,
  title: resolveTitle(title, t),
});

export const filterNavItems = (
  items: AdminNavItemDeclaration[],
  set: StaffPermissionSet,
  t: AdminNavTranslator,
): AdminNavItem[] =>
  items.flatMap(item => {
    if (!isAllowed(item, set)) return [];
    const resolved = {
      ...resolveSubItem(item, t),
      ...(item.keepSearch ? { keepSearch: item.keepSearch } : {}),
    };
    if (!item.items?.length) return [resolved];

    const visible = item.items.filter(subItem => isAllowed(subItem, set));
    if (visible.length === 0) return [];

    return [
      {
        ...resolved,
        items: visible.map(subItem => resolveSubItem(subItem, t)),
      },
    ];
  });

const key = (value: string, namespace = "admin.global"): AdminNavTitle => ({
  key: value,
  kind: "key",
  namespace,
});

const { admin } = coreStaffPermissions;

export const ADMIN_PLUGINS_HREF = "/admin/core/system/plugins";

export const ADMIN_ANALYTICS_HREF = "/admin/core/analytics";

/** What the reports share, so moving between them keeps the period. */
export const ANALYTICS_SHARED_SEARCH = [
  "range",
  "from",
  "to",
  "compare",
  "grain",
] as const;

/** Core's own group, before the permission filter. */
const coreNavGroup = (
  plugins: VitNodeConfig["plugins"],
): AdminNavGroupDeclaration => ({
  id: "core",
  title: key("admin.global.nav.core"),
  items: [
    {
      href: "/admin/core/",
      icon: <SquaresFourIcon aria-hidden weight="duotone" />,
      title: key("admin.global.nav.dashboard"),
    },
    {
      href: "/admin/core/system",
      title: key("admin.global.nav.system.title"),
      icon: <HardDrivesIcon aria-hidden weight="duotone" />,
      items: [
        {
          title: key("admin.global.nav.system.general"),
          icon: <GearSixIcon aria-hidden weight="duotone" />,
          href: "/admin/core/system/general",
          permission: staffPermissionArgs(admin.site_settings.canManage),
        },
        {
          title: key("admin.global.nav.system.navigation"),
          icon: <LayoutIcon aria-hidden weight="duotone" />,
          href: "/admin/core/system/navigation",
          permission: staffPermissionArgs(admin.site_navigation.canManage),
        },
        {
          title: key("admin.global.nav.system.plugins"),
          icon: <PuzzlePieceIcon aria-hidden weight="duotone" />,
          href: ADMIN_PLUGINS_HREF,
          permission: staffPermissionArgs(admin.plugins.canView),
        },
        {
          title: key("admin.global.nav.system.files"),
          icon: <FolderIcon aria-hidden weight="duotone" />,
          href: "/admin/core/system/files",
          permission: staffPermissionArgs(admin.files.canView),
        },
        {
          title: key("admin.global.nav.system.legal"),
          icon: <ScalesIcon aria-hidden weight="duotone" />,
          href: "/admin/core/system/legal",
          permission: staffPermissionArgs(admin.legal.canView),
        },
      ],
    },
    {
      href: "/admin/core/users",
      title: key("admin.global.nav.users.title"),
      icon: <UsersIcon aria-hidden weight="duotone" />,
      items: [
        {
          title: key("admin.global.nav.users.list"),
          icon: <AddressBookIcon aria-hidden weight="duotone" />,
          href: "/admin/core/users",
          permission: staffPermissionArgs(admin.users.canView),
        },
        {
          title: key("admin.global.nav.users.roles"),
          icon: <KeyIcon aria-hidden weight="duotone" />,
          href: "/admin/core/users/roles",
          permission: staffPermissionArgs(admin.roles.canView),
        },
        {
          title: key("admin.global.nav.users.profile_fields"),
          icon: <IdentificationCardIcon aria-hidden weight="duotone" />,
          href: "/admin/core/users/profile-fields",
          permission: staffPermissionArgs(admin.profile_fields.canView),
        },
        {
          title: key("admin.global.nav.users.reactions"),
          icon: <SmileyIcon aria-hidden weight="duotone" />,
          href: "/admin/core/users/reactions",
          permission: staffPermissionArgs(admin.reactions.canView),
        },
        {
          title: key("admin.global.nav.users.notifications"),
          icon: <BellIcon aria-hidden weight="duotone" />,
          href: "/admin/core/users/notifications",
          permission: staffPermissionArgs(admin.notifications.canView),
        },
      ],
    },
    {
      href: "/admin/core/staff",
      title: key("admin.global.nav.staff.title"),
      icon: <ShieldStarIcon aria-hidden weight="duotone" />,
      items: [
        {
          title: key("admin.global.nav.staff.moderators"),
          icon: <ShieldCheckIcon aria-hidden weight="duotone" />,
          href: "/admin/core/staff/moderators",
          permission: staffPermissionArgs(admin.staff_moderators.canView),
        },
        {
          title: key("admin.global.nav.staff.admins"),
          icon: <ShieldStarIcon aria-hidden weight="duotone" />,
          href: "/admin/core/staff/admins",
          permission: staffPermissionArgs(admin.staff_admins.canView),
        },
      ],
    },
    {
      href: "/admin/core/content",
      title: key("admin.global.nav.content.title"),
      icon: <StackIcon aria-hidden weight="duotone" />,
      items: [
        {
          title: key("admin.global.nav.content.tags"),
          icon: <TagIcon aria-hidden weight="duotone" />,
          href: "/admin/core/content/tags",
          permission: staffPermissionArgs(admin.tags.canView),
        },
      ],
    },
    {
      href: "/admin/core/moderation",
      title: key("admin.global.nav.moderation.title"),
      icon: <FlagIcon aria-hidden weight="duotone" />,
      items: [
        {
          title: key("admin.global.nav.moderation.report_reasons"),
          icon: <ListChecksIcon aria-hidden />,
          href: "/admin/core/moderation/report-reasons",
          permission: staffPermissionArgs(admin.report_reasons.canView),
        },
        {
          title: key("admin.global.nav.moderation.warnings"),
          icon: <WarningIcon aria-hidden weight="duotone" />,
          href: "/admin/core/moderation/warnings",
          permission: staffPermissionArgs(admin.warning_settings.canView),
        },
        {
          title: key("admin.global.nav.moderation.word_filter"),
          icon: <FunnelIcon aria-hidden weight="duotone" />,
          href: "/admin/core/moderation/word-filter",
          permission: staffPermissionArgs(admin.word_filters.canView),
        },
      ],
    },
    {
      href: "/admin/core/ai",
      title: key("admin.global.nav.ai.title"),
      icon: <SparkleIcon aria-hidden weight="duotone" />,
      items: [
        {
          title: key("admin.global.nav.ai.overview"),
          icon: <ChartLineUpIcon aria-hidden />,
          href: "/admin/core/ai",
          permission: staffPermissionArgs(admin.ai.canView),
        },
        {
          title: key("admin.global.nav.ai.actions"),
          icon: <LightningIcon aria-hidden weight="duotone" />,
          href: "/admin/core/ai/actions",
          permission: staffPermissionArgs(admin.ai.canView),
        },
      ],
    },
    analyticsNavItem(plugins),
  ],
});

/**
 * The Advanced Analytics submenu: core's reports, and the ones plugins declare
 * through `adminNav.analytics`. Content and a plugin's report need the AdminCP
 * `can_view` of a content type they count, as the API requires.
 */
const analyticsNavItem = (
  plugins: VitNodeConfig["plugins"],
): AdminNavItemDeclaration => {
  const viewOf = (
    pluginId: string,
    { permissionModule }: AdminAnalyticsContentType,
  ): PermissionsStaffArgs => ({
    module: permissionModule,
    permission: CONTENT_PERMISSIONS.view,
    plugin: pluginId,
  });
  const counted = plugins.flatMap(({ analytics, pluginId }) =>
    (analytics?.contentTypes ?? []).map(type => viewOf(pluginId, type)),
  );
  const item = (
    report: AnalyticsReportId,
    icon: React.ReactNode,
    options: Partial<AdminNavSubItemDeclaration> = {},
  ): AdminNavSubItemDeclaration => ({
    href: `${ADMIN_ANALYTICS_HREF}/${report}`,
    icon,
    title: key(`admin.global.nav.analytics.${report}`),
    ...options,
  });

  return {
    href: ADMIN_ANALYTICS_HREF,
    icon: <ChartLineUpIcon aria-hidden />,
    keepSearch: ANALYTICS_SHARED_SEARCH,
    permission: staffPermissionArgs(admin.analytics.canView),
    title: key("admin.global.nav.analytics.title"),
    items: [
      item("overview", <GaugeIcon aria-hidden weight="duotone" />),
      item("members", <UsersThreeIcon aria-hidden weight="duotone" />),
      item("retention", <CalendarCheckIcon aria-hidden weight="duotone" />),
      ...(counted.length > 0
        ? [
            item("content", <NewspaperIcon aria-hidden weight="duotone" />, {
              anyPermission: counted,
            }),
          ]
        : []),
      ...plugins.flatMap(({ analytics, pluginId }) =>
        (analytics?.reports ?? []).map(report => {
          const name = `${pluginId}.analytics.${report.id}.nav`;
          return item(analyticsReportPath(pluginId, report), report.icon, {
            permission: [
              ...(report.contentTypes ?? []).map(type =>
                viewOf(pluginId, type),
              ),
              ...(report.permission
                ? [staffPermissionArgs(report.permission)]
                : []),
            ],
            title: key(`${name}.title`, name),
            searchNamespace: name,
          });
        }),
      ),
      item("moderation", <GavelIcon aria-hidden weight="duotone" />, {
        permission: staffPermissionArgs(admin.analytics.canViewModeration),
      }),
    ],
  };
};

const contentNavItems = (
  plugin: VitNodeConfig["plugins"][number],
): AdminNavItemDeclaration[] =>
  (plugin.contentTypes ?? [])
    .filter(({ definition }) => definition.admin.navigation.enabled)
    .map(({ definition, icon }) => ({
      href: contentAdminHref(definition),
      icon: icon ?? <FileTextIcon aria-hidden weight="duotone" />,
      permission: {
        module: definition.permissionModule,
        permission: CONTENT_PERMISSIONS.view,
        plugin: plugin.pluginId,
      },
      title: {
        contentTypeId: definition.id,
        kind: "content" as const,
        pluginId: plugin.pluginId,
      },
    }));

const containerNavItems = (
  plugin: VitNodeConfig["plugins"][number],
): AdminNavItemDeclaration[] =>
  (plugin.containers ?? [])
    .filter(({ definition }) => definition.admin.navigation.enabled)
    .map(({ definition, icon }) => ({
      href: contentContainerAdminHref(definition),
      icon: icon ?? <TreeStructureIcon aria-hidden weight="duotone" />,
      permission: {
        module: definition.admin.permissionModule,
        permission: CONTENT_PERMISSIONS.view,
        plugin: plugin.pluginId,
      },
      title: {
        definitionId: definition.id,
        kind: "container" as const,
        pluginId: plugin.pluginId,
      },
    }));

const declaredNavItems = (
  plugin: VitNodeConfig["plugins"][number],
): AdminNavItemDeclaration[] =>
  (plugin.admin?.nav ?? []).map(item => ({
    href: item.href,
    icon: item.icon,
    isOpenInNewTab: item.isOpenInNewTab,
    title: key(
      `${plugin.pluginId}.admin.nav.${item.id}`,
      `${plugin.pluginId}.admin.nav`,
    ),
    permission: item.permission && staffPermissionArgs(item.permission),
    items:
      item.items?.map(subItem => ({
        href: subItem.href,
        icon: subItem.icon,
        isOpenInNewTab: subItem.isOpenInNewTab,
        title: key(
          `${plugin.pluginId}.admin.nav.${item.id}.${subItem.id}`,
          `${plugin.pluginId}.admin.nav`,
        ),
        permission:
          subItem.permission && staffPermissionArgs(subItem.permission),
      })) ?? [],
  }));

/**
 * The whole AdminCP navigation, untranslated and unfiltered: core, then
 * one group per installed plugin.
 *
 * A pure function of `VitNodeConfig`, so a host can run it where its plugin
 * registry lives: a TanStack Start host keeps the registry out of the browser
 * bundle (see `vitnode.shell.config.ts`) and hands the result to the shell.
 * {@link resolveAdminNav} then applies an admin and a language.
 */
export const adminNavDeclarations = (
  vitNodeConfig: AdminNavConfig,
): AdminNavGroupDeclaration[] => [
  coreNavGroup(vitNodeConfig.plugins),
  ...vitNodeConfig.plugins.map(plugin => ({
    id: plugin.pluginId,
    // The namespace is the key itself - a leaf. `pickMessages` copies a leaf as
    // readily as a branch, and asking for `@vitnode/blog` instead would ship
    // every string that plugin has in order to render one heading.
    title: key(`${plugin.pluginId}.title`, `${plugin.pluginId}.title`),
    items: [
      ...contentNavItems(plugin),
      ...containerNavItems(plugin),
      ...declaredNavItems(plugin),
    ],
  })),
];

/**
 * The namespace one title's string is loaded from. A `key` title states its
 * own, since the string alone does not say where the namespace ends.
 */
const titleNamespace = (title: AdminNavTitle): string => {
  if (title.kind === "key") return title.namespace;
  if (title.kind === "container") {
    return contentContainerNamespace(
      { id: title.definitionId },
      title.pluginId,
    );
  }

  return `${title.pluginId}.content.${contentEntityKey(title.contentTypeId)}`;
};

/** What the shell (`core.global`, `admin.global`) and a screen leave over. */
const ADMIN_NAV_NAMESPACE_BUDGET = MAX_NAMESPACES - 4;

/**
 * The message namespaces a set of declarations needs, and no more: loading each
 * plugin's whole message tree would ship every screen's copy to draw a list of
 * links.
 *
 * `MAX_NAMESPACES` caps one request, and a few plugins already pass it, so the
 * list is coarsened to fit - a plugin's whole `content` subtree, then its root.
 */
export const adminNavNamespaces = (
  declarations: readonly AdminNavGroupDeclaration[],
): string[] =>
  fitNamespaceList(
    declarations.flatMap(group => [
      titleNamespace(group.title),
      ...group.items.flatMap(item => [
        titleNamespace(item.title),
        ...(item.items ?? []).map(subItem => titleNamespace(subItem.title)),
      ]),
    ]),
    ADMIN_NAV_NAMESPACE_BUDGET,
  );

/**
 * The navigation a shell is handed, with the namespaces its titles need. One
 * value, so a host cannot pass a plugin group and forget its strings.
 */
export interface AdminNavBundle {
  /** Each plugin's dashboard widgets, in the order of `plugins` (sorted by plugin id in the generated `admin-nav.gen.ts`); plugins with none are left out. */
  dashboardWidgets: AdminNavDashboardWidgets[];
  declarations: AdminNavGroupDeclaration[];
  namespaces: string[];
}

/** One plugin's dashboard widgets, keyed by the plugin that declared them. */
export interface AdminNavDashboardWidgets {
  pluginId: string;
  widgets: AdminDashboardWidget[];
}

/**
 * An {@link AdminNavBundle} from configured plugins: pure and config-only, so it
 * also runs on a browser-safe projection - see `AdminNavPluginSource` in
 * `lib/plugin`.
 */
export const adminNavBundle = (
  vitNodeConfig: AdminNavConfig,
): AdminNavBundle => {
  const declarations = adminNavDeclarations(vitNodeConfig);

  return {
    dashboardWidgets: vitNodeConfig.plugins.flatMap(plugin => {
      const widgets = plugin.admin?.dashboard?.widgets ?? [];

      return widgets.length > 0 ? [{ pluginId: plugin.pluginId, widgets }] : [];
    }),
    declarations,
    namespaces: adminNavNamespaces(declarations),
  };
};

/**
 * Declarations plus an admin and a language, as the navigation to render.
 * Groups with nothing visible in them are dropped.
 */
export const resolveAdminNav = ({
  declarations,
  permissions,
  t,
}: {
  declarations: AdminNavGroupDeclaration[];
  permissions: StaffPermissionSet;
  t: AdminNavTranslator;
}): NavAdminParent[] =>
  declarations
    .map(group => ({
      href: group.href,
      id: group.id,
      items: filterNavItems(group.items, permissions, t),
      title: resolveTitle(group.title, t),
    }))
    .filter(group => group.items.length > 0);

/** {@link resolveAdminNav} for a caller that has the config to hand. */
export const buildAdminNav = ({
  permissions,
  t,
  vitNodeConfig,
}: {
  permissions: StaffPermissionSet;
  t: AdminNavTranslator;
  vitNodeConfig: VitNodeConfig;
}): NavAdminParent[] =>
  resolveAdminNav({
    declarations: adminNavDeclarations(vitNodeConfig),
    permissions,
    t,
  });
