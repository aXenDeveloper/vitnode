import { getBy, useSelector } from "@tanstack/react-form";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import type { ItemAutoFormComponentProps } from "@/components/form/auto-form";

import { AutoFormDesc } from "@/components/form/common/desc";
import { AutoFormLabel } from "@/components/form/common/label";
import { SettingsHighlight } from "@/components/settings-panel/search";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import {
  FormControl,
  FormMessage,
  useFormApi,
  useFormField,
} from "@/components/ui/form";
import {
  NumberField,
  NumberFieldDecrement,
  NumberFieldGroup,
  NumberFieldIncrement,
  NumberFieldInput,
} from "@/components/ui/number-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

/** The matching label or description for a parent row or one of its children. */
export const SettingSearchMatch = React.createContext<string | undefined>(
  undefined,
);

/** Compares form values by content, treating `undefined` and `null` alike. */
export const sameValue = (a: unknown, b: unknown) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Whether the field's value differs from the one the form opened with. */
const useFieldChanged = (name: string) => {
  const { form } = useFormApi();

  return useSelector(
    form.store,
    // `isDefaultValue` is what updates after a save: the new defaults alone
    // do not run this selector again.
    state =>
      !state.isDefaultValue &&
      !sameValue(
        getBy(state.values, name),
        getBy(form.options.defaultValues, name),
      ),
  );
};

/**
 * The amber bar beside a changed row. It sits in the card's padding and is as
 * tall as the row's content, so it never meets the card's rounded corners or a
 * divider. A transition, not a keyframe, so
 * flipping a switch back mid-animation reverses smoothly; it grows in from
 * half height and leaves a little faster than it came.
 */
const ChangeBar = ({ on }: { on: boolean }) => (
  <span
    aria-hidden
    className="ease-fluid bg-warn pointer-events-none absolute inset-y-4 -start-2 w-0.5 origin-center scale-y-50 rounded-full opacity-0 transition-[opacity,scale] duration-150 data-on:scale-y-100 data-on:opacity-100 data-on:duration-200 motion-reduce:scale-y-100 sm:-start-2.5"
    data-on={on ? "" : undefined}
  />
);

/**
 * One settings row: label and description on the left, the control on the
 * right, the field's error under both, and the fields a switch unlocks below
 * it, indented. A changed value draws the amber bar beside the row.
 */
