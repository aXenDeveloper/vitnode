import type { ContentId } from "@vitnode/api/content/ids";

import { contentIdKey } from "@vitnode/api/content/ids";
import { useLocale, useTranslations } from "use-intl";

import type { ItemAutoFormComponentProps } from "@/components/form/auto-form";
import type { ContentFormFieldSpec } from "@/content/admin/spec";

import { AutoFormCombobox } from "@/components/form/fields/combobox";
import { contentOptionValueToId } from "@/content/admin/spec";

import type { ContentOption, ContentOptionsLoader } from "./field-component";

import { ContentOptionSwatch } from "./option-swatch";
import { contentOptionsQueryKey } from "./options-query";
import { ContentReferenceChipSkeleton } from "./reference-chip-skeleton";
import { useReferenceOptions } from "./reference-options";

export interface ContentRelationSetFieldProps extends ItemAutoFormComponentProps {
  /** Whether a chip still resolving its name leaves room for an avatar. */
  avatar?: boolean;
  labels?: Record<string, string>;
  loadOptions: ContentOptionsLoader;
  renderOption?: (
    option: ContentOption,
    chipSize?: number,
  ) => React.ReactElement;
  spec: ContentFormFieldSpec;
}

export const ContentRelationSetField = ({
  avatar,
  field,
  labels = {},
  loadOptions,
  renderOption = option => <ContentOptionSwatch option={option} />,
  spec,
  ...props
}: ContentRelationSetFieldProps) => {
  const t = useTranslations("core.content.form");
  const locale = useLocale();
  const selected = Array.isArray(field.value)
    ? (field.value as ContentId[])
    : [];
  const { known, pending, remember } = useReferenceOptions({
    field: spec.name,
    ids: selected,
    load: loadOptions,
  });

  const optionFor = (id: ContentId): ContentOption => {
    const key = contentIdKey(id);

    return known[key] ?? { label: labels[key] ?? key, value: key };
  };
  const isPending = (value: string): boolean => {
    const id = contentOptionValueToId(spec, value);

    return id !== null && labels[value] === undefined && pending(id);
  };

  return (
    <AutoFormCombobox
      {...props}
      fetchData={async ({ search }) =>
        await loadOptions({ field: spec.name, search })
      }
      field={{
        ...field,
        onChange: (value: unknown) => {
          const items = (value ?? []) as ContentOption[];
          remember(items);

          field.onChange(
            items
              .map(item => contentOptionValueToId(spec, item.value))
              .filter((id): id is ContentId => id !== null),
          );
        },
        value: selected.map(optionFor),
      }}
      id={`content-${spec.name}`}
      label={spec.label}
      multiple
      placeholder={t("relation.placeholder")}
      queryKey={contentOptionsQueryKey(spec, locale)}
      renderChip={item =>
        isPending(item.value) ? (
          <ContentReferenceChipSkeleton avatar={avatar} />
        ) : (
          renderOption(item, 16)
        )
      }
      renderItem={item => renderOption(item)}
      searchPlaceholder={t("relation.search_placeholder")}
    />
  );
};
