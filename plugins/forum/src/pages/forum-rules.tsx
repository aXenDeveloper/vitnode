import { BookOpenTextIcon, CaretDownIcon } from "@phosphor-icons/react/ssr";
import { Card, CardContent } from "@vitnode/core/components/ui/card";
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
    <Card key={forum?.id} size="sm">
      <details className="vn-area-disclosure group/rules">
        <summary className="hover:bg-foreground/5 focus-visible:outline-ring flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg px-3 py-2 font-medium focus-visible:outline-2 [&::-webkit-details-marker]:hidden">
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
          <CardContent className="max-h-80 overflow-y-auto overscroll-contain leading-relaxed whitespace-pre-wrap">
            {rules}
          </CardContent>
        </div>
      </details>
    </Card>
  );
};
