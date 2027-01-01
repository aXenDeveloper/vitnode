import type { ContentContainerLabels } from "@vitnode/api/content/admin/containers";

import type {
  ItemAutoFormComponentProps,
  ItemAutoFormProps,
} from "@/components/form/auto-form";
import type { SettingsEditorCategory } from "@/components/settings-editor/layout";
import type { ContentFormFieldSpec } from "@/content/admin/spec";
import type { ContentContainerSettingsCategory } from "@/lib/plugin";

import {
  MULTI_LANG_INLINE_CLASS_NAME,
  SettingBlockField,
  SettingControlField,
  SettingNumberField,
  SettingSelectField,
  SettingSwitchField,
} from "@/components/settings-editor/row";

/** One field of a container's form, drawn by the sheet and the settings dialog. */
export interface ContainerFormItem {
  /** The control. `label` is absent in the dialog, whose row shows it. */
  control: (
    props: ItemAutoFormComponentProps,
    label?: string,
  ) => React.ReactNode;
  description?: string;
  id: string;
  /** The plugin draws the control, so the row shows the field's error. */
  isCustom?: boolean;
  label: string;
  localized?: boolean;
  /** `tall` keeps the label at the control's top; `block` puts it above. */
  size?: "block" | "tall";
  /** Absent for the built-in fields, icons and colors. */
  spec?: ContentFormFieldSpec;
}

const SettingsRow = ({
  description,
  item,
  props,
}: {
  description: string | undefined;
  item: ContainerFormItem;
  props: ItemAutoFormComponentProps;
}) => {
  const { control, isCustom, label, localized, size, spec } = item;
  const row = { ...props, description, label };

  if (spec && !isCustom) {
    if (spec.kind === "boolean") return <SettingSwitchField {...row} />;
    if (spec.kind === "enum" && !spec.nullable) {
      return <SettingSelectField {...row} items={spec.options ?? []} />;
    }
    if (spec.kind === "number" && spec.integer && !spec.nullable) {
      return <SettingNumberField {...row} max={spec.max} min={spec.min} />;
    }
  }

  const bare = control({ ...props, description: undefined });

  if (size === "block") {
    return (
      <SettingBlockField
        control={bare}
        description={description}
        label={label}
      />
    );
  }

  return (
    <SettingControlField
      align={size === "tall" ? "start" : "center"}
      control={bare}
      controlClassName={
        localized && !isCustom
          ? MULTI_LANG_INLINE_CLASS_NAME
          : "flex flex-col gap-2"
      }
      description={description}
      label={label}
      message={isCustom}
    />
  );
};

/**
 * A container's form as the settings dialog takes it: a row per field, the
 * sidebar's categories and the texts the search goes through. A field shown
 * by a switch nests under it, and a field no section names joins the last one.
 */
export const containerSettingsForm = ({
  items,
  labels,
  settings,
}: {
  items: readonly ContainerFormItem[];
  labels: Pick<ContentContainerLabels, "describeField" | "labelSettings">;
  settings: readonly ContentContainerSettingsCategory[];
}): {
  categories: SettingsEditorCategory[];
  fields: ItemAutoFormProps[];
  searchText: Record<string, string[]>;
} => {
  const switches = new Set(
    items.flatMap(({ id, isCustom, spec }) =>
      spec?.kind === "boolean" && !isCustom ? [id] : [],
    ),
  );
  const switchOf = ({ spec }: ContainerFormItem) =>
    spec?.visibleWhen?.equals === true && switches.has(spec.visibleWhen.field)
      ? spec.visibleWhen.field
      : undefined;
  const nestedIn = (id: string) => items.filter(item => switchOf(item) === id);
  const allNestedIn = (id: string): ContainerFormItem[] =>
    nestedIn(id).flatMap(item => [item, ...allNestedIn(item.id)]);
  const describe = (item: ContainerFormItem) =>
    labels.describeField(item.id) ?? item.description;

  const fieldOf = (item: ContainerFormItem): ItemAutoFormProps => {
    const when = switchOf(item) ? undefined : item.spec?.visibleWhen;

    return {
      children: nestedIn(item.id).map(fieldOf),
      component: props => (
        <SettingsRow description={describe(item)} item={item} props={props} />
      ),
      hidden: when
        ? values => (values[when.field] ?? null) !== when.equals
        : undefined,
      id: item.id,
    };
  };

  const rows = items.filter(item => switchOf(item) === undefined);
  const rowIds = new Set(rows.map(item => item.id));
  const placed = new Set(
    settings.flatMap(({ sections }) =>
      sections.flatMap(section => section.fields),
    ),
  );
  const unplaced = rows.flatMap(({ id }) => (placed.has(id) ? [] : [id]));
  const lastSection = settings.at(-1)?.sections.at(-1);

  return {
    categories: settings.map(({ icon, id, sections }) => ({
      icon,
      id,
      label: labels.labelSettings(id),
      sections: sections.map(section => {
        const fields = [
          ...section.fields.filter(name => rowIds.has(name)),
          ...(section === lastSection ? unplaced : []),
        ];

        return {
          fields,
          nested: fields.flatMap(name =>
            allNestedIn(name).map(item => item.id),
          ),
          title: labels.labelSettings(`${id}.sections.${section.id}`),
        };
      }),
    })),
    fields: rows.map(fieldOf),
    searchText: Object.fromEntries(
      rows.map(item => [
        item.id,
        [item, ...allNestedIn(item.id)].flatMap(entry => [
          entry.label,
          describe(entry) ?? "",
        ]),
      ]),
    ),
  };
};