const SettingRow = ({
  align = "center",
  children,
  control,
  description,
  inline = true,
  label,
  media,
  message = true,
  nested,
  nestedIndent = true,
  nestedOpen = false,
  stacked = false,
}: {
  /** Where the text sits beside a tall control. Defaults to `center`. */
  align?: "center" | "start";
  children?: React.ReactNode;
  control: React.ReactNode;
  description?: React.ReactNode;
  /** Keeps a small control (a switch) beside the text on phones too. */
  inline?: boolean;
  label: string;
  /** Shown before the text, e.g. an AI action's icon. */
  media?: React.ReactNode;
  /** Off when the control renders the field's error itself. */
  message?: boolean;
  /** Rendered under the row inside a collapsible panel: the fields this one unlocks. */
  nested?: React.ReactNode;
  /** Indents `nested` under the row. Defaults to `true`. */
  nestedIndent?: boolean;
  /** Whether the `nested` panel is expanded. */
  nestedOpen?: boolean;
  /** Keeps the control under the text, at the row's full width. */
  stacked?: boolean;
}) => {
  const t = useTranslations("admin.settings_editor");
  const { name } = useFormField();
  const changed = useFieldChanged(name);
  const match = React.use(SettingSearchMatch);
  const showNestedMatch =
    nested &&
    !nestedOpen &&
    match &&
    !label.includes(match) &&
    !(typeof description === "string" && description.includes(match));

  return (
    <div className="flex flex-col">
      <div
        className={cn(
          "relative flex gap-3 py-4",
          stacked
            ? "flex-col"
            : [
                "@xl/setting-row:gap-8",
                align === "start"
                  ? "@xl/setting-row:items-start"
                  : "@xl/setting-row:items-center",
                inline
                  ? "flex-row items-center"
                  : "flex-col @xl/setting-row:flex-row",
              ],
        )}
      >
        <ChangeBar on={changed} />
        <div className="flex min-w-0 flex-1 gap-3">
          {media}
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <AutoFormLabel className="text-sm leading-snug font-medium">
              {/* One flex item, so a marked part is not pushed from its word. */}
              <span>
                <SettingsHighlight text={label} />
              </span>
              {changed && (
                <span className="sr-only"> ({t("unsaved_mark")})</span>
              )}
            </AutoFormLabel>
            {(!!description || showNestedMatch) && (
              <AutoFormDesc className="leading-relaxed text-pretty">
                {typeof description === "string" ? (
                  <SettingsHighlight text={description} />
                ) : (
                  description
                )}
                {showNestedMatch && (
                  <span className="block">
                    <SettingsHighlight text={match} />
                  </span>
                )}
              </AutoFormDesc>
            )}
          </div>
        </div>
        {stacked ? (
          control
        ) : (
          <div className="flex shrink-0 items-center @xl/setting-row:justify-end">
            {control}
          </div>
        )}
      </div>
      {children}
      {message && <FormMessage className="pb-3" />}
      {nested && (
        // The negative horizontal bleed keeps the row's change bar and
        // focus rings unclipped while the panel animates.
        <Collapsible open={nestedOpen}>
          <CollapsibleContent className="group/nested ease-fluid -mx-4 h-(--collapsible-panel-height) overflow-hidden px-4 transition-[height,opacity] duration-200 data-ending-style:h-0 data-ending-style:opacity-0 data-ending-style:duration-150 data-starting-style:h-0 data-starting-style:opacity-0 motion-reduce:transition-none @xl/setting-row:-mx-5 @xl/setting-row:px-5">
            <div className="border-t">
              <div
                className={cn(
                  "ease-fluid flex flex-col transition-transform duration-200 group-data-ending-style/nested:-translate-y-1 group-data-ending-style/nested:duration-150 group-data-starting-style/nested:-translate-y-1 motion-reduce:transition-none [&>[data-slot=field]+[data-slot=field]]:border-t",
                  nestedIndent && "ps-5",
                )}
              >
                {nested}
              </div>
            </div>
          </CollapsibleContent>
        </Collapsible>
      )}
    </div>
  );
};

type RowFieldProps = ItemAutoFormComponentProps & {
  /** Overrides the schema's `.describe()` text. */
  description?: React.ReactNode;
  label: string;
};

/**
 * A switch row; its `children` (nested fields) expand while the switch matches
 * `openWhen` (default `true`).
 */
export const SettingSwitchField = ({
  children,
  description,
  field,
  label,
  nestedIndent = true,
  openWhen = true,
}: RowFieldProps & {
  /** Indents the nested fields under the row. Defaults to `true`. */
  nestedIndent?: boolean;
  /** Switch value that expands `children`. Defaults to `true`. */
  openWhen?: boolean;
}) => {
  const isOn = field.value === true;

  return (
    <SettingRow
      control={
        <FormControl>
          <Switch
            checked={isOn}
            onCheckedChange={checked => {
              field.onChange(checked);
            }}
          />
        </FormControl>
      }
      description={description}
      label={label}
      nested={children}
      nestedIndent={nestedIndent}
      nestedOpen={isOn === openWhen}
    />
  );
};

/**
 * A number row. With `unlimitedLabel` the value is nullable: the checkbox
 * stores `null` and the number comes back when it is unticked.
 */
export const SettingNumberField = ({
  description,
  field,
  label,
  max,
  min,
  resumeValue = min ?? 0,
  step = 1,
  unitLabel,
  unlimitedLabel,
}: RowFieldProps & {
  max?: number;
  min?: number;
  /** The number restored when "unlimited" is unticked with no earlier value. */
  resumeValue?: number;
  step?: number;
  /** Shown after the number; leave it out when the label names the unit. */
  unitLabel?: string;
  unlimitedLabel?: string;
}) => {
  const { formItemId } = useFormField();
  const checkboxId = React.useId();
  const isUnlimited = field.value === null;
  const lastNumber = React.useRef(
    typeof field.value === "number" ? field.value : resumeValue,
  );

  return (
    <SettingRow
      control={
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {!!unlimitedLabel && (
            <label
              className="flex cursor-pointer items-center gap-2 text-sm"
              htmlFor={checkboxId}
            >
              <Checkbox
                checked={isUnlimited}
                id={checkboxId}
                onCheckedChange={checked => {
                  field.onChange(checked ? null : lastNumber.current);
                }}
              />
              {unlimitedLabel}
            </label>
          )}
          <NumberField
            className="w-40"
            disabled={isUnlimited}
            id={formItemId}
            max={max}
            min={min}
            name={field.name}
            onValueChange={value => {
              const next = value ?? min ?? 0;
              lastNumber.current = next;
              field.onChange(next);
            }}
            step={step}
            value={typeof field.value === "number" ? field.value : null}
          >
            <NumberFieldGroup>
              <NumberFieldDecrement />
              <FormControl>
                <NumberFieldInput onBlur={field.onBlur} placeholder="∞" />
              </FormControl>
              <NumberFieldIncrement />
            </NumberFieldGroup>
          </NumberField>
          {!!unitLabel && (
            <span className="text-muted-foreground text-sm whitespace-nowrap">
              {unitLabel}
            </span>
          )}
        </div>
      }
      description={description}
      inline={false}
      label={label}
    />
  );
};

