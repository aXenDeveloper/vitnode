import type { ContentTagChoice } from "@vitnode/api/content";

import { useTranslations } from "use-intl";

import type { suggestContentTag } from "./tags-query";

type SuggestFailure = Extract<
  Awaited<ReturnType<typeof suggestContentTag>>,
  { ok: false }
>;

/** What the line above the field says after a suggestion or a paste. */
export const useTagNotices = () => {
  const t = useTranslations("core.tags");

  return {
    pasted: ({ added, skipped }: { added: number; skipped: number }) =>
      skipped > 0
        ? t("paste_partial", { added, skipped })
        : t("paste_added", { added }),
    suggested: (tag: ContentTagChoice) =>
      tag.pending
        ? t("suggest_pending", { label: tag.label })
        : t("suggest_existing", { label: tag.label }),
    suggestFailed: ({ error, words = [] }: SuggestFailure) =>
      error === "filtered"
        ? t("suggest_error.filtered", { words: words.join(", ") })
        : t(`suggest_error.${error}`),
  };
};
