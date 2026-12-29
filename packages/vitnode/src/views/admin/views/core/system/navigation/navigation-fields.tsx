import type {
  SiteNavigationIssue,
  SiteNavigationTextKind,
} from "@vitnode/api/lib/site-navigation";

import { MagicWandIcon } from "@phosphor-icons/react/ssr";
import {
  findLangValue,
  upsertLangValue,
} from "@vitnode/api/lib/helpers/multi-lang";
import {
  resolveSiteNavigationText,
  SITE_NAVIGATION_ICON_IDS,
  siteNavigationTextGuidance,
} from "@vitnode/api/lib/site-navigation";
import React from "react";
import { useTranslations } from "use-intl";

import { MultiLangSelect } from "@/components/form/fields/multi-lang";
import { useLanguages } from "@/components/languages-provider";
import { Button } from "@/components/ui/button";
import { EmojiIconPicker } from "@/components/ui/emoji-icon-picker";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { TextCount } from "@/views/admin/views/core/system/shared/text-count";
import { getVitNodeConfig } from "@/vitnode.config";

import type { DraftText } from "./navigation-model";

import { useGeneralLanguage } from "../general/preview-language";
import { pathWithoutLocalePrefix } from "./navigation-model";

const ICON_ONLY = ["icon"] as const;
// A menu link stores the icon id alone, so it has no weight to save.
const NAVIGATION_ICON_WEIGHTS = ["duotone"] as const;

/** The message of one issue, in the screen's words. */
export const useIssueMessage = () => {
  const t = useTranslations("admin.system.navigation.errors");
  const languages = useLanguages();

  return (issue: SiteNavigationIssue): string => {
    const language =
      languages.find(item => item.code === issue.languageCode)?.name ??
      issue.languageCode ??
      "";

    if (issue.code === "label_required" && issue.path.at(-1) === "heading") {
      return t("heading_required", { language });
    }
    return t(issue.code, {
      count: issue.count ?? 0,
      language,
      max: issue.max ?? 0,
    });
  };
};

const FieldMessages = ({
  id,
  messages,
}: {
  id: string;
  messages: readonly string[];
}) =>
  messages.length === 0 ? null : (
    // Not a live region: the field's `aria-describedby` names it, so it is
    // read on focus instead of on every keystroke that changes a count.
    <div className="text-destructive flex flex-col gap-1 text-sm" id={id}>
      {[...new Set(messages)].map(message => (
        <p key={message}>{message}</p>
      ))}
    </div>
  );

/**
 * The text under a translated field, which its `aria-describedby` names: the
 * caller's description, the count for screen readers, a "too long" warning
 * and, for a language without its own text, which default it falls back to.
 */
const TextFieldHelp = ({
  description,
  guidance,
  id,
  missingTranslation,
}: {
  description?: React.ReactNode;
  guidance: ReturnType<typeof siteNavigationTextGuidance>;
  id: string;
  missingTranslation?: { fallback: string; language: string };
}) => {
  const t = useTranslations("admin.system.navigation");

  return (
    <div
      className="text-muted-foreground flex flex-col gap-1 text-sm leading-relaxed"
      id={id}
    >
      {description ? <p>{description}</p> : null}
      <p className="sr-only">
        {guidance.state === "empty"
          ? t("counter.empty", { max: guidance.recommendedMax })
          : t("counter.count", {
              count: guidance.count,
              max: guidance.recommendedMax,
            })}
      </p>
      {guidance.state === "long" ? (
        <p className="text-warn">{t("counter.long")}</p>
      ) : null}
      {missingTranslation ? (
        <p>{t("fields.missing_translation", missingTranslation)}</p>
      ) : null}
    </div>
  );
};

/**
 * A translated label or description: the screen's shared language switch by
 * its label, a counter against the recommendation, the default-language text
 * as placeholder (and a note) for a language without its own, and the field's
 * problems. Never truncates: text over the hard limit stays in the draft
 * with an error until it is shortened.
 */
