import type {
  SiteSettingsTextField,
  SiteTextGuidance,
} from "@vitnode/api/lib/site-settings";

import {
  findLangValue,
  upsertLangValue,
} from "@vitnode/api/lib/helpers/multi-lang";
import { siteTextGuidance } from "@vitnode/api/lib/site-settings";
import { cn } from "cn";
import { RotateCcwIcon } from "lucide-react";
import { useTranslations } from "use-intl";

import type { ItemAutoFormComponentProps } from "@/components/form/auto-form";

import { AutoFormDesc } from "@/components/form/common/desc";
import { AutoFormLabel } from "@/components/form/common/label";
import { MultiLangLabel } from "@/components/form/fields/multi-lang";
import { useLanguages } from "@/components/languages-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormControl, FormMessage } from "@/components/ui/form";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
  InputGroupTextarea,
} from "@/components/ui/input-group";
import { getVitNodeConfig } from "@/vitnode.config";

import type {
  InheritableTranslatedValue,
  InheritableValue,
} from "./general-model";

import { inheritedTranslated } from "./general-model";
import { useGeneralLanguage } from "./preview-language";

const stateClassName = (state: SiteTextGuidance["state"]) =>
  cn(
    "tabular-nums",
    state === "long" || state === "short" ? "text-warn" : undefined,
    state === "over_limit" ? "text-destructive" : undefined,
  );

/**
 * The compact `count/max` shown at the end of the input group. Visual only:
 * the full sentence lives in {@link TextGuidance}, inside the field's
 * description, so screen readers hear it there on focus.
 */
const TextCount = ({ guidance }: { guidance: SiteTextGuidance }) => {
  const t = useTranslations("admin.system.general.counter");

  return (
    <InputGroupText
      aria-hidden="true"
      className={stateClassName(guidance.state)}
      data-state={guidance.state}
    >
      {t("count_compact", {
        count: guidance.count,
        max: guidance.recommendedMax,
      })}
    </InputGroupText>
  );
};

/**
 * The helper line under a text field: the count against the recommendation
 * (screen-reader only, since {@link TextCount} shows it in the input) and a
 * hint when the text is outside the recommendation. It is part of the field's description
 * (`aria-describedby`), never a live region, so a screen reader hears it on
 * focus rather than on every keystroke.
 */
const TextGuidance = ({
  field,
  guidance,
  inherit,
}: {
  field: SiteSettingsTextField;
  guidance: SiteTextGuidance;
  inherit: boolean;
}) => {
  const t = useTranslations("admin.system.general.counter");
  const { count, recommendedMax, recommendedMin, state } = guidance;

  let line: string;
  if (state === "empty") {
    line = inherit
      ? t("empty_inherited", { max: recommendedMax })
      : t("empty", { max: recommendedMax });
  } else if (recommendedMin === undefined) {
    line = t("count", { count, max: recommendedMax });
  } else {
    line = t("count_range", {
      count,
      max: recommendedMax,
      min: recommendedMin,
    });
  }

  let hint: null | string = null;
  if (state === "long" && !inherit) hint = t(`hint_long.${field}`);
  if (state === "short" && !inherit) hint = t(`hint_short.${field}`);
  if (state === "long" && inherit) hint = t("inherited_long");

  return (
    <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
      <span className="sr-only">{line}</span>
      {hint ? <span>{hint}</span> : null}
    </span>
  );
};

/** The "From config" badge, or a button back to the config value. */
export const InheritControl = ({
  inherit,
  onUseDefault,
}: {
  inherit: boolean;
  onUseDefault: () => void;
}) => {
  const t = useTranslations("admin.system.general.inherit");

  return inherit ? (
    <Badge variant="secondary">{t("from_config")}</Badge>
  ) : (
    <Button onClick={onUseDefault} size="xs" type="button" variant="ghost">
      <RotateCcwIcon aria-hidden="true" />
      {t("use_default")}
    </Button>
  );
};

type InheritableTextFieldProps = ItemAutoFormComponentProps & {
  /** The config value restored by "Use config default". */
  defaultValue: string;
  /** Shown under the field, above the counter; in place of `description`. */
  help?: React.ReactNode;
  kind: SiteSettingsTextField;
  multiline?: boolean;
  /** Whether the config value can be cleared (an optional text). */
  optional?: boolean;
  /** Shown before the input, e.g. `@` for an X profile. */
  prefix?: string;
};

