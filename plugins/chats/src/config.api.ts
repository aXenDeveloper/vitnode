import type { ApiPluginContract } from "@vitnode/api/lib/plugin";

import { buildApiPlugin } from "@vitnode/api/lib/plugin";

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

/** The API half of the chats plugin, for `buildApiConfig({ plugins })`. */
export const chatsApiPlugin = () =>
  buildApiPlugin({
    manifest,
    messages,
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
    permissionStaff: staffPermissions,
    roleSettings,
  });

export type VitNodeApiPlugin = ApiPluginContract<
  ReturnType<typeof chatsApiPlugin>
>;
