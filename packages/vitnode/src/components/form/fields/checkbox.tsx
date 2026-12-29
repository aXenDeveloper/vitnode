import { cn } from "cn";
import { useId } from "react";

import type { ItemAutoFormComponentProps } from "../auto-form";

import { Checkbox } from "../../ui/checkbox";
import { FormControl, FormMessage } from "../../ui/form";
import { AutoFormDesc } from "../common/desc";
import { useAutoFormFieldLayout } from "../common/field-layout";
import { AutoFormLabel } from "../common/label";

/** A checkbox for an `AutoForm` boolean field. Spread the props `AutoForm` passes and add a `label`. */
export const AutoFormCheckbox = ({
  label,
  labelRight,
  description,
  tip,
  otherProps: { isOptional },
  field,
  className,
  itemParams: _itemParams,
  multiLang: _multiLang,
  ...props
}: ItemAutoFormComponentProps &
  Omit<React.ComponentProps<typeof Checkbox>, "checked">) => {
  const labelId = useId();
  const isSplit = useAutoFormFieldLayout() === "split";
  const control = (
    <FormControl>
      <Checkbox
        aria-labelledby={label ? labelId : undefined}
        checked={field.value ?? false}
        {...field}
        {...props}
        onCheckedChange={(checked, eventDetails) => {
          field.onChange(checked);
          props.onCheckedChange?.(checked, eventDetails);
        }}
      />
    </FormControl>
  );

  // Parts of the settings row's grid: label and description on the left,
  // the checkbox on the right.
  if (isSplit) {
    return (
      <>
        {!!label && (
          <AutoFormLabel
            id={labelId}
            isOptional={isOptional}
            labelRight={labelRight}
            tip={tip}
          >
            {label}
          </AutoFormLabel>
        )}
        {!!description && <AutoFormDesc>{description}</AutoFormDesc>}
        <div
          className={cn("flex", className)}
          data-slot="auto-form-inline-control"
        >
          {control}
        </div>
        <FormMessage />
      </>
    );
  }

  return (
    <div
      className={cn(
        "flex flex-row items-start gap-3 rounded-md border p-4",
        className,
      )}
    >
      {control}

      {!!(label ?? description) && (
        <div className="flex min-w-0 flex-col gap-1 leading-none wrap-anywhere">
          {!!label && (
            <AutoFormLabel
              id={labelId}
              isOptional={isOptional}
              labelRight={labelRight}
              tip={tip}
            >
              {label}
            </AutoFormLabel>
          )}
          {!!description && <AutoFormDesc>{description}</AutoFormDesc>}
          <FormMessage className="-mt-1" />
        </div>
      )}
    </div>
  );
};
