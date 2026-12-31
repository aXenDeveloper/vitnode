import type { InputParams } from "@vitnode/api/lib/helpers/auto-form";

import { PlusIcon, TrashIcon } from "@phosphor-icons/react/ssr";
import { getBy, useSelector } from "@tanstack/react-form";
import { getNestedParam } from "@vitnode/api/lib/helpers/auto-form";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import type { ItemAutoFormComponentProps } from "../auto-form";

import { Button } from "../../ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLegend,
  FieldSet,
} from "../../ui/field";
import {
  FormField,
  pushFormFieldValue,
  removeFormFieldValue,
  useFormApi,
  useFormField,
} from "../../ui/form";
import { AutoFormFieldSlot } from "../auto-form";
import { AutoFormDesc } from "../common/desc";
import {
  AutoFormFieldLayoutProvider,
  useAutoFormFieldLayout,
} from "../common/field-layout";
import { htmlPatternOrUndefined } from "../common/html-pattern";
import { numberOrUndefined, stringOrUndefined } from "../common/param-values";
import { AutoFormTip, hasTipContent } from "../common/tip";

const reconcileRowKeys = (previous: number[], length: number): number[] => {
  if (previous.length >= length) {
    return previous.slice(0, length);
  }

  const nextKey = previous.length > 0 ? Math.max(...previous) + 1 : 0;

  return [
    ...previous,
    ...Array.from(
      { length: length - previous.length },
      (_, at) => nextKey + at,
    ),
  ];
};

/** One input of every row in an {@link AutoFormArray}. */
export interface AutoFormArrayField {
  className?: string;
  component: (props: ItemAutoFormComponentProps) => React.ReactNode;
  /** The key of the row object the input edits. */
  id: string;
}

export interface AutoFormArrayProps extends ItemAutoFormComponentProps {
  /** Defaults to "Add item", translated. */
  addButtonLabel?: string;
  className?: string;
  /** The inputs of each row, one per key of the array's item object. */
  fields: AutoFormArrayField[];
  itemParams?: InputParams;
  /** Overrides the schema's `.max()`; Add is disabled at the limit. */
  maxItems?: number;
  /** Overrides the schema's `.min()`; Remove buttons are hidden at the limit. */
  minItems?: number;
  /** Defaults to `true`. */
  showRemoveButton?: boolean;
}

/** One stable key per row, so the other rows keep their state on a removal. */
const useRowKeys = (length: number) => {
  const [storedRowKeys, setStoredRowKeys] = React.useState<number[]>(() =>
    reconcileRowKeys([], length),
  );
  const rowKeys =
    storedRowKeys.length === length
      ? storedRowKeys
      : reconcileRowKeys(storedRowKeys, length);

  if (rowKeys !== storedRowKeys) {
    setStoredRowKeys(rowKeys);
  }

  return {
    removeRowKey: (index: number) => {
      setStoredRowKeys(previous => previous.filter((_, at) => at !== index));
    },
    rowKeys,
  };
};

/** One input of one row, with the constraints of its key in the item schema. */
const ArrayRowField = ({
  definition,
  name,
  params,
}: {
  definition: AutoFormArrayField;
  name: string;
  params: ReturnType<typeof getNestedParam>;
}) => (
  <FormField
    name={name}
    render={({ field, fieldState }) => (
      <Field className={definition.className} data-invalid={fieldState.invalid}>
        <AutoFormFieldSlot
          component={definition.component}
          description={stringOrUndefined(params?.description)}
          field={field}
          itemParams={
            params && "itemParams" in params
              ? (params.itemParams as InputParams)
              : undefined
          }
          otherProps={{
            isOptional: false,
            ["aria-invalid"]: fieldState.invalid,
            enum: Array.isArray(params?.enum) ? params.enum : undefined,
            maxLength: numberOrUndefined(params?.maxLength),
            minLength: numberOrUndefined(params?.minLength),
            pattern: htmlPatternOrUndefined(params?.pattern),
            type: stringOrUndefined(params?.type),
          }}
        />
      </Field>
    )}
  />
);

interface ArrayHeadingProps {
  description: React.ReactNode;
  label: React.ReactNode;
  legendId: string;
  tip: React.ReactNode;
}

