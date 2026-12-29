import {
  ArrowsClockwiseIcon,
  GearIcon,
  NotePencilIcon,
  SparkleIcon,
  UsersIcon,
} from "@phosphor-icons/react/ssr";
import { coreStaffPermissions } from "@vitnode/api/lib/core-staff-permissions";

import type { AdminDashboardWidget } from "@/lib/plugin";

import { AiUsageWidget } from "@/views/admin/views/core/dashboard/widgets/ai-usage/ai-usage-widget";
import { BackgroundJobsWidget } from "@/views/admin/views/core/dashboard/widgets/background-jobs/background-jobs-widget";
import { NewMembersWidget } from "@/views/admin/views/core/dashboard/widgets/new-members/new-members-widget";
import { NotesWidget } from "@/views/admin/views/core/dashboard/widgets/notes/notes-widget";
import { SystemUpdatesWidget } from "@/views/admin/views/core/dashboard/widgets/system-updates/system-updates-widget";

export const coreDashboardBrowserWidgets: AdminDashboardWidget[] = [
  {
    id: "system-updates",
    component: SystemUpdatesWidget,
    icon: <ArrowsClockwiseIcon aria-hidden />,
    defaultSpan: 2,
    defaultRows: 1,
    defaultEnabled: true,
    permission: coreStaffPermissions.admin.plugins.canView,
  },
  {
    id: "new-members",
    component: NewMembersWidget,
    icon: <UsersIcon aria-hidden weight="duotone" />,
    defaultSpan: 2,
    defaultRows: 2,
    defaultEnabled: true,
    permission: coreStaffPermissions.admin.users.canView,
  },
  {
    id: "ai-usage",
    component: AiUsageWidget,
    icon: <SparkleIcon aria-hidden weight="duotone" />,
    defaultSpan: 2,
    defaultRows: 2,
    defaultEnabled: true,
    flush: true,
    permission: coreStaffPermissions.admin.ai.canView,
  },
  {
    id: "background-jobs",
    component: BackgroundJobsWidget,
    icon: <GearIcon aria-hidden weight="duotone" />,
    defaultSpan: 2,
    defaultRows: 2,
    defaultEnabled: true,
    permission: coreStaffPermissions.admin.cron.canView,
  },
  {
    id: "notes",
    allowMultiple: true,
    component: NotesWidget,
    icon: <NotePencilIcon aria-hidden weight="duotone" />,
    defaultSpan: 2,
    defaultRows: 2,
    defaultEnabled: true,
  },
];
