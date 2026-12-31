import { decimalFromNumber } from "@/lib/ai/decimal";
import {
  expireAiLeases,
  pruneAiHistory,
  reconcileAiCosts,
} from "@/lib/ai/maintenance";
import { gatewayProviderAdapter } from "@/lib/ai/usage-cost";
import { buildCron } from "@/lib/cron";
import { describeError } from "@/lib/error-details";

const gatewayWithLookup = gatewayProviderAdapter(async id => {
  const { gateway } = await import("@/lib/ai/sdk");
  const info = await gateway.getGenerationInfo({ id });

  return decimalFromNumber(info.totalCost);
});

export const aiMaintenanceCron = buildCron({
  name: "ai-maintenance",
  description:
    "Settle AI runs whose process died, reconcile estimated costs with billed ones, and prune old history",
  schedule: "*/10 * * * *",
  handler: async c => {
    const db = c.get("db");
    await expireAiLeases(db);

    const lookupErrors: unknown[] = [];
    const { models = [], providerAdapters = [] } = c.get("core").ai ?? {};
    if (
      models.some(entry => typeof entry.model === "string") ||
      providerAdapters.some(adapter => adapter.lookupCost)
    ) {
      await reconcileAiCosts(db, [...providerAdapters, gatewayWithLookup], {
        onLookupError: error => {
          lookupErrors.push(error);
        },
      });
    }

    const settings = await c.get("ai").ledger().loadSettings();
    await pruneAiHistory(db, settings.historyRetentionDays);

    if (lookupErrors.length > 0) {
      await c
        .get("log")
        .warn(
          `[AI] ${lookupErrors.length} billed cost lookup(s) failed and will be tried again. The first: ${describeError(lookupErrors[0])}`,
        );
    }
  },
});
