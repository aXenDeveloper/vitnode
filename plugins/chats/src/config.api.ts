import type { ApiPluginContract } from "@vitnode/api/lib/plugin";

import { buildApiPlugin } from "@vitnode/api/lib/plugin";

import { chatsAiActions } from "@/api/lib/ai/actions";
import { chatsAuditActions } from "@/api/lib/audit-actions";
import { chatsEventDefinitions } from "@/api/event-definitions";
import {
  chatsInvitationNotification,
  chatsRequestNotification,
} from "@/api/lib/notification-types";
import { chatsPersonalData } from "@/api/lib/personal-data";
import {
  chatsGlobalMessageReportTarget,
  chatsMessageReportTarget,
} from "@/api/lib/report-target";
import { accountModule } from "@/api/modules/account/account.module";
import { adminModule } from "@/api/modules/admin/admin.module";
import { aiModule } from "@/api/modules/ai/ai.module";
import { chatsModule } from "@/api/modules/chats/chats.module";
import { conversationsModule } from "@/api/modules/conversations/conversations.module";
import { filesModule } from "@/api/modules/files/files.module";
import { globalModule } from "@/api/modules/global/global.module";
import { groupsModule } from "@/api/modules/groups/groups.module";
import { inboxModule } from "@/api/modules/inbox/inbox.module";
import { messagesModule } from "@/api/modules/messages/messages.module";
import { scheduledModule } from "@/api/modules/scheduled/scheduled.module";
import messages from "@/locales/api";
import { manifest } from "@/manifest.gen";
import { roleSettings } from "@/role-settings";
import { staffPermissions } from "@/staff-permissions";
import { chatsWidgetSchemas } from "@/widget-schemas";

/** The API half of the chats plugin, for `buildApiConfig({ plugins })`. */
export const chatsApiPlugin = () =>
  buildApiPlugin({
    blocks: chatsWidgetSchemas,
    manifest,
    aiActions: chatsAiActions,
    auditActions: chatsAuditActions,
    eventDefinitions: chatsEventDefinitions,
    messages,
    moderation: {
      reportTargets: [
        chatsMessageReportTarget,
        chatsGlobalMessageReportTarget,
      ],
    },
    modules: [
      accountModule,
      adminModule,
      aiModule,
      chatsModule,
      conversationsModule,
      filesModule,
      globalModule,
      groupsModule,
      inboxModule,
      messagesModule,
      scheduledModule,
    ],
    notificationTypes: [chatsInvitationNotification, chatsRequestNotification],
    permissionStaff: staffPermissions,
    personalData: chatsPersonalData,
    roleSettings,
  });

export type VitNodeApiPlugin = ApiPluginContract<
  ReturnType<typeof chatsApiPlugin>
>;
