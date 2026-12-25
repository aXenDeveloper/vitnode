import React from "react";
import { useTranslations } from "use-intl";

import {
  translateAiActionText,
  type AiActionTranslate,
} from "@/lib/ai/action-text";

import type {
  AdminAiAction,
  AdminAiOverview,
  AiUsageTotals,
} from "../ai-query";

export interface ActionEntry {
  id: string;
  name: string;
  plugin: string;
  model: string;
  /** Missing when only usage is left of an action its plugin no longer has. */
  action?: AdminAiAction;
  totals?: AiUsageTotals;
}

/** Registered actions and leftover usage, most runs first. */
export const useActionEntries = ({
  actions,
  byAction,
  describeModel,
}: {
  actions: readonly AdminAiAction[];
  byAction: AdminAiOverview["byAction"];
  describeModel: (id: string) => string | null;
}): ActionEntry[] => {
  const t = useTranslations("admin.ai");
  const translate = useTranslations() as unknown as AiActionTranslate;

  return React.useMemo(() => {
    const usage = new Map(byAction.map(row => [row.key, row.current]));
    const entries: ActionEntry[] = actions.map(action => {
      const totals = usage.get(action.key);
      usage.delete(action.key);
      const model = action.settings.modelId;
      return {
        action,
        id: action.key,
        plugin: action.pluginId,
        totals,
        name: translateAiActionText(translate, action.title),
        model: model
          ? (describeModel(model) ?? model)
          : t("actions.form.model_default"),
      };
    });
    // History can outlive a plugin. Its historical model is only known in the model breakdown.
    for (const [key, totals] of usage) {
      const [plugin, local] = key.split(":");
      entries.push({
        id: key,
        name: local ?? key,
        plugin: local ? plugin : t("overview.groups.history"),
        model: key,
        totals,
      });
    }
    return entries.toSorted(
      (a, b) =>
        (b.totals?.operations ?? 0) - (a.totals?.operations ?? 0) ||
        a.name.localeCompare(b.name),
    );
  }, [actions, byAction, describeModel, t, translate]);
};
