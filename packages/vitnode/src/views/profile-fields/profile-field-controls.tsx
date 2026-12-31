import type {
  ProfileFieldValue,
  ProfileFieldValueError,
} from "@vitnode/api/lib/profile-fields/contract";
import type { ProfileFieldFormField } from "@vitnode/api/lib/profile-fields/form";

import { GlobeIcon, WarningCircleIcon } from "@phosphor-icons/react/ssr";
import {
  isEmptyProfileFieldValue,
  profileFieldMaxLength,
  validateProfileFieldValue,
} from "@vitnode/api/lib/profile-fields/values";
import { lazy, Suspense } from "react";
import { useLocale, useTranslations } from "use-intl";
import { z } from "zod";

import type { ItemAutoFormComponentProps } from "@/components/form/auto-form";

import { AutoFormDesc } from "@/components/form/common/desc";
import { AutoFormLabel } from "@/components/form/common/label";
import { AutoFormCheckbox } from "@/components/form/fields/checkbox";
import { AutoFormCombobox } from "@/components/form/fields/combobox";
import { AutoFormInput } from "@/components/form/fields/input";
import { AutoFormSwitch } from "@/components/form/fields/switch";
import { AutoFormTextarea } from "@/components/form/fields/textarea";
import { Badge } from "@/components/ui/badge";
import { InputGroupAddon } from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";

import { ProfileFieldAudienceBadge } from "./profile-field-audience-badge";
import { ProfileFieldValue as ProfileFieldValueText } from "./profile-field-value";
import { resolveProfileFieldText } from "./profile-fields-query";

// Only load the calendar and numeric stepper for profiles that use them.
const AutoFormDatePicker = lazy(async () => ({
  default: (await import("@/components/form/fields/date-picker"))
    .AutoFormDatePicker,
}));
const AutoFormNumber = lazy(async () => ({
  default: (await import("@/components/form/fields/number")).AutoFormNumber,
}));

/** The AutoForm key of a custom field: `pf_12`. */
export const profileFieldFormKey = (id: number): string => `pf_${id}`;

type FormValue = boolean | null | number | string | string[] | undefined;

/** The stored answer as the field's control holds it. */
export const toProfileFieldFormValue = (
  field: Pick<ProfileFieldFormField, "type" | "value">,
): FormValue => {
  const { type, value } = field;
  switch (type) {
    case "checkbox":
      return typeof value === "boolean" ? value : null;
    case "date":
    case "select":
      return typeof value === "string" ? value : undefined;
    case "integer":
      return typeof value === "number" ? value : null;
    case "multiselect":
      return Array.isArray(value) ? value : [];
    default:
      return typeof value === "string" ? value : "";
  }
};

/** A control's value as the API takes it; `null` clears the answer. */
export const fromProfileFieldFormValue = (
  field: Pick<ProfileFieldFormField, "type">,
  value: unknown,
): null | ProfileFieldValue => {
  if (field.type === "checkbox") {
    return typeof value === "boolean" ? value : null;
  }
  if (isEmptyProfileFieldValue(value)) return null;

  return value as ProfileFieldValue;
};

/**
 * Zod entries for the editable custom fields, defaulting to their stored
 * answers (or `draft`, a valid unsaved value kept across a schema refresh).
 * Validation is the API's own `validateProfileFieldValue`, so the form and
 * the server agree; required only applies to fields the editor may change.
 */
export const profileFieldFormShape = ({
  draft = {},
  enforceRequired,
  fields,
  message,
}: {
  draft?: Record<string, unknown>;
  enforceRequired: boolean;
  fields: ProfileFieldFormField[];
  /** The translated text of a validation code; `max` is the length limit. */
  message: (code: ProfileFieldValueError, max: number) => string;
}): Record<string, z.ZodType> =>
  Object.fromEntries(
    fields
      .filter(field => field.access === "editable")
      .map(field => {
        const key = profileFieldFormKey(field.id);
        const initial =
          key in draft ? draft[key] : toProfileFieldFormValue(field);

        return [
          key,
          z
            .unknown()
            .superRefine((value, context) => {
              const raw = fromProfileFieldFormValue(field, value);
              if (raw === null) {
                // An untouched switch reads as off, so it is saved as "No".
                if (
                  enforceRequired &&
                  field.required &&
                  field.type !== "checkbox"
                ) {
                  context.addIssue({
                    code: "custom",
                    message: message("required", 0),
                  });
                }

                return;
              }
              const result = validateProfileFieldValue(field, raw, {
                previous: field.value,
              });
              if (!result.ok) {
                context.addIssue({
                  code: "custom",
                  message: message(result.error, profileFieldMaxLength(field)),
                });
              }
            })
            // AutoForm reads JSON Schema defaults. Parsing must keep a cleared
            // date or selection empty instead of restoring the saved answer.
            .meta({ default: initial ?? null }),
        ];
      }),
  );