/** The input, its counter, description, hints and error: shared by both kinds. */
const TextFieldBody = ({
  cleared,
  description,
  help,
  inherit,
  kind,
  multiline,
  name,
  onBlur,
  onChange,
  placeholder,
  prefix,
  value,
}: {
  cleared: boolean;
  description?: React.ReactNode;
  help?: React.ReactNode;
  inherit: boolean;
  kind: SiteSettingsTextField;
  multiline?: boolean;
  name: string;
  onBlur: () => void;
  onChange: (value: string) => void;
  placeholder?: string;
  prefix?: string;
  value: string;
}) => {
  const t = useTranslations("admin.system.general.inherit");
  const inputProps = {
    autoComplete: "off",
    name,
    onBlur,
    placeholder,
    spellCheck: kind === "description",
    value,
  };
  const guidance = siteTextGuidance(kind, value);
  // Mirrors when TextGuidance shows a hint. Without one, the description
  // holds only the screen-reader count and takes no space.
  const hasVisibleText =
    !!(help ?? description) ||
    cleared ||
    guidance.state === "long" ||
    (guidance.state === "short" && !inherit);

  return (
    <>
      <InputGroup>
        {multiline ? (
          <FormControl>
            <InputGroupTextarea
              {...inputProps}
              className="min-h-20"
              onChange={event => {
                onChange(event.target.value);
              }}
            />
          </FormControl>
        ) : (
          <FormControl>
            <InputGroupInput
              {...inputProps}
              onChange={event => {
                onChange(event.target.value);
              }}
            />
          </FormControl>
        )}
        {prefix && !multiline ? (
          <InputGroupAddon>
            <InputGroupText>{prefix}</InputGroupText>
          </InputGroupAddon>
        ) : null}
        <InputGroupAddon
          align={multiline ? "block-end" : "inline-end"}
          className={multiline ? "justify-end" : undefined}
        >
          <TextCount guidance={guidance} />
        </InputGroupAddon>
      </InputGroup>

      <AutoFormDesc
        className={cn(
          "flex flex-col gap-1 leading-relaxed",
          hasVisibleText ? undefined : "sr-only",
        )}
      >
        {help ?? description}
        {cleared ? <span>{t("cleared")}</span> : null}
        <TextGuidance field={kind} guidance={guidance} inherit={inherit} />
      </AutoFormDesc>
      <FormMessage />
    </>
  );
};

/** A text kept as one value for every language: the X profile. */
const PlainTextField = ({
  defaultValue,
  field,
  label,
  optional,
  tip,
  ...props
}: InheritableTextFieldProps) => {
  const current = field.value as InheritableValue;

  return (
    <>
      <div className="flex min-h-6 flex-wrap items-center justify-between gap-2">
        <AutoFormLabel isOptional={optional} tip={tip}>
          {label}
        </AutoFormLabel>
        <InheritControl
          inherit={current.inherit}
          onUseDefault={() => {
            field.onChange({
              inherit: true,
              value: defaultValue,
            } satisfies InheritableValue);
          }}
        />
      </div>
      <TextFieldBody
        {...props}
        cleared={!!optional && !current.inherit && current.value.trim() === ""}
        inherit={current.inherit}
        name={field.name}
        onBlur={field.onBlur}
        onChange={value => {
          field.onChange({ inherit: false, value } satisfies InheritableValue);
        }}
        value={current.value}
      />
    </>
  );
};

/**
 * A text saved per language. The language switcher by the label is shared by
 * the whole screen (see {@link useGeneralLanguage}). A language left blank
 * falls back to the default language, shown as the placeholder.
 */
const TranslatedTextField = ({
  defaultValue,
  field,
  label,
  optional,
  tip,
  ...props
}: InheritableTextFieldProps) => {
  const current = field.value as InheritableTranslatedValue;
  const languages = useLanguages();
  const { language, setLanguage } = useGeneralLanguage();
  const { defaultLocale } = getVitNodeConfig().i18n;
  const selected = languages.some(item => item.code === language)
    ? language
    : (languages[0]?.code ?? defaultLocale);
  const value = findLangValue(current.value, selected) ?? "";
  const fallback =
    findLangValue(current.value, defaultLocale)?.trim() ??
    current.value.find(item => item.value.trim() !== "")?.value ??
    defaultValue;

  return (
    <>
      <MultiLangLabel
        canSelect={languages.length > 1}
        isOptional={optional}
        label={label}
        labelRight={
          <InheritControl
            inherit={current.inherit}
            onUseDefault={() => {
              field.onChange(inheritedTranslated(defaultValue, defaultLocale));
            }}
          />
        }
        languages={languages}
        onSelect={setLanguage}
        selected={selected}
        tip={tip}
      />
      <TextFieldBody
        {...props}
        cleared={
          !!optional &&
          !current.inherit &&
          current.value.every(item => item.value.trim() === "")
        }
        inherit={current.inherit}
        name={field.name}
        onBlur={field.onBlur}
        onChange={next => {
          field.onChange({
            inherit: false,
            value: upsertLangValue(current.value, selected, next),
          } satisfies InheritableTranslatedValue);
        }}
        placeholder={value === "" && fallback ? fallback : undefined}
        value={value}
      />
    </>
  );
};

/**
 * A site text that inherits the config value until edited. Typing turns it
 * into an override; "Use config default" brings the config value back. An
 * optional text emptied on purpose is an explicit clear, distinct from
 * inheriting. Never truncates: a text over the limit stays in the draft
 * with an error until it is shortened. The site name, short name, home title
 * and description are edited per language; the X profile is one value.
 */
export const InheritableTextField = (props: InheritableTextFieldProps) =>
  Array.isArray((props.field.value as { value: unknown }).value) ? (
    <TranslatedTextField {...props} />
  ) : (
    <PlainTextField {...props} />
  );