/** The legend and description above the rows, inside the fieldset. */
const ArrayLegend = ({
  description,
  label,
  legendId,
  tip,
}: ArrayHeadingProps) => (
  <>
    {!!label &&
      (hasTipContent(tip) ? (
        <FieldLegend className="flex items-center gap-2" variant="label">
          <span id={legendId}>{label}</span>
          <AutoFormTip labelId={legendId}>{tip}</AutoFormTip>
        </FieldLegend>
      ) : (
        <FieldLegend variant="label">{label}</FieldLegend>
      ))}
    {!!description && <FieldDescription>{description}</FieldDescription>}
  </>
);

/** The left column of a settings row, outside the fieldset it names. */
const ArraySplitHeading = ({
  description,
  label,
  legendId,
  tip,
}: ArrayHeadingProps) => (
  <>
    {!!label && (
      <div
        className="flex items-center gap-2 text-sm leading-snug font-medium"
        data-slot="auto-form-label-row"
      >
        <span id={legendId}>{label}</span>
        <AutoFormTip labelId={legendId}>{tip}</AutoFormTip>
      </div>
    )}
    {!!description && <AutoFormDesc>{description}</AutoFormDesc>}
  </>
);

/**
 * A repeatable group of inputs for an `AutoForm` field holding an array of
 * objects (`z.array(z.object(...))`): one row per item, with Add and Remove
 * buttons. A new row starts with every key `undefined`.
 */
export const AutoFormArray = ({
  label,
  field: parentField,
  description,
  fields: fieldDefinitions,
  addButtonLabel,
  maxItems: maxItemsProp,
  minItems: minItemsProp,
  showRemoveButton = true,
  className,
  itemParams,
  otherProps,
  tip,
}: AutoFormArrayProps) => {
  const { form } = useFormApi();
  const legendId = React.useId();
  const withTip = !!label && hasTipContent(tip);
  const isSplit = useAutoFormFieldLayout() === "split";
  const { errors } = useFormField();
  const t = useTranslations("core.global");
  const id = parentField.name;

  const length = useSelector(form.store, state => {
    const rows: unknown = getBy(state.values, id);

    return Array.isArray(rows) ? rows.length : 0;
  });

  const { removeRowKey, rowKeys } = useRowKeys(length);

  const maxItems = maxItemsProp ?? otherProps.maxItems;
  const minItems = minItemsProp ?? otherProps.minItems ?? 0;

  const canRemove = length > minItems;
  const canAdd = !maxItems || length < maxItems;

  const heading = { description, label, legendId, tip };

  const fieldSet = (
    <FieldSet
      // The legend also holds the help button; name the group by its text only.
      // In the split layout the name sits outside, in the row's left column.
      aria-labelledby={withTip || (isSplit && label) ? legendId : undefined}
      className={cn("gap-4", className)}
    >
      {!isSplit && <ArrayLegend {...heading} />}

      <FieldGroup className="gap-4">
        {rowKeys.map((rowKey, index) => (
          <Field
            className="@md/field-group:items-end"
            key={rowKey}
            orientation="responsive"
          >
            {fieldDefinitions.map(fieldDef => (
              <ArrayRowField
                definition={fieldDef}
                key={fieldDef.id}
                name={`${id}[${index}].${fieldDef.id}`}
                params={
                  itemParams
                    ? getNestedParam(itemParams, fieldDef.id)
                    : undefined
                }
              />
            ))}

            {canRemove && showRemoveButton && (
              <FieldLegend className="mb-2 flex justify-end">
                <Button
                  aria-label={t("remove")}
                  onClick={() => {
                    removeRowKey(index);
                    removeFormFieldValue(form, id, index);
                  }}
                  size="icon"
                  type="button"
                  variant="ghost"
                >
                  <TrashIcon aria-hidden weight="duotone" />
                </Button>
              </FieldLegend>
            )}
          </Field>
        ))}

        <Button
          className="w-fit"
          disabled={!canAdd}
          onClick={() => {
            const newItem = fieldDefinitions.reduce<Record<string, unknown>>(
              (acc, fieldDef) => {
                acc[fieldDef.id] = undefined;

                return acc;
              },
              {},
            );
            pushFormFieldValue(form, id, newItem);
          }}
          size="sm"
          type="button"
          variant="outline"
        >
          <PlusIcon aria-hidden />
          {addButtonLabel ?? t("add_item")}
        </Button>
      </FieldGroup>

      <FieldError errors={errors} />
    </FieldSet>
  );

  // Rows hold full fields of their own; they never split.
  const rows = (
    <AutoFormFieldLayoutProvider value="stacked">
      {fieldSet}
    </AutoFormFieldLayoutProvider>
  );

  if (!isSplit) return rows;

  return (
    <>
      <ArraySplitHeading {...heading} />
      {rows}
    </>
  );
};
