import type {
  PermissionsStaffArgs,
  StaffPermissionSet,
} from "@vitnode/api/lib/permission-staff";

import {
  AddressBookIcon,
  BellIcon,
  ChartLineUpIcon,
  FileTextIcon,
  FlagIcon,
  FolderIcon,
  FunnelIcon,
  GearSixIcon,
  HardDrivesIcon,
  IdentificationCardIcon,
  KeyIcon,
  LayoutIcon,
  LightningIcon,
  ListChecksIcon,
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
import { coreStaffPermissions } from "@vitnode/api/lib/core-staff-permissions";
import { hasStaffPermission } from "@vitnode/api/lib/staff-permission";
import { staffPermissionArgs } from "@vitnode/api/lib/staff-permissions";

import type { AdminDashboardWidget } from "@/lib/plugin";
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
}

export interface NavAdminParent {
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
  href: string;
  /** Shown beside the link in the sidebar and search. */
  icon?: React.ReactNode;
  isOpenInNewTab?: boolean;
  permission?: PermissionsStaffArgs;
  title: AdminNavTitle;
}

/** A top-level declaration, which may carry an icon and sub-items. */
export interface AdminNavItemDeclaration extends AdminNavSubItemDeclaration {
  items?: AdminNavSubItemDeclaration[];
}

export type AdminNavConfig = Pick<VitNodeConfig, "plugins">;

/** One sidebar heading and everything declared under it. */
export interface AdminNavGroupDeclaration {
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
  permission: PermissionsStaffArgs | undefined,
  set: StaffPermissionSet,
): boolean => !permission || hasStaffPermission(set, permission);

export const filterNavItems = (
  items: AdminNavItemDeclaration[],
  set: StaffPermissionSet,
  t: AdminNavTranslator,
): AdminNavItem[] => {
  const result: AdminNavItem[] = [];

  for (const item of items) {
    if (!isAllowed(item.permission, set)) continue;

    if (item.items && item.items.length > 0) {
      const visibleSubItems = item.items.filter(subItem =>
        isAllowed(subItem.permission, set),
      );
      if (visibleSubItems.length === 0) continue;

      result.push({
        href: item.href,
        icon: item.icon,
        isOpenInNewTab: item.isOpenInNewTab,
        title: resolveTitle(item.title, t),
        items: visibleSubItems.map(subItem => ({
          href: subItem.href,
          icon: subItem.icon,
          isOpenInNewTab: subItem.isOpenInNewTab,
          title: resolveTitle(subItem.title, t),
        })),
      });
    } else {
      result.push({
        href: item.href,
        icon: item.icon,
        isOpenInNewTab: item.isOpenInNewTab,
        title: resolveTitle(item.title, t),
      });
    }
  }

  return result;
};

const key = (value: string, namespace = "admin.global"): AdminNavTitle => ({
  key: value,
  kind: "key",
  namespace,
});

const { admin } = coreStaffPermissions;

export const ADMIN_PLUGINS_HREF = "/admin/core/system/plugins";

/** Core's own group, before the permission filter. */
const coreNavGroup = (): AdminNavGroupDeclaration => ({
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
  ],
});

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
 * The whole AdminCP navigation as *declarations*: core, then one group per
 * installed plugin, with nothing translated and nothing filtered.
 *
 * The first of the model's two stages, and the split is what lets them run in
 * different places. This one is a pure function of `VitNodeConfig` - it needs no
 * request, no session and no locale - so a host may run it wherever the plugin
 * registry actually lives. In a TanStack Start host that registry is
 * deliberately kept out of the browser bundle (see `vitnode.shell.config.ts`),
 * so a host with plugins to declare runs this where its config is and hands the
 * result to the shell.
 *
 * The second stage - {@link filterNavItems} - is the one that needs an admin and
 * a language, and it is the only one that does.
 */
export const adminNavDeclarations = (
  vitNodeConfig: AdminNavConfig,
): AdminNavGroupDeclaration[] => [
  coreNavGroup(),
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
 * The namespace one title's string is loaded from.
 *
 * Two rules, one per shape of {@link AdminNavTitle}, and both of them are
 * *stated* rather than guessed. A key carries its own namespace, because nothing
 * about the string `@vitnode/blog.admin.nav.reports` says where the namespace
 * ends and the key continues. A content noun does not need to, because its
 * lookup is `contentI18nKeys`' - `{pluginId}.content.{entity}.title` and
 * `.label` - and the branch holding both is exactly what a screen already loads
 * for that content type.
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

/**
 * Every message namespace a set of declarations needs, and not one more.
 *
 * The AdminCP shell mounts one message provider above the whole panel, and that
 * provider has to name every namespace anything it renders reads from -
 * `core.global` and `admin.global` for the chrome, plus whatever the navigation
 * itself resolves. Before Stage 12 wired plugin navigation in, the second half
 * was empty and the question did not arise; a sidebar with a plugin group in it
 * that loads only the shell's two namespaces renders that group's headings as
 * dotted identifiers.
 *
 * The alternative - load every plugin's whole message tree - is what the
 * namespace mechanism exists to avoid: the merged catalogue holds every screen's
 * copy for every plugin, and shipping all of it to draw a list of links is a
 * screen's worth of strings per screen nobody is looking at. So this walks the
 * declarations and asks each title where *its* string is, which is the smallest
 * set that renders them.
 *
 * De-duplicated and sorted by `normalizeNamespaceList`, the same normalisation a
 * plugin route's namespaces go through, so two callers with the same navigation
 * ask for one cache entry rather than two holding identical bytes.
 *
 * Note the budget: `MAX_NAMESPACES` caps a single request at 16, and the shell
 * and the navigation screen add their own few. Three plugins with a handful of
 * content types each already pass it, so the list is coarsened to fit - a
 * plugin's whole `content` subtree, then its root - rather than refused.
 */
/** What the shell (`core.global`, `admin.global`) and a screen leave over. */
const ADMIN_NAV_NAMESPACE_BUDGET = MAX_NAMESPACES - 4;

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
 * The navigation a shell is handed: what to render, and what to render it with.
 *
 * One value rather than two arguments that have to agree. The declarations and
 * the namespaces are derived from the same walk, so a host cannot pass a sidebar
 * with a plugin group in it and forget the strings that group needs - which is a
 * failure that shows up as a working panel full of dotted identifiers rather
 * than as an error.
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
 * Declarations and their namespaces, from configured plugins.
 *
 * Stage one of the model, packaged for a host: pure, config-only, no admin and
 * no language, so it runs wherever a host's plugin data actually lives - which
 * in a TanStack Start application is a generated browser-safe projection rather
 * than the full plugin registry. See `AdminNavPluginSource` in `lib/plugin`.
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
 * Declarations plus an admin plus a language, as the navigation to render.
 *
 * Groups with nothing visible in them are dropped rather than rendered empty - a
 * plugin whose every screen this admin lacks permission for should not leave a
 * heading behind.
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
      id: group.id,
      items: filterNavItems(group.items, permissions, t),
      title: resolveTitle(group.title, t),
    }))
    .filter(group => group.items.length > 0);

/**
 * The whole AdminCP navigation, both stages, for a caller that has the config to
 * hand.
 *
 * What a host calls when its plugin registry is reachable from wherever the
 * sidebar is built. A host that has to split the two stages calls them
 * separately instead.
 */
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
