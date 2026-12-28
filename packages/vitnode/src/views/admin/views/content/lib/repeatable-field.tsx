import {
  RowsIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  PlusIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import type { ItemAutoFormComponentProps } from "@/components/form/auto-form";
import type { ContentFormFieldSpec } from "@/content/admin/spec";

import { Button } from "@/components/ui/button";
import { EmptyMessage } from "@/components/ui/empty";

import type { ContentOptionsLoader } from "./field-component";

import { ContentLeafField } from "./leaf-field";

export interface ContentRepeatableFieldProps extends ItemAutoFormComponentProps {
  loadOptions: ContentOptionsLoader;
  spec: ContentFormFieldSpec;
}

type RowValues = Record<string, unknown>;

const rowKey = (values: RowValues, index: number): string =>
  typeof values.id === "number" ? `saved-${values.id}` : `draft-${index}`;

export const ContentRepeatableField = ({
  field,
  loadOptions,
  spec,
  ...props
}: ContentRepeatableFieldProps) => {
  const t = useTranslations("core.content.form");
  const leaves = spec.fields ?? [];
  const rows = Array.isArray(field.value) ? (field.value as RowValues[]) : [];
  const max = spec.maxItems ?? Number.MAX_SAFE_INTEGER;
  const legendId = `content-repeatable-${spec.name}`;

  const move = (from: number, to: number) => {
    if (to < 0 || to >= rows.length) return;

    const next = [...rows];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    field.onChange(next);
  };

  return (
    <fieldset className="rounded-lg border p-4">
      <legend className="text-sm font-medium" id={legendId}>
        {spec.label}
      </legend>

      {!!spec.description && (
        <p className="text-muted-foreground text-sm">{spec.description}</p>
      )}

      {rows.length === 0 && (
        <EmptyMessage
          illustration="list"
          icon={<RowsIcon aria-hidden weight="duotone" />}
        >
          {t("list.empty")}
        </EmptyMessage>
      )}

      <ul className="mt-4 flex flex-col gap-4">
        {rows.map((row, index) => {
          const position = t("list.position", {
            label: spec.label,
            position: index + 1,
            total: rows.length,
          });

          return (
            <li className="rounded-lg border p-4" key={rowKey(row, index)}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-muted-foreground text-sm">
                  {position}
                </span>

                <div className="flex items-center gap-1">
                  <Button
                    aria-label={t("list.move_up", { position: index + 1 })}
                    disabled={index === 0}
                    onClick={() => {
                      move(index, index - 1);
                    }}
                    size="icon"
                    type="button"
                    variant="ghost"
                  >
                    <ArrowUpIcon aria-hidden />
                  </Button>
                  <Button
                    aria-label={t("list.move_down", { position: index + 1 })}
                    disabled={index === rows.length - 1}
                    onClick={() => {
                      move(index, index + 1);
                    }}
                    size="icon"
                    type="button"
                    variant="ghost"
                  >
                    <ArrowDownIcon aria-hidden />
                  </Button>
                  <Button
                    aria-label={t("list.remove", { position: index + 1 })}
                    onClick={() => {
                      field.onChange(rows.filter((_, at) => at !== index));
                    }}
                    size="icon"
                    type="button"
                    variant="ghost"
                  >
                    <TrashIcon aria-hidden weight="duotone" />
                  </Button>
                </div>
              </div>

              <div className="mt-4 flex flex-col gap-4">
                {leaves.map(leaf => (
                  <ContentLeafField
                    key={leaf.name}
                    loadOptions={loadOptions}
                    name={`${field.name}.${index}.${leaf.name}`}
                    onChange={next => {
                      field.onChange(
                        rows.map((item, at) =>
                          at === index ? { ...item, [leaf.name]: next } : item,
                        ),
                      );
                    }}
                    otherProps={props.otherProps}
                    spec={leaf}
                    value={row[leaf.name]}
                  />
                ))}
              </div>
            </li>
          );
        })}
      </ul>

      <Button
        className="mt-4"
        disabled={rows.length >= max}
        onClick={() => {
          field.onChange([...rows, {}]);
        }}
        size="sm"
        type="button"
        variant="outline"
      >
        <PlusIcon aria-hidden />
        {t("list.add", { label: spec.label })}
      </Button>
    </fieldset>
  );
};