export const NavigationTextField = ({
  description,
  issues,
  kind,
  label,
  onBlur,
  onChange,
  optional,
  placeholder,
  revealed,
  value,
}: {
  description?: React.ReactNode;
  issues: readonly SiteNavigationIssue[];
  kind: SiteNavigationTextKind;
  label: string;
  onBlur: () => void;
  onChange: (value: DraftText) => void;
  optional?: boolean;
  /** Shown while no language has a value, e.g. a plugin item's own label. */
  placeholder?: string;
  /** Whether "required" problems show yet (after a blur or a save attempt). */
  revealed: boolean;
  value: DraftText;
}) => {
  const tGlobal = useTranslations("core.global");
  const issueMessage = useIssueMessage();
  const languages = useLanguages();
  const { language, setLanguage } = useGeneralLanguage();
  const { defaultLocale } = getVitNodeConfig().i18n;
  const id = React.useId();
  const selected = languages.some(item => item.code === language)
    ? language
    : (languages[0]?.code ?? defaultLocale);
  const text = findLangValue(value, selected) ?? "";
  const fallback = resolveSiteNavigationText(value, {
    defaultLocale,
    locale: defaultLocale,
  });
  const guidance = siteNavigationTextGuidance(kind, text);
  const shown = issues.filter(issue =>
    issue.code === "label_required"
      ? revealed
      : issue.languageCode === undefined || issue.languageCode === selected,
  );
  const messages = shown.map(issueMessage);
  const languageName =
    languages.find(item => item.code === selected)?.name ?? selected;
  const descriptionId = `${id}-desc`;
  const errorId = `${id}-error`;

  return (
    <div className="flex flex-col gap-2" data-invalid={messages.length > 0}>
      <div className="flex min-h-7 items-center gap-2">
        <Label htmlFor={id}>{label}</Label>
        {optional ? (
          <span className="text-muted-foreground text-xs">
            {tGlobal("optional")}
          </span>
        ) : null}
        {languages.length > 1 ? (
          <div className="-my-1.5 ms-auto shrink-0">
            <MultiLangSelect
              languages={languages}
              onSelect={setLanguage}
              selected={selected}
            />
          </div>
        ) : null}
      </div>
      <InputGroup>
        <InputGroupInput
          aria-describedby={[descriptionId, messages.length > 0 ? errorId : ""]
            .filter(Boolean)
            .join(" ")}
          aria-invalid={messages.length > 0 || undefined}
          autoComplete="off"
          id={id}
          onBlur={onBlur}
          onChange={event => {
            onChange(upsertLangValue(value, selected, event.target.value));
          }}
          placeholder={text === "" ? fallback || placeholder : undefined}
          value={text}
        />
        <InputGroupAddon align="inline-end">
          <TextCount guidance={guidance} />
        </InputGroupAddon>
      </InputGroup>
      <TextFieldHelp
        description={description}
        guidance={guidance}
        id={descriptionId}
        missingTranslation={
          text === "" && fallback && selected !== defaultLocale
            ? { fallback, language: languageName }
            : undefined
        }
      />
      <FieldMessages id={errorId} messages={messages} />
    </div>
  );
};

/**
 * The destination: a path on this site or an `https://` URL, with an example
 * for the kind being typed. A path typed with a language prefix offers its
 * stored form, since the site localizes paths itself.
 */
