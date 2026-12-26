import { BookOpenTextIcon, CaretDownIcon } from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

interface RulesForum {
  access: { canRead: boolean };
  id: number;
  metadata: { rules?: null | string };
}

/** Match the selected forum only. Its parent may have different rules. */
export const ForumRules = ({ forum }: { forum?: RulesForum }) => {
  const t = useTranslations("@vitnode/forum.forums");
  const rules = forum?.access.canRead ? forum.metadata.rules?.trim() : null;
  if (!rules) return null;
  return (
    <details
      className="vn-area-disclosure group/rules bg-card text-card-foreground rounded-xl border"
      key={forum?.id}
    >
      <summary className="hover:bg-muted/50 flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
        <BookOpenTextIcon
          aria-hidden
          className="text-primary size-5"
          weight="duotone"
        />
        {t("rules")}
        <CaretDownIcon
          aria-hidden
          className="text-muted-foreground ms-auto size-4 group-open/rules:rotate-180"
        />
      </summary>
      <div>
        <div className="max-h-80 overflow-y-auto border-t px-4 py-3 text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap">
          {rules}
        </div>
      </div>
    </details>
  );
};