/**
 * Answers that changed, by field id, ready for the API's `values`. With
 * `enforceRequired`, a required switch nobody touched is answered "No", as it
 * looks; otherwise it stays unanswered.
 */
export const profileFieldChanges = (
  fields: ProfileFieldFormField[],
  values: Record<string, unknown>,
  { enforceRequired = false }: { enforceRequired?: boolean } = {},
): Record<string, null | ProfileFieldValue> =>
  Object.fromEntries(
    fields
      .filter(field => field.access === "editable")
      .flatMap(field => {
        const answer = fromProfileFieldFormValue(
          field,
          values[profileFieldFormKey(field.id)],
        );
        const next =
          answer === null &&
          enforceRequired &&
          field.required &&
          field.type === "checkbox"
            ? false
            : answer;
        const before = isEmptyProfileFieldValue(field.value)
          ? null
          : field.value;

        return JSON.stringify(next) === JSON.stringify(before)
          ? []
          : [[String(field.id), next]];
      }),
  );

const FieldMarks = ({ field }: { field: ProfileFieldFormField }) => {
  const t = useTranslations("core.profile_fields");

  return (
    <span className="flex items-center gap-1.5">
      {field.missing ? (
        <Badge variant="warning">
          <WarningCircleIcon aria-hidden weight="duotone" />
          {t("missing")}
        </Badge>
      ) : null}
      <ProfileFieldAudienceBadge audience={field.audience} />
    </span>
  );
};

type FieldControlProps = ItemAutoFormComponentProps & {
  description: string | undefined;
  label: string;
};

/** A date or a whole number, with the label in place while its control loads. */
const LazyFieldControl = ({
  field: definition,
  props,
}: {
  field: ProfileFieldFormField;
  props: FieldControlProps;
}) => {
  const isDate = definition.type === "date";

  return (
    <Suspense
      fallback={
        <>
          <AutoFormLabel
            isOptional={!definition.required}
            labelRight={props.labelRight}
          >
            {props.label}
          </AutoFormLabel>
          <Skeleton className={isDate ? "h-10 w-full" : "h-10 w-48"} />
          {props.description && (
            <AutoFormDesc>{props.description}</AutoFormDesc>
          )}
        </>
      }
    >
      {isDate ? (
        <AutoFormDatePicker {...props} />
      ) : (
        <AutoFormNumber
          {...props}
          max={definition.settings.maxValue ?? undefined}
          min={definition.settings.minValue ?? undefined}
          step={1}
        />
      )}
    </Suspense>
  );
};

const ChoiceFieldControl = ({
  field: definition,
  props,
}: {
  field: ProfileFieldFormField;
  props: FieldControlProps;
}) => {
  const t = useTranslations("core.profile_fields");
  const locale = useLocale();
  const options = (definition.settings.options ?? []).map(option => ({
    label:
      resolveProfileFieldText(option.label, locale) +
      (option.archived ? ` (${t("archived_option")})` : ""),
    value: option.id,
  }));
  const choice = {
    ...props,
    labels: options,
    otherProps: {
      ...props.otherProps,
      enum: options.map(option => option.value),
    },
  };

  return definition.type === "multiselect" ? (
    <AutoFormCombobox {...choice} multiple />
  ) : (
    <AutoFormCombobox {...choice} showClear={!definition.required} />
  );
};