export const NavigationHrefField = ({
  issues,
  onBlur,
  onChange,
  revealed,
  value,
}: {
  issues: readonly SiteNavigationIssue[];
  onBlur: () => void;
  onChange: (value: string) => void;
  revealed: boolean;
  value: string;
}) => {
  const t = useTranslations("admin.system.navigation.fields");
  const issueMessage = useIssueMessage();
  const id = React.useId();
  const locales = getVitNodeConfig().i18n.locales.map(locale => locale.code);
  const unprefixed = pathWithoutLocalePrefix(value, locales);
  const messages = issues
    // A half-typed URL is not wrong yet: say so once the field is left.
    .filter(
      issue =>
        revealed ||
        (issue.code !== "href_empty" && issue.code !== "href_invalid"),
    )
    .map(issueMessage);
  const trimmed = value.trim();
  let example = t("href_hint");
  if (trimmed.startsWith("/")) example = t("href_internal");
  else if (/^https?:/i.test(trimmed)) example = t("href_external");

  return (
    <div className="flex flex-col gap-2" data-invalid={messages.length > 0}>
      <Label htmlFor={id}>{t("href")}</Label>
      <InputGroup>
        <InputGroupInput
          aria-describedby={`${id}-desc${messages.length > 0 ? ` ${id}-error` : ""}`}
          aria-invalid={messages.length > 0 || undefined}
          autoCapitalize="off"
          autoComplete="off"
          id={id}
          inputMode="url"
          onBlur={onBlur}
          onChange={event => {
            onChange(event.target.value);
          }}
          placeholder="/forum"
          spellCheck={false}
          value={value}
        />
      </InputGroup>
      <div
        className="text-muted-foreground flex flex-col items-start gap-1 text-sm leading-relaxed"
        id={`${id}-desc`}
      >
        <p>{example}</p>
        {unprefixed ? (
          <>
            <p>{t("href_locale_prefix")}</p>
            <Button
              onClick={() => {
                onChange(unprefixed);
              }}
              size="xs"
              type="button"
              variant="outline"
            >
              <MagicWandIcon aria-hidden="true" weight="duotone" />
              {t("href_use_unprefixed", { path: unprefixed })}
            </Button>
          </>
        ) : null}
      </div>
      <FieldMessages id={`${id}-error`} messages={messages} />
    </div>
  );
};

/**
 * The icon, picked from the navigation icon catalog with the shared icon
 * picker, or none (the remove button).
 */
export const NavigationIconField = ({
  description,
  issues,
  onChange,
  placeholder,
  value,
}: {
  description?: string;
  issues: readonly SiteNavigationIssue[];
  onChange: (value: null | string) => void;
  /** What "no icon" means for this row. Defaults to "No icon". */
  placeholder?: string;
  value: null | string;
}) => {
  const t = useTranslations("admin.system.navigation.fields");
  const issueMessage = useIssueMessage();
  const id = React.useId();
  const messages = issues.map(issueMessage);

  return (
    <div className="flex flex-col gap-2">
      <Label id={`${id}-label`}>{t("icon")}</Label>
      <EmojiIconPicker
        allow={ICON_ONLY}
        allowRemove
        aria-describedby={messages.length > 0 ? `${id}-error` : undefined}
        aria-invalid={messages.length > 0 || undefined}
        aria-labelledby={`${id}-label`}
        className="sm:w-64"
        icons={SITE_NAVIGATION_ICON_IDS}
        iconWeights={NAVIGATION_ICON_WEIGHTS}
        onChange={next => {
          onChange(next?.type === "icon" ? next.value : null);
        }}
        placeholder={placeholder ?? t("icon_none")}
        value={value ? { type: "icon", value } : undefined}
      />
      {description ? (
        <p className="text-muted-foreground text-sm leading-relaxed">
          {description}
        </p>
      ) : null}
      <FieldMessages id={`${id}-error`} messages={messages} />
    </div>
  );
};

export const NavigationNewTabField = ({
  onChange,
  value,
}: {
  onChange: (value: boolean) => void;
  value: boolean;
}) => {
  const t = useTranslations("admin.system.navigation.fields");
  const id = React.useId();

  return (
    <div className="flex items-center gap-3">
      <Switch
        aria-label={t("new_tab")}
        checked={value}
        id={id}
        onCheckedChange={checked => {
          onChange(checked);
        }}
      />
      <Label htmlFor={id}>{t("new_tab")}</Label>
    </div>
  );
};
