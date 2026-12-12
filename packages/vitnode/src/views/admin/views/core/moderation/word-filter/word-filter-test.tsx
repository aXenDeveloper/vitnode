import {
  compileWordFilters,
  filterPlainText,
} from "@vitnode/api/lib/moderation/spam/matcher";
import { FlaskConicalIcon } from "lucide-react";
import React from "react";
import { useTranslations } from "use-intl";

import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

import type { AdminWordFilter } from "./word-filter-api";

import { ACTION_TONE } from "./word-filter-content";

/**
 * Runs the enabled filters on sample text in the browser - the same matcher a
 * save runs - and shows what would be saved and which filters matched.
 */
export const WordFilterTest = ({
  filters,
}: {
  filters: readonly AdminWordFilter[];
}) => {
  const t = useTranslations("admin.moderation.word_filter.test");
  const tAction = useTranslations("admin.moderation.word_filter.action");
  const inputId = React.useId();
  const [text, setText] = React.useState("");
  const compiled = React.useMemo(() => compileWordFilters(filters), [filters]);
  const result = React.useMemo(
    () => filterPlainText(text, compiled),
    [compiled, text],
  );
  const verdict = result.hits.some(hit => hit.action === "reject")
    ? "reject"
    : result.hits.some(hit => hit.action === "moderate")
      ? "moderate"
      : result.hits.length > 0
        ? "replace"
        : null;
  const matched = [
    ...new Map(result.hits.map(hit => [hit.filterId, hit])).values(),
  ];

  return (
    <section
      aria-labelledby={`${inputId}-title`}
      className="bg-card ring-foreground/10 flex flex-col gap-4 rounded-xl p-4 ring-1 md:p-6"
    >
      <div className="flex flex-col gap-1">
        <h2
          className="text-foreground flex items-center gap-2 text-base font-semibold text-balance"
          id={`${inputId}-title`}
        >
          <FlaskConicalIcon aria-hidden="true" className="size-4" />
          {t("title")}
        </h2>
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
          {t("desc")}
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={inputId}>{t("label")}</Label>
        <Textarea
          id={inputId}
          onChange={event => {
            setText(event.target.value);
          }}
          placeholder={t("placeholder")}
          rows={3}
          value={text}
        />
      </div>
      <div aria-live="polite" className="flex min-h-16 flex-col gap-2">
        {text.trim() === "" ? (
          <p className="text-muted-foreground text-sm leading-relaxed">
            {t("empty")}
          </p>
        ) : verdict === null ? (
          <p className="text-muted-foreground text-sm leading-relaxed">
            {t("no_match")}
          </p>
        ) : (
          <>
            <p className="text-foreground text-sm leading-relaxed">
              {t(`verdict.${verdict}`)}
            </p>
            {verdict === "replace" ? (
              <p className="bg-muted text-foreground rounded-lg px-3 py-2 text-sm leading-relaxed break-words whitespace-pre-wrap">
                {result.value}
              </p>
            ) : null}
            <ul className="flex flex-wrap gap-2">
              {matched.map(hit => (
                <li key={hit.filterId}>
                  <Badge variant={ACTION_TONE[hit.action]}>
                    {`${hit.pattern} · ${tAction(hit.action)}`}
                  </Badge>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
};
