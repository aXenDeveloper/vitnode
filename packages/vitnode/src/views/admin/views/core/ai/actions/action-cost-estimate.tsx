import { useSelector } from "@tanstack/react-form";
import { AI_ACTION_LIMITS } from "@vitnode/api/lib/ai/action";
import { useTranslations } from "use-intl";

import { CostEstimate } from "@/components/ui/cost-estimate";
import { useFormApi } from "@/components/ui/form";

import type { AdminAiAction, AdminAiModel } from "../ai-query";

export const ActionCostEstimate = ({
  action,
  defaultModelValue,
  models,
}: {
  action: AdminAiAction;
  defaultModelValue: string;
  models: AdminAiModel[];
}) => {
  const t = useTranslations("admin.ai.actions.form.estimate");
  const { form } = useFormApi();
  const selected: unknown = useSelector(
    form.store,
    state => (state.values as AdminAiAction["settings"]).modelId,
  );
  const limit: unknown = useSelector(
    form.store,
    state => (state.values as AdminAiAction["settings"]).maxOutputTokens,
  );

  // The runner chooses the first compatible model in configuration order.
  const id =
    selected === defaultModelValue ? action.compatibleModelIds[0] : selected;
  const model = models.find(
    entry => entry.id === id && action.compatibleModelIds.includes(entry.id),
  );
  const tokens = limit ?? action.defaults.maxOutputTokens;
  const { min, max } = AI_ACTION_LIMITS.maxOutputTokens;
  if (
    !model ||
    typeof tokens !== "number" ||
    !Number.isInteger(tokens) ||
    tokens < min ||
    tokens > max
  ) {
    return null;
  }

  // This is an output-only preview at the base rate. The prompt size and
  // therefore the applicable input tier are unknown until the action runs.
  const rate = model.pricing?.rates.outputPerMillion;
  return (
    <CostEstimate
      amount={rate === undefined ? null : (Number(rate) * tokens) / 1_000_000}
      description={
        rate === undefined
          ? t("missing", { model: model.name })
          : t("description", { model: model.name, tokens })
      }
      labels={{
        cost: t("label"),
        tokens: t("tokens"),
        unavailable: t("unavailable"),
      }}
      tokens={tokens}
    />
  );
};