/**
 * A row around any AutoForm control rendered without its own label, such as
 * `AutoFormInput`, `AutoFormColor` or `AutoFormEmojiIcon`.
 */
export const SettingControlField = ({
  align,
  control,
  controlClassName,
  description,
  label,
  message = false,
}: Pick<RowFieldProps, "description" | "label"> & {
  /** `start` keeps the label at the top of a tall control. */
  align?: "center" | "start";
  control: React.ReactNode;
  /** Arranges the control's own parts, e.g. a language picker beside the input. */
  controlClassName?: string;
  /** Turn it on for a control that does not render the field's error itself. */
  message?: boolean;
}) => (
  <SettingRow
    align={align}
    control={
      <div
        className={cn(
          "w-full @xl/setting-row:w-64 @2xl/setting-row:w-80",
          controlClassName,
        )}
      >
        {control}
      </div>
    }
    description={description}
    inline={false}
    label={label}
    message={message}
  />
);

/**
 * A row for a control too large for the right edge, such as a list editor: it
 * sits under the label, at the card's full width.
 */
export const SettingBlockField = ({
  control,
  description,
  label,
}: Pick<RowFieldProps, "description" | "label"> & {
  control: React.ReactNode;
}) => (
  <SettingRow
    control={<div className="min-w-0">{control}</div>}
    description={description}
    label={label}
    message={false}
    stacked
  />
);

/**
 * For a multi-language input or textarea: the language picker sits on the
 * input's line, before it, instead of hanging above it; the input takes the
 * rest.
 */
export const MULTI_LANG_INLINE_CLASS_NAME =
  "flex flex-wrap items-center gap-2 *:data-[slot=auto-form-multi-lang-label]:shrink-0 [&_[data-slot=auto-form-multi-lang-label]>div]:ms-0 [&_[data-slot=auto-form-multi-lang-label]>div]:my-0 *:data-[slot=input]:min-w-0 *:data-[slot=input]:flex-1 *:data-[slot=input-group]:min-w-0 *:data-[slot=input-group]:flex-1 *:data-[slot=textarea]:min-w-0 *:data-[slot=textarea]:flex-1 *:data-[slot=field-error]:basis-full *:data-[slot=auto-form-desc]:basis-full @xl/setting-row:w-72 @2xl/setting-row:w-96";

/** A quiet select row; `children` (nested fields) show while `isOpenWhen` holds. */
export const SettingSelectField = ({
  children,
  description,
  field,
  items,
  label,
  media,
  openWhen,
}: RowFieldProps & {
  items: { label: string; value: string }[];
  /** Shown before the text; gets the current value. */
  media?: (value: null | string) => React.ReactNode;
  openWhen?: string;
}) => {
  const value = typeof field.value === "string" ? field.value : null;

  return (
    <SettingRow
      control={
        <Select
          items={items}
          onValueChange={next => {
            field.onChange(next);
          }}
          value={value}
        >
          <FormControl>
            <SelectTrigger
              className="border-transparent bg-transparent shadow-none @max-xl/setting-row:-ms-2.5 dark:bg-transparent"
              onBlur={field.onBlur}
            >
              <SelectValue />
            </SelectTrigger>
          </FormControl>
          <SelectContent align="end">
            {items.map(item => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      }
      description={description}
      inline={false}
      label={label}
      media={media?.(value)}
      nested={openWhen !== undefined ? children : undefined}
      nestedOpen={openWhen !== undefined && value === openWhen}
    />
  );
};
