import type { SiteTextGuidance } from "@vitnode/api/lib/site-settings";

import { cn } from "cn";
import { useTranslations } from "use-intl";

import { InputGroupText } from "@/components/ui/input-group";

const textCountClassName = (state: SiteTextGuidance["state"]) =>
  cn(
    "tabular-nums",
    state === "long" || state === "short" ? "text-warn" : undefined,
    state === "over_limit" ? "text-destructive" : undefined,
  );

/**
 * The compact `count/recommended` at the end of an AdminCP text input,
 * shared by System → General and System → Navigation. Visual only: pair it
 * with a sentence in the field's description (`aria-describedby`), so a
 * screen reader hears the count on focus rather than on every keystroke.
 * Needs the `admin.system.counter` messages.
 */
export const TextCount = ({ guidance }: { guidance: SiteTextGuidance }) => {
  const t = useTranslations("admin.system.counter");

  return (
    <InputGroupText
      aria-hidden="true"
      className={textCountClassName(guidance.state)}
      data-state={guidance.state}
    >
      {t("count_compact", {
        count: guidance.count,
        max: guidance.recommendedMax,
      })}
    </InputGroupText>
  );
};
