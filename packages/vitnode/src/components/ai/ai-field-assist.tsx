import type { ContentFieldAiAssist } from "@vitnode/api/content/types";

import {
  ArrowsClockwiseIcon,
  CheckIcon,
  SparkleIcon,
} from "@phosphor-icons/react/ssr";
import React from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";

import { useMultiLangSelected } from "@/components/form/fields/multi-lang-language";
import { ActionSwapText } from "@/components/ui/action-swap";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import {
  aiErrorCodeOf,
  requestAiAssist,
  sendAiFeedback,
} from "@/lib/ai/assist-client";
import {
  type AiFieldSuggestion,
  applyAiSuggestion,
  buildAiFieldInput,
  fieldTextOf,
  suggestionFreshness,
} from "@/lib/ai/suggestion";
import {
  useContentFormValues,
  useSetContentFormValue,
} from "@/views/admin/views/content/form/values";

import { useAvailableAiActions } from "./use-available-ai-actions";

export const AiFieldAssist = ({
  ai,
  fieldName,
  multiLang,
}: {
  ai: ContentFieldAiAssist;
  fieldName: string;
  multiLang: boolean;
}) => {
  const t = useTranslations("core.global.ai_assist");
  const locale = useLocale();
  const selected = useMultiLangSelected();
  const language = selected ?? locale;
  const values = useContentFormValues();
  const setValue = useSetContentFormValue();
  const { data: available = [] } = useAvailableAiActions();
  const [open, setOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [suggestion, setSuggestion] = React.useState<AiFieldSuggestion | null>(
    null,
  );
  const controllerRef = React.useRef<AbortController | null>(null);

  React.useEffect(() => () => controllerRef.current?.abort(), []);

  if (!available.includes(ai.action)) return null;

  const currentTarget = fieldTextOf(values[fieldName], language);
  const { input, sourceFingerprint } = buildAiFieldInput({
    language,
    sourceFields: ai.sourceFields,
    values,
  });
  const freshness = suggestion
    ? suggestionFreshness({
        currentSourceFingerprint: sourceFingerprint,
        currentTarget,
        suggestion,
      })
    : null;
  const missingSources = ai.sourceFields.filter(
    name => input[name].trim() === "",
  );

  const generate = async () => {
    controllerRef.current?.abort();
    const abort = new AbortController();
    controllerRef.current = abort;
    setPending(true);
    const snapshot = currentTarget;
    try {
      const result = await requestAiAssist({
        action: ai.action,
        input,
        signal: abort.signal,
        sourceFingerprint,
      });
      if (typeof result.output !== "string")
        throw new Error("AI_INVALID_OUTPUT");
      setSuggestion({
        language,
        runId: result.runId,
        sourceFingerprint,
        targetSnapshot: snapshot,
        text: result.output,
      });
    } catch (error) {
      if (abort.signal.aborted) return;
      toast.error(t("error.title"), {
        description: t(`error.${aiErrorCodeOf(error)}`),
      });
    } finally {
      // A newer request owns the flag and resets it in its own `finally`.
      // react-doctor-disable-next-line react-doctor/no-loading-flag-reset-outside-finally
      if (controllerRef.current === abort) setPending(false);
    }
  };

  const close = (accepted: boolean | null) => {
    controllerRef.current?.abort();
    if (suggestion && accepted !== null) {
      void sendAiFeedback({ accepted, runId: suggestion.runId });
    }
    setSuggestion(null);
    setOpen(false);
  };

  const accept = () => {
    if (!suggestion) return;
    setValue(
      fieldName,
      applyAiSuggestion({
        language: suggestion.language,
        multiLang,
        text: suggestion.text,
        value: values[fieldName],
      }),
    );
    toast.success(t("accepted.title"), {
      description: t("accepted.desc"),
    });
    close(true);
  };

  return (
    <Popover
      onOpenChange={next => {
        if (!next) close(suggestion ? false : null);
        else setOpen(true);
      }}
      open={open}
    >
      <PopoverTrigger
        render={
          <Button
            aria-label={t("open", { field: fieldName })}
            size="xs"
            type="button"
            variant="ghost"
          />
        }
      >
        <SparkleIcon aria-hidden weight="duotone" />
        <span>{t("button")}</span>
      </PopoverTrigger>
      <PopoverContent align="end" className="flex w-80 flex-col gap-3">
        <PopoverHeader>
          <PopoverTitle>{t("title")}</PopoverTitle>
          <PopoverDescription>
            {t("desc", { language: language.toUpperCase() })}
          </PopoverDescription>
        </PopoverHeader>

        <AiSuggestionBody
          missingSources={missingSources}
          onAccept={accept}
          onDiscard={() => {
            close(false);
          }}
          onGenerate={() => void generate()}
          pending={pending}
          staleSource={freshness?.staleSource ?? false}
          suggestion={suggestion?.text ?? null}
          targetEdited={freshness?.targetEdited ?? false}
        />
      </PopoverContent>
    </Popover>
  );
};

export const AiSuggestionBody = ({
  missingSources,
  onAccept,
  onDiscard,
  onGenerate,
  pending,
  staleSource,
  suggestion,
  targetEdited,
}: {
  missingSources: string[];
  onAccept: () => void;
  onDiscard: () => void;
  onGenerate: () => void;
  pending: boolean;
  staleSource: boolean;
  suggestion: null | string;
  targetEdited: boolean;
}) => {
  const t = useTranslations("core.global.ai_assist");

  return (
    <>
      {missingSources.length > 0 ? (
        <p className="text-muted-foreground text-sm leading-relaxed">
          {t("missing_sources", { fields: missingSources.join(", ") })}
        </p>
      ) : null}

      <div aria-live="polite" className="flex flex-col gap-2">
        {pending ? (
          <p className="text-muted-foreground flex items-center gap-2 text-sm">
            <Spinner /> {t("generating")}
          </p>
        ) : null}
        {suggestion !== null && !pending ? (
          <>
            <p className="bg-muted text-foreground rounded-md p-3 text-sm leading-relaxed whitespace-pre-wrap">
              {suggestion}
            </p>
            {staleSource ? (
              <p className="text-sm leading-relaxed text-amber-700 dark:text-amber-400">
                {t("stale_source")}
              </p>
            ) : null}
            {targetEdited ? (
              <p className="text-sm leading-relaxed text-amber-700 dark:text-amber-400">
                {t("target_edited")}
              </p>
            ) : null}
          </>
        ) : null}
      </div>

      <div className="flex flex-wrap justify-end gap-2">
        {suggestion !== null && !pending ? (
          <>
            <Button onClick={onDiscard} size="sm" type="button" variant="ghost">
              {t("discard")}
            </Button>
            <Button
              onClick={onGenerate}
              size="sm"
              type="button"
              variant="outline"
            >
              <ArrowsClockwiseIcon aria-hidden />
              {t("regenerate")}
            </Button>
            <Button onClick={onAccept} size="sm" type="button">
              <CheckIcon aria-hidden />
              <ActionSwapText value={targetEdited ? "replace" : "accept"}>
                {targetEdited ? t("replace_anyway") : t("accept")}
              </ActionSwapText>
            </Button>
          </>
        ) : (
          <Button
            disabled={pending || missingSources.length > 0}
            onClick={onGenerate}
            size="sm"
            type="button"
          >
            <SparkleIcon aria-hidden weight="duotone" />
            {t("generate")}
          </Button>
        )}
      </div>
    </>
  );
};
