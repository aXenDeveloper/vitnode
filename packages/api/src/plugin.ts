import type { ApiPluginContract } from "@/lib/fetcher/contract";

import { blockSchemas } from "@/blocks/built-in";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { manifest } from "@/manifest";
import { settingsPage } from "@/modules/pages/settings-page";

import { aiEventDefinitions } from "./events/ai";
import { announcementEventDefinitions } from "./events/announcements";
import { contentAccessEventDefinitions } from "./events/content-access";
import { contentApprovalEventDefinitions } from "./events/content-approvals";
import { contentContainerEventDefinitions } from "./events/content-containers";
import { contentTagEventDefinitions } from "./events/content-tags";
import { contentTranslationEventDefinitions } from "./events/content-translations";
import { fileEventDefinitions } from "./events/files";
import { integrationAccessChangedEvent } from "./events/integrations";
import { legalEventDefinitions } from "./events/legal";
import { mentionEventDefinitions } from "./events/mentions";
import { moderationEventDefinitions } from "./events/moderation";
import { notificationEventDefinitions } from "./events/notifications";
import { pageEventDefinitions } from "./events/pages";
import { paymentEventDefinitions } from "./events/payments";
import { profileFieldEventDefinitions } from "./events/profile-fields";
import { queueEventDefinitions } from "./events/queue";
import { reactionEventDefinitions } from "./events/reactions";
import { roleEventDefinitions } from "./events/roles";
import { siteEventDefinitions } from "./events/site";
import { spamEventDefinitions } from "./events/spam";
import { userBlockEventDefinitions } from "./events/user-blocks";
import { userEventDefinitions } from "./events/users";
import { corePersonalData } from "./lib/account-deletion/core-personal-data";
import {
  altGenerateAiAction,
  altTranslateAiAction,
} from "./lib/ai/alt-actions";
import {
  editorQuickAskAiAction,
  editorRewriteAiAction,
} from "./lib/ai/editor-actions";
import { contentTranslateAiAction } from "./lib/content-translation/action";
import { buildApiPlugin } from "./lib/plugin";
import { adminModule } from "./modules/admin/admin.module";
import { aiModule } from "./modules/ai/ai.module";
import { announcementsModule } from "./modules/announcements/announcements.module";
import { contentModule } from "./modules/content/content.module";
import { cronModule } from "./modules/cron/cron.module";
import { integrationsModule } from "./modules/integrations/integrations.module";
import { legalModule } from "./modules/legal/legal.module";
import { middlewareModule } from "./modules/middleware/middleware.module";
import { moderationModule } from "./modules/moderation/moderation.module";
import { notificationsModule } from "./modules/notifications/notifications.module";
import { ogModule } from "./modules/og/og.module";
import { pagesModule } from "./modules/pages/pages.module";
import { paymentsModule } from "./modules/payments/payments.module";
import { queueModule } from "./modules/queue/queue.module";
import { reactionsModule } from "./modules/reactions/reactions.module";
import { rolesModule } from "./modules/roles/roles.module";
import { searchModule } from "./modules/search/search.module";
import { siteModule } from "./modules/site/site.module";
import { tagsModule } from "./modules/tags/tags.module";
import { usersModule } from "./modules/users/users.module";

export const newBuildPluginApiCore = buildApiPlugin({
  manifest,
  aiActions: [
    altGenerateAiAction,
    altTranslateAiAction,
    contentTranslateAiAction,
    editorRewriteAiAction,
    editorQuickAskAiAction,
  ],
  blocks: blockSchemas,
  editablePages: [settingsPage],
  eventDefinitions: [
    ...aiEventDefinitions,
    ...announcementEventDefinitions,
    integrationAccessChangedEvent,
    ...contentAccessEventDefinitions,
    ...contentApprovalEventDefinitions,
    ...contentTagEventDefinitions,
    ...contentContainerEventDefinitions,
    ...contentTranslationEventDefinitions,
    ...fileEventDefinitions,
    ...legalEventDefinitions,
    ...mentionEventDefinitions,
    ...moderationEventDefinitions,
    ...notificationEventDefinitions,
    ...pageEventDefinitions,
    ...paymentEventDefinitions,
    ...profileFieldEventDefinitions,
    ...queueEventDefinitions,
    ...reactionEventDefinitions,
    ...roleEventDefinitions,
    ...siteEventDefinitions,
    ...userBlockEventDefinitions,
    ...spamEventDefinitions,
    ...userEventDefinitions,
  ],
  modules: [
    middlewareModule,
    integrationsModule,
    usersModule,
    moderationModule,
    notificationsModule,
    ogModule,
    adminModule,
    aiModule,
    announcementsModule,
    contentModule,
    cronModule,
    legalModule,
    pagesModule,
    paymentsModule,
    queueModule,
    reactionsModule,
    rolesModule,
    searchModule,
    siteModule,
    tagsModule,
  ],
  permissionStaff: coreStaffPermissions,
  personalData: corePersonalData,
});

export type VitNodeApiPlugin = ApiPluginContract<typeof newBuildPluginApiCore>;
