import { Input } from "@vitnode/core/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@vitnode/core/components/ui/native-select";
import { Switch } from "@vitnode/core/components/ui/switch";
import { Textarea } from "@vitnode/core/components/ui/textarea";
import { useId } from "react";
import { useTranslations } from "use-intl";

export const useBuilder = () =>
  useTranslations("@vitnode/course.admin.builder");

interface FieldProps<T> {
  label: string;
  onChange: (value: T) => void;
  value: T;
}

export const Text = ({
  label,
  value,
  onChange,
  multiline,
  maxLength,
  placeholder,
}: FieldProps<string> & {
  maxLength?: number;
  multiline?: boolean;
  placeholder?: string;
}) => (
  <label className="flex min-w-0 flex-col gap-2 text-sm font-medium">
    {label}
    {multiline ? (
      <Textarea
        maxLength={maxLength}
        onChange={event => onChange(event.target.value)}
        placeholder={placeholder}
        value={value}
      />
    ) : (
      <Input
        maxLength={maxLength}
        onChange={event => onChange(event.target.value)}
        placeholder={placeholder}
        value={value}
      />
    )}
  </label>
);

export const Quantity = ({
  label,
  value,
  onChange,
  min = 0,
  max,
  step = 1,
}: FieldProps<number> & {
  min?: number;
  max?: number;
  step?: number | "any";
}) => (
  <label className="flex min-w-0 flex-col gap-2 text-sm font-medium">
    {label}
    <Input
      inputMode={step === 1 ? "numeric" : "decimal"}
      max={max}
      min={min}
      onChange={event => {
        if (event.target.value === "") onChange(0);
        else if (Number.isFinite(event.target.valueAsNumber))
          onChange(event.target.valueAsNumber);
      }}
      onFocus={event => event.target.select()}
      step={step}
      type="number"
      value={value}
    />
  </label>
);

export const Choice = <T extends string>({
  label,
  value,
  onChange,
  options,
}: FieldProps<T> & {
  options: readonly (readonly [T, string])[];
}) => (
  <label className="flex min-w-0 flex-col gap-2 text-sm font-medium">
    {label}
    <NativeSelect
      className="w-full"
      onChange={event => {
        const match = options.find(([id]) => id === event.target.value);
        if (match) onChange(match[0]);
      }}
      value={value}
    >
      {options.map(([id, name]) => (
        <NativeSelectOption key={id} value={id}>
          {name}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  </label>
);

export const Toggle = ({ label, value, onChange }: FieldProps<boolean>) => {
  const id = useId();
  return (
    <div className="flex min-h-11 items-center gap-3">
      <Switch checked={value} id={id} onCheckedChange={onChange} />
      <label className="cursor-pointer text-sm font-medium" htmlFor={id}>
        {label}
      </label>
    </div>
  );
};
