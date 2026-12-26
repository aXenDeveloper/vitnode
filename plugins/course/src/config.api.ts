import {
  buildApiPlugin,
  type ApiPluginContract,
} from "@vitnode/api/lib/plugin";

import { courseHintAction } from "@/api/ai";
import {
  courseChangedEvent,
  courseAuditActions,
  courseGradedNotification,
} from "@/api/event-definitions";
import { mediaModule } from "@/api/media";
import { adminModule } from "@/api/modules/admin/admin.module";
import { courseModule } from "@/api/modules/course/course.module";
import { instructorModule } from "@/api/modules/instructor/instructor.module";
import { coursePersonalData } from "@/api/personal-data";
import messages from "@/locales/api";
import { manifest } from "@/manifest.gen";
import { roleSettings } from "@/role-settings";
import { staffPermissions } from "@/staff-permissions";

/** Registers assessment and authoring APIs with the VitNode host. */
export const courseApiPlugin = () =>
  buildApiPlugin({
    manifest,
    messages,
    modules: [adminModule, courseModule, instructorModule, mediaModule],
    roleSettings,
    permissionStaff: staffPermissions,
    personalData: coursePersonalData,
    aiActions: [courseHintAction],
    eventDefinitions: [courseChangedEvent],
    notificationTypes: [courseGradedNotification],
    auditActions: courseAuditActions,
  });
/** Typed route registry for VitNode applications. */
export type VitNodeApiPlugin = ApiPluginContract<
  ReturnType<typeof courseApiPlugin>
>;
