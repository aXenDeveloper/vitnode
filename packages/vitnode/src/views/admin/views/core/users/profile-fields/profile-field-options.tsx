import type { MultiLangValue } from "@vitnode/api/lib/helpers/multi-lang";

import {
  ArchiveIcon,
  ArrowCounterClockwiseIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  PlusIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import {
  getLangValue,
  upsertLangValue,
} from "@vitnode/api/lib/helpers/multi-lang";
import { PROFILE_FIELD_LIMITS } from "@vitnode/api/lib/profile-fields/contract";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import type { ItemAutoFormComponentProps } from "@/components/form/auto-form";

import { AutoFormLabel } from "@/components/form/common/label";
import { useLanguages } from "@/components/languages-provider";
import { ActionSwapIcon, ActionSwapText } from "@/components/ui/action-swap";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";

/** A choice while it is being edited; `id` is missing until saved. */
export interface DraftProfileFieldOption {
  archived: boolean;
  id?: string;
  /** Local key for React, stable across edits. */
  key: string;
  label: MultiLangValue;
}

let nextKey = 0;
export const draftOptionKey = (): string => `draft-${++nextKey}`;

/**
 * The choices of a select or multi-select field: one label per language,
 * moved with buttons (keyboard-friendly), archived instead of removed once
 * saved, since answers may hold them.
 */
export const ProfileFieldOptionsEditor = ({
  field,
  label,
}: ItemAutoFormComponentProps) => {
  const t = useTranslations("admin.profile_fields.form.options");
  const languages = useLanguages().filter(item => item.enabled !== false);
  const options = (field.value ?? []) as DraftProfileFieldOption[];
  const change = (next: DraftProfileFieldOption[]) => {
    field.onChange(next);
  };
  const update = (
    key: string,
    patch: (option: DraftProfileFieldOption) => DraftProfileFieldOption,
  ) => {
    change(
      options.map(option => (option.key === key ? patch(option) : option)),
    );
  };
  const move = (index: number, by: -1 | 1) => {
    const next = [...options];
    const [item] = next.splice(index, 1);
    next.splice(index + by, 0, item);
    change(next);
  };

  return (
    <div className="flex flex-col gap-3">
      <AutoFormLabel>{label}</AutoFormLabel>
      <ol
        aria-label={typeof label === "string" ? label : undefined}
        className="flex flex-col gap-2"
      >
        {options.map((option, index) => (
          <li
            className={cn(
              "bg-card flex flex-col gap-2 rounded-lg border p-3",
              option.archived && "bg-muted/40",
            )}
            key={option.key}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground flex items-center gap-2 text-xs">
                <span className="tabular-nums">#{index + 1}</span>
                {option.id ? (
                  <code className="text-[0.7rem]">{option.id}</code>
                ) : (
                  <Badge variant="outline">{t("new")}</Badge>
                )}
                {option.archived ? (
                  <Badge variant="secondary">{t("archived")}</Badge>
                ) : null}
              </span>
              <div className="flex items-center gap-1">
                <Button
                  aria-label={t("move_up", { index: index + 1 })}
                  disabled={index === 0}
                  onClick={() => {
                    move(index, -1);
                  }}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                >
                  <ArrowUpIcon aria-hidden weight="duotone" />
                </Button>
                <Button
                  aria-label={t("move_down", { index: index + 1 })}
                  disabled={index === options.length - 1}
                  onClick={() => {
                    move(index, 1);
                  }}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                >
                  <ArrowDownIcon aria-hidden weight="duotone" />
                </Button>
                {option.id ? (
                  <Button
                    onClick={() => {
                      update(option.key, item => ({
                        ...item,
                        archived: !item.archived,
                      }));
                    }}
                    size="sm"
                    type="button"
                    variant="ghost"
                  >
                    <ActionSwapIcon
                      value={option.archived ? "restore" : "archive"}
                    >
                      {option.archived ? (
                        <ArrowCounterClockwiseIcon
                          aria-hidden
                          weight="duotone"
                        />
                      ) : (
                        <ArchiveIcon aria-hidden weight="duotone" />
                      )}
                    </ActionSwapIcon>
                    <ActionSwapText
                      value={option.archived ? "restore" : "archive"}
                    >
                      {option.archived ? t("restore") : t("archive")}
                    </ActionSwapText>
                  </Button>
                ) : (
                  <Button
                    aria-label={t("remove", { index: index + 1 })}
                    onClick={() => {
                      change(options.filter(item => item.key !== option.key));
                    }}
                    size="icon-sm"
                    type="button"
                    variant="ghost"
                  >
                    <TrashIcon aria-hidden weight="duotone" />
                  </Button>
                )}
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {languages.map(language => (
                <label className="flex flex-col gap-1" key={language.code}>
                  <span className="text-muted-foreground text-xs">
                    {language.name}
                  </span>
                  <Input
                    maxLength={PROFILE_FIELD_LIMITS.optionLabelMaxLength}
                    onChange={event => {
                      const value = event.target.value;
                      update(option.key, item => ({
                        ...item,
                        label: upsertLangValue(
                          item.label,
                          language.code,
                          value,
                        ),
                      }));
                    }}
                    value={getLangValue(option.label, language.code)}
                  />
                </label>
              ))}
            </div>
          </li>
        ))}
      </ol>
      <Button
        className="self-start"
        disabled={options.length >= PROFILE_FIELD_LIMITS.maxOptions}
        onClick={() => {
          change([
            ...options,
            { archived: false, key: draftOptionKey(), label: [] },
          ]);
        }}
        size="sm"
        type="button"
        variant="outline"
      >
        <PlusIcon aria-hidden weight="duotone" />
        {t("add")}
      </Button>
      <p className="text-muted-foreground text-xs leading-relaxed">
        {t("hint", { max: PROFILE_FIELD_LIMITS.maxOptions })}
      </p>
      <FormMessage />
    </div>
  );
};
