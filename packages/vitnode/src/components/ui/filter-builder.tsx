import { PlusIcon, XIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "./button";

export interface FilterBuilderField {
  id: string;
  label: string;
}

/** One group per field. An empty array keeps an unfinished group visible. */
export type FilterBuilderValue = Record<string, string[]>;

export interface FilterBuilderProps<Field extends FilterBuilderField> {
  fields: readonly Field[];
  onChange: (value: FilterBuilderValue) => void;
  renderEditor: (props: {
    field: Field;
    onChange: (values: string[]) => void;
    values: string[];
  }) => React.ReactNode;
  value: FilterBuilderValue;
}

/** Match every populated field, allowing any selected value within each field. */
export function FilterBuilder<Field extends FilterBuilderField>({
  fields,
  onChange,
  renderEditor,
  value,
}: FilterBuilderProps<Field>) {
  const t = useTranslations("core.global.filters_panel");
  const root = React.useRef<HTMLFieldSetElement>(null);
  const focusField = React.useRef<string | null>(null);
  const active = fields.filter(field => Object.hasOwn(value, field.id));
  const available = fields.filter(field => !Object.hasOwn(value, field.id));

  // Follow the field between the add list and the editor after a keyboard action.
  React.useLayoutEffect(() => {
    if (focusField.current === null) return;
    const target = Array.from(
      root.current?.querySelectorAll<HTMLElement>("[data-filter-field]") ?? [],
    ).find(element => element.dataset.filterField === focusField.current);
    const control = target?.querySelector<HTMLElement>(
      "button, input, select, textarea",
    );
    (control ?? target)?.focus();
    focusField.current = null;
  }, [value]);

  return (
    <fieldset
      className="bg-muted/30 flex min-w-0 flex-col gap-3 rounded-xl border p-3"
      ref={root}
    >
      <legend className="bg-background px-2 text-sm font-medium">
        {t("match_groups")}
      </legend>
      {active.map(field => (
        <div className="flex min-w-0 items-center gap-2" key={field.id}>
          <div className="min-w-0 grow" data-filter-field={field.id}>
            {renderEditor({
              field,
              onChange: values => onChange({ ...value, [field.id]: values }),
              values: value[field.id] ?? [],
            })}
          </div>
          <Button
            aria-label={t("remove_group", { field: field.label })}
            onClick={() => {
              const next = { ...value };
              delete next[field.id];
              focusField.current = field.id;
              onChange(next);
            }}
            size="icon"
            type="button"
            variant="ghost"
          >
            <XIcon aria-hidden />
          </Button>
        </div>
      ))}
      {available.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground text-sm">
            {t("add_group")}
          </span>
          {available.map(field => (
            <Button
              data-filter-field={field.id}
              key={field.id}
              onClick={() => {
                focusField.current = field.id;
                onChange({ ...value, [field.id]: [] });
              }}
              size="sm"
              type="button"
              variant="outline"
            >
              <PlusIcon aria-hidden />
              {field.label}
            </Button>
          ))}
        </div>
      )}
    </fieldset>
  );
}
