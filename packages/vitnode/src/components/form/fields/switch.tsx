import { cn } from "cn";
import { useId } from "react";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
} from "@/components/ui/accordion";
import { FormControl } from "@/components/ui/form";
import { Switch } from "@/components/ui/switch";

import type { ItemAutoFormComponentProps } from "../auto-form";

import { AutoFormDesc } from "../common/desc";
import { useAutoFormFieldLayout } from "../common/field-layout";
import { AutoFormLabel } from "../common/label";

const FIELDS_PANEL = "fields";

/** The fields the switch unlocks, folded away while it is off. */
const SwitchNestedFields = ({
  children,
  className,
  labelledBy,
  open,
  panelId,
  ...props
}: Omit<React.ComponentProps<typeof Accordion>, "value"> & {
  labelledBy: string | undefined;
  open: boolean;
  panelId: string;
}) => (
  <Accordion {...props} value={open ? [FIELDS_PANEL] : []}>
    <AccordionItem value={FIELDS_PANEL}>
      <AccordionContent
        aria-labelledby={labelledBy}
        className={cn("flex flex-col gap-6 text-base", className)}
        id={panelId}
        role={labelledBy ? "region" : "group"}
      >
        {children}
      </AccordionContent>
    </AccordionItem>
  </Accordion>
);

/** A switch for an `AutoForm` boolean field. Spread the props `AutoForm` passes and add a `label`. */
export const AutoFormSwitch = ({
  label,
  field,
  children,
  itemParams: _itemParams,
  multiLang: _multiLang,
  labelRight,
  otherProps: { isOptional },
  className,
  description,
  tip,
  ...props
}: ItemAutoFormComponentProps &
  Omit<React.ComponentProps<typeof Switch>, "checked">) => {
  const id = useId();
  const panelId = `${id}-fields`;
  const labelId = `${id}-label`;
  const labelledBy = label ? labelId : undefined;
  const isChecked: boolean = field.value ?? false;
  const isSplit = useAutoFormFieldLayout() === "split";

  const control = (
    <FormControl>
      <Switch
        aria-controls={children ? panelId : undefined}
        aria-expanded={children ? isChecked : undefined}
        checked={isChecked}
        className="shrink-0"
        {...props}
        onCheckedChange={(checked, eventDetails) => {
          field.onChange(checked);
          props.onCheckedChange?.(checked, eventDetails);
        }}
      />
    </FormControl>
  );

  // Parts of the settings row's grid: label and description on the left,
  // the switch on the right with the fields it unlocks under it.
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
        {!!children && (
          <SwitchNestedFields
            className="pt-4 pb-0"
            data-slot="auto-form-nested-fields"
            labelledBy={labelledBy}
            open={isChecked}
            panelId={panelId}
          >
            {children}
          </SwitchNestedFields>
        )}
      </>
    );
  }

  return (
    <div className={cn("rounded-lg border", className)}>
      <div className="flex flex-row items-center gap-4 p-4">
        {control}

        {!!(label ?? description) && (
          <div className="flex flex-1 flex-col gap-0.5">
            {!!label && (
              <AutoFormLabel
                className="text-base"
                id={labelId}
                isOptional={isOptional}
                labelRight={labelRight}
                tip={tip}
              >
                {label}
              </AutoFormLabel>
            )}
            {!!description && <AutoFormDesc>{description}</AutoFormDesc>}
          </div>
        )}
      </div>

      {!!children && (
        <SwitchNestedFields
          className="border-t p-4"
          labelledBy={labelledBy}
          open={isChecked}
          panelId={panelId}
        >
          {children}
        </SwitchNestedFields>
      )}
    </div>
  );
};