const FieldControl = ({
  field: definition,
  props,
}: {
  field: ProfileFieldFormField;
  props: ItemAutoFormComponentProps;
}) => {
  const locale = useLocale();
  const shared: FieldControlProps = {
    ...props,
    description:
      resolveProfileFieldText(definition.description, locale) || undefined,
    label: resolveProfileFieldText(definition.label, locale),
    labelRight: <FieldMarks field={definition} />,
    otherProps: { ...props.otherProps, isOptional: !definition.required },
  };

  switch (definition.type) {
    case "checkbox":
      return <AutoFormSwitch {...shared} />;
    case "date":
    case "integer":
      return <LazyFieldControl field={definition} props={shared} />;
    case "multiselect":
    case "select":
      return <ChoiceFieldControl field={definition} props={shared} />;
    case "textarea":
      return (
        <AutoFormTextarea
          {...shared}
          maxLength={profileFieldMaxLength(definition)}
        />
      );
    case "url":
      return (
        <AutoFormInput
          {...shared}
          autoComplete="url"
          inputMode="url"
          maxLength={profileFieldMaxLength(definition)}
          placeholder="https://"
          type="url"
        >
          <InputGroupAddon>
            <GlobeIcon aria-hidden weight="duotone" />
          </InputGroupAddon>
        </AutoFormInput>
      );
    default:
      return (
        <AutoFormInput
          {...shared}
          autoComplete="off"
          maxLength={profileFieldMaxLength(definition)}
        />
      );
  }
};

/** AutoForm `fields` entries for the editable custom fields. */
export const profileFieldFormItems = (fields: ProfileFieldFormField[]) =>
  fields
    .filter(field => field.access === "editable")
    .map(field => ({
      component: (props: ItemAutoFormComponentProps) => (
        <FieldControl field={field} props={props} />
      ),
      id: profileFieldFormKey(field.id),
    }));

/** A custom field the editor may only read, with the reason. */
export const ReadonlyProfileField = ({
  field,
}: {
  field: ProfileFieldFormField;
}) => {
  const t = useTranslations("core.profile_fields");
  const locale = useLocale();
  const id = `profile-field-${field.id}`;

  return (
    <div aria-labelledby={id} className="flex flex-col gap-1.5" role="group">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium" id={id}>
          {resolveProfileFieldText(field.label, locale)}
        </span>
        <ProfileFieldAudienceBadge audience={field.audience} />
      </div>
      <p className="text-sm leading-relaxed">
        {isEmptyProfileFieldValue(field.value) || field.value === null ? (
          <span className="text-muted-foreground">{t("not_set")}</span>
        ) : (
          <ProfileFieldValueText
            field={{
              choices: (field.settings.options ?? []).map(option => ({
                id: option.id,
                label: option.label,
              })),
              type: field.type,
              value: field.value,
            }}
          />
        )}
      </p>
      {field.readonlyReason ? (
        <p className="text-muted-foreground text-xs leading-relaxed">
          {t(`readonly.${field.readonlyReason}`)}
        </p>
      ) : null}
    </div>
  );
};

/** The AutoForm key of a "show my answer to the wider audience" checkbox. */
export const profileFieldConfirmKey = (id: number): string => `pfc_${id}`;

/** Fields whose stored answer is narrower than the field now is. */
const pendingConfirmations = (fields: ProfileFieldFormField[]) =>
  fields.filter(
    field => field.pendingAudience && !isEmptyProfileFieldValue(field.value),
  );

/** Zod entries for the audience confirmations, unchecked by default. */
export const profileFieldConfirmShape = (
  fields: ProfileFieldFormField[],
): Record<string, z.ZodType> =>
  Object.fromEntries(
    pendingConfirmations(fields).map(field => [
      profileFieldConfirmKey(field.id),
      z.boolean().default(false),
    ]),
  );

const ConfirmAudience = ({
  field,
  props,
}: {
  field: ProfileFieldFormField;
  props: ItemAutoFormComponentProps;
}) => {
  const t = useTranslations("core.profile_fields");
  const tAudience = useTranslations("core.profile_fields.audience");
  const locale = useLocale();

  return (
    <AutoFormCheckbox
      {...props}
      description={t("confirm_audience_desc", {
        field: resolveProfileFieldText(field.label, locale),
      })}
      label={t("confirm_audience", { audience: tAudience(field.audience) })}
    />
  );
};

/** AutoForm `fields` entries for the audience confirmations. */
export const profileFieldConfirmItems = (fields: ProfileFieldFormField[]) =>
  pendingConfirmations(fields).map(field => ({
    component: (props: ItemAutoFormComponentProps) => (
      <ConfirmAudience field={field} props={props} />
    ),
    id: profileFieldConfirmKey(field.id),
  }));

/** Field ids the member agreed to show to the field's current audience. */
export const confirmedProfileFieldIds = (
  fields: ProfileFieldFormField[],
  values: Record<string, unknown>,
): number[] =>
  pendingConfirmations(fields)
    .filter(field => values[profileFieldConfirmKey(field.id)] === true)
    .map(field => field.id);
