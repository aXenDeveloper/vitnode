import { useTranslations } from "use-intl";
import { z } from "zod";

/** A required explanation of a moderation decision. */
export const useReasonSchema = (min: number, max: number) => {
  const t = useTranslations("core.moderation.profile_card.confirm");

  return z
    .string({ error: t("reason_required") })
    .trim()
    .min(min, { error: t("reason_min", { count: min }) })
    .max(max, { error: t("reason_max", { count: max }) });
};
