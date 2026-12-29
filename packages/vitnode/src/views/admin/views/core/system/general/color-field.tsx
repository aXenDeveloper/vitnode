import { normalizeHexColor } from "@vitnode/api/lib/site-settings";

import type { ItemAutoFormComponentProps } from "@/components/form/auto-form";

import { AutoFormDesc } from "@/components/form/common/desc";
import { AutoFormLabel } from "@/components/form/common/label";
import { FormControl, FormMessage, useFormField } from "@/components/ui/form";
import { Input } from "@/components/ui/input";

import type { InheritableValue } from "./general-model";

import { InheritControl } from "./text-field";

/**
 * A hex color that inherits the config value until changed: a native color
 * picker next to an editable `#rrggbb` text box. `#rgb` is accepted and
 * expanded on save; anything else is an error, never silently replaced.
 */
export const InheritableColorField = ({
  defaultValue,
  description,
  field,
  label,
  tip,
}: ItemAutoFormComponentProps & { defaultValue: string }) => {
  const { formItemId } = useFormField();
  const current = field.value as InheritableValue;
  const swatch = normalizeHexColor(current.value) ?? defaultValue;
  const onChange = (value: string) => {
    field.onChange({ inherit: false, value } satisfies InheritableValue);
  };

  return (
    <>
      <div className="flex min-h-6 flex-wrap items-center justify-between gap-2">
        <AutoFormLabel tip={tip}>{label}</AutoFormLabel>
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

      <div className="flex items-center gap-2">
        <input
          aria-labelledby={`${formItemId}-label`}
          className="border-input focus-visible:ring-ring/50 size-9 shrink-0 cursor-pointer rounded-md border bg-transparent p-0.5 outline-none focus-visible:ring-3 pointer-coarse:size-11"
          onBlur={field.onBlur}
          onChange={event => {
            onChange(event.target.value);
          }}
          type="color"
          value={swatch}
        />
        <FormControl>
          <Input
            autoComplete="off"
            className="font-mono uppercase"
            dir="ltr"
            inputMode="text"
            maxLength={7}
            name={field.name}
            onBlur={() => {
              const normalized = normalizeHexColor(current.value);
              if (
                !current.inherit &&
                normalized &&
                normalized !== current.value
              ) {
                onChange(normalized);
              }
              field.onBlur();
            }}
            onChange={event => {
              onChange(event.target.value);
            }}
            spellCheck={false}
            value={current.value}
          />
        </FormControl>
      </div>

      {!!description && <AutoFormDesc>{description}</AutoFormDesc>}
      <FormMessage />
    </>
  );
};
