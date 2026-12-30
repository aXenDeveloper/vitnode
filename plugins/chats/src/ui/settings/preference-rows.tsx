import type { Icon as PhosphorIcon } from "@phosphor-icons/react";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@vitnode/core/components/ui/select";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { Switch } from "@vitnode/core/components/ui/switch";
import {
  SETTINGS_ROW,
  SettingsRow,
} from "@vitnode/core/views/auth/settings/settings-group";
import React from "react";

/** A switch that saves as soon as it is flipped. */
export const SwitchRow = ({
  checked,
  description,
  disabled,
  icon,
  label,
  onChange,
}: {
  checked: boolean;
  description?: React.ReactNode;
  disabled?: boolean;
  icon?: PhosphorIcon;
  label: string;
  onChange: (checked: boolean) => void;
}) => {
  const id = React.useId();

  return (
    <SettingsRow
      description={description}
      descriptionId={`${id}-desc`}
      icon={icon}
      label={label}
      labelId={`${id}-label`}
    >
      <Switch
        aria-describedby={description ? `${id}-desc` : undefined}
        aria-labelledby={`${id}-label`}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
      />
    </SettingsRow>
  );
};

export interface Choice<Value extends string> {
  description?: string;
  label: string;
  value: Value;
}

/** A choice that saves as soon as it is made. */
export const SelectRow = <Value extends string>({
  choices,
  description,
  disabled,
  icon,
  label,
  onChange,
  value,
}: {
  choices: readonly Choice<Value>[];
  description?: React.ReactNode;
  disabled?: boolean;
  icon?: PhosphorIcon;
  label: string;
  onChange: (value: Value) => void;
  value: Value;
}) => {
  const id = React.useId();

  return (
    <SettingsRow
      description={description}
      descriptionId={`${id}-desc`}
      icon={icon}
      label={label}
      labelId={`${id}-label`}
      stacked
    >
      <Select
        disabled={disabled}
        items={choices.map(choice => ({
          label: choice.label,
          value: choice.value,
        }))}
        onValueChange={next => {
          if (next && next !== value) onChange(next as Value);
        }}
        value={value}
      >
        <SelectTrigger
          aria-describedby={description ? `${id}-desc` : undefined}
          aria-labelledby={`${id}-label`}
          className="w-full min-w-48 @max-sm:w-full @lg:w-auto"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="end" className="min-w-64">
          {choices.map(choice => (
            <SelectItem
              description={choice.description}
              key={choice.value}
              value={choice.value}
            >
              {choice.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </SettingsRow>
  );
};

/** The rows' size while the preferences load. */
export const PreferenceRowsSkeleton = ({ rows }: { rows: number }) =>
  Array.from({ length: rows }, (_, index) => (
    <li aria-hidden="true" className={SETTINGS_ROW} key={index}>
      <div className="flex flex-1 flex-col gap-1.5">
        <Skeleton className="h-4 w-48 max-w-full" />
        <Skeleton className="h-4 w-full max-w-80" />
      </div>
      <Skeleton className="h-5 w-9 rounded-full" />
    </li>
  ));
