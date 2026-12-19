import type { ApiPluginContract } from "@vitnode/api/lib/plugin";

import { buildApiPlugin } from "@vitnode/api/lib/plugin";

import { demoAnalyticsModule } from "@/api/modules/demo-analytics/demo-analytics.module";
import { purchasesModule } from "@/api/modules/purchases/purchases.module";
import { manifest } from "@/manifest.gen";
import {
  demoAnalyticsServerIntegration,
  demoCampaignPixelServerIntegration,
} from "@/privacy/server";

export const paymentsDemoApiPlugin = () =>
  buildApiPlugin({
    manifest,
    modules: [purchasesModule, demoAnalyticsModule],
    privacyIntegrations: [
      demoAnalyticsServerIntegration,
      demoCampaignPixelServerIntegration,
    ],
  });

export type VitNodeApiPlugin = ApiPluginContract<
  ReturnType<typeof paymentsDemoApiPlugin>
>;
