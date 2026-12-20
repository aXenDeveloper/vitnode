import type { FilterAction } from "@vitnode/api/lib/moderation/spam/const";

import { CheckIcon, FlaskIcon } from "@phosphor-icons/react/ssr";
import {
  compileWordFilters,
  filterPlainText,
} from "@vitnode/api/lib/moderation/spam/matcher";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { lineIcon } from "@/lib/line-icon";

import type { AdminWordFilter } from "./word-filter-api";

import { ACTION_ICON, ACTION_TEXT, ACTION_TINT } from "./word-filter-action";

const CheckLineIcon = lineIcon(CheckIcon);

const segmentsOf = (
  text: string,
  hits: readonly { action: FilterAction; end: number; start: number }[],
) => {
  const segments: { action?: FilterAction; text: string }[] = [];
  let cursor = 0;
  for (const hit of hits) {
    if (hit.start < cursor) continue;
    if (hit.start > cursor)
      segments.push({ text: text.slice(cursor, hit.start) });
    segments.push({ action: hit.action, text: text.slice(hit.start, hit.end) });
    cursor = hit.end;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor) });

  return segments;
};

/** What a save does: the strictest action of every match. */
const verdictOf = (
  hits: readonly { action: FilterAction }[],
): FilterAction | undefined =>
  (["reject", "moderate", "replace"] as const).find(action =>
    hits.some(hit => hit.action === action),
  );

/**
 * Runs the enabled filters on sample text in the browser - the same matcher a
 * save runs - and shows the verdict with each match marked. Nothing is saved.
 */
const WordFilterTestPanel = ({
  filters,
}: {
  filters: readonly AdminWordFilter[];
}) => {
  const t = useTranslations("admin.moderation.word_filter.test");
  const [text, setText] = React.useState("");
  const compiled = React.useMemo(() => compileWordFilters(filters), [filters]);
  const result = React.useMemo(
    () => filterPlainText(text, compiled),
    [compiled, text],
  );
  const verdict = verdictOf(result.hits);
  const VerdictIcon = verdict ? ACTION_ICON[verdict] : CheckLineIcon;

  return (
    <div className="flex flex-col gap-3">
      <Textarea
        aria-label={t("label")}
        onChange={event => {
          setText(event.target.value);
        }}
        placeholder={t("placeholder")}
        rows={3}
        value={text}
      />
      <div aria-live="polite" className="flex min-h-12 flex-col gap-2">
        {text.trim() === "" ? (
          <p className="text-muted-foreground text-sm leading-relaxed">
            {t("empty")}
          </p>
        ) : (
          <>
            <p
              className={cn(
                "flex items-center gap-1.5 text-sm font-medium",
                verdict ? ACTION_TEXT[verdict] : "text-muted-foreground",
              )}
            >
              <VerdictIcon
                aria-hidden="true"
                className="size-4 shrink-0"
                weight="duotone"
              />
              {verdict ? t(`verdict.${verdict}`) : t("no_match")}
            </p>
            {verdict ? (
              <p className="bg-muted/60 rounded-md px-3 py-2 text-sm leading-relaxed break-words whitespace-pre-wrap">
                {verdict === "replace"
                  ? result.value
                  : segmentsOf(text, result.hits).map((segment, index) =>
                      segment.action ? (
                        <mark
                          className={cn(
                            "text-foreground rounded-sm px-0.5",
                            ACTION_TINT[segment.action],
                          )}
                          // oxlint-disable-next-line no-array-index-key -- segments have no identity beyond their place
                          key={index}
                        >
                          {segment.text}
                        </mark>
                      ) : (
                        // oxlint-disable-next-line no-array-index-key -- segments have no identity beyond their place
                        <React.Fragment key={index}>
                          {segment.text}
                        </React.Fragment>
                      ),
                    )}
              </p>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
};

/** "Test text" in the page heading: opens the test in a popover. */
export const WordFilterTestButton = ({
  filters,
}: {
  filters: readonly AdminWordFilter[];
}) => {
  const t = useTranslations("admin.moderation.word_filter.test");

  return (
    <Popover>
      <PopoverTrigger render={<Button variant="outline" />}>
        <FlaskIcon aria-hidden="true" weight="duotone" />
        {t("title")}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[min(28rem,calc(100vw-2rem))] p-3"
      >
        <WordFilterTestPanel filters={filters} />
      </PopoverContent>
    </Popover>
  );
};
