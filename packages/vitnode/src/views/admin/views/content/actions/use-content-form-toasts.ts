import React from "react";
import { toast } from "sonner";
import { useFormatter, useLocale, useTranslations } from "use-intl";

import type { ContentFormSpec } from "@/content/admin/spec";

import type { ContentMutationResult } from "../content-mutation";
import type { IncompleteContentTranslation } from "../form/diff";

import {
  type ContentInvalidField,
  contentInvalidFields,
} from "../lib/invalid-input";
import { contentErrorKey } from "../lib/mutation-feedback";

/** What the form says when a save failed, or left a language out. */
export const useContentFormToasts = (spec: ContentFormSpec) => {
  const t = useTranslations("core.content");
  const tErrors = useTranslations("core.global.errors");
  const tContentErrors = useTranslations("core.content.errors");
  const locale = useLocale();
  const format = useFormatter();
  const languageNames = React.useMemo(
    () => new Intl.DisplayNames([locale], { type: "language" }),
    [locale],
  );
  const languageName = (code: string) =>
    languageNames.of(code) ?? code.toUpperCase();

  const describeFailure = (failure: ContentMutationResult): string => {
    const errorKey = contentErrorKey(failure.status, failure);
    const fallback = errorKey
      ? tContentErrors(errorKey)
      : tErrors("internal_server_error");
    if (!failure.invalid) return fallback;

    const { invalid, required } = contentInvalidFields(spec, failure.invalid);
    const named = (fields: ContentInvalidField[]) =>
      format.list(
        fields.map(field =>
          field.locale === null
            ? field.label
            : tContentErrors("field_in_language", {
                field: field.label,
                language: languageName(field.locale),
              }),
        ),
      );

    const sentences = [
      required.length > 0
        ? tContentErrors("missing_fields", { fields: named(required) })
        : null,
      invalid.length > 0
        ? tContentErrors("invalid_fields", { fields: named(invalid) })
        : null,
    ].filter(sentence => sentence !== null);

    return sentences.length > 0 ? sentences.join(" ") : fallback;
  };
  const showFailure = (failure: ContentMutationResult) => {
    toast.error(tErrors("title"), { description: describeFailure(failure) });
  };

  const warnIncomplete = (incomplete: IncompleteContentTranslation[]) => {
    for (const translation of incomplete) {
      toast.warning(
        t("translations.incomplete.title", {
          language: languageName(translation.locale),
        }),
        {
          description: t("translations.incomplete.desc", {
            fields: format.list(translation.missing),
          }),
        },
      );
    }
  };

  return { showFailure, warnIncomplete };
};
