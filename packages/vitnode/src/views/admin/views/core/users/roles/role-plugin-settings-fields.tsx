import { PuzzlePieceIcon } from "@phosphor-icons/react/ssr";
import { z } from "zod";

import type { ItemAutoFormComponentProps } from "@/components/form/auto-form";

import type {
  AdminRolePluginSetting,
  AdminRolePluginSettingInput,
  AdminRolePluginSettings,
} from "./role-plugin-settings-query";
import type { RoleSettingsCategory } from "./role-settings-layout";

import { AgentPermissions } from "@/components/ui/agent-permissions";
import { FormControl, FormMessage } from "@/components/ui/form";

import {
  RoleControlField,
  RoleNumberField,
  RoleSelectField,
  RoleSwitchField,
} from "./role-settings-row";

/** A translator over the whole message tree, for keys plugins own. */
export interface RolePluginTranslator {
  (key: string): string;
  has: (key: string) => boolean;
}

interface PlacedSetting {
  id: string;
  pluginId: string;
  setting: AdminRolePluginSetting;
}

/** Form ids stay free of dots, which the form reads as nested paths. */
const fieldId = (plugin: number, group: number, setting: number) =>
  `pluginSetting_${plugin}_${group}_${setting}`;

const place = (plugins: AdminRolePluginSettings): PlacedSetting[] =>
  plugins.flatMap(({ groups, pluginId }, pluginIndex) =>
    groups.flatMap(({ settings }, groupIndex) =>
      settings.map((setting, settingIndex) => ({
        id: fieldId(pluginIndex, groupIndex, settingIndex),
        pluginId,
        setting,
      })),
    ),
  );

/** The messages the plugins' labels live in: each plugin's title and `role_settings`. */
export const rolePluginSettingsNamespaces = (
  plugins: AdminRolePluginSettings,
): string[] =>
  plugins.flatMap(({ pluginId }) => [
    `${pluginId}.title`,
    `${pluginId}.role_settings`,
  ]);

const schemaOf = (setting: AdminRolePluginSetting): z.ZodType => {
  if (setting.type === "boolean") {
    return z.boolean().default(setting.value === true);
  }
  if (setting.type === "select") {
    const [first = "", ...rest] = setting.options ?? [];

    return z
      .enum([first, ...rest])
      .default(typeof setting.value === "string" ? setting.value : first);
  }
  let number = z
    .number()
    .int()
    .min(setting.min ?? 0);
  if (setting.max !== undefined) number = number.max(setting.max);
  const value = typeof setting.value === "number" ? setting.value : null;

  return setting.unlimited
    ? number.nullable().default(value)
    : number.default(value ?? setting.min ?? 0);
};

/**
 * Everything the role form needs for the settings plugins add: schema,
 * rows, one sidebar category per plugin, search text and the values to save.
 * Labels come from `{pluginId}.role_settings` in the plugin's messages.
 */
export const rolePluginSettingsForm = ({
  plugins,
  t,
  unlimitedLabel,
}: {
  plugins: AdminRolePluginSettings;
  t: RolePluginTranslator;
  unlimitedLabel: string;
}) => {
  const placed = place(plugins);
  const optional = (key: string) => (t.has(key) ? t(key) : undefined);
  const prefixOf = ({ pluginId, setting }: PlacedSetting) =>
    `${pluginId}.role_settings.${setting.key}`;

  const fieldOf = (entry: PlacedSetting) => {
    const prefix = prefixOf(entry);
    const label = t(`${prefix}.label`);
    const description = optional(`${prefix}.desc`);
    const { setting } = entry;

    if (setting.type === "boolean") {
      if (entry.pluginId === "@vitnode/core" && setting.key === "mcp.access") {
        const labels = {
          granted: t(`${prefix}.granted`),
          ungranted: t(`${prefix}.ungranted`),
        };

        return ({ field }: ItemAutoFormComponentProps) => (
          <RoleControlField
            control={
              <>
                <FormControl>
                  <AgentPermissions
                    checked={field.value === true}
                    disabled={field.disabled}
                    labels={labels}
                    onCheckedChange={value => {
                      field.onChange(value);
                    }}
                  />
                </FormControl>
                <FormMessage />
              </>
            }
            controlClassName="@xl/role-row:w-60 @2xl/role-row:w-60"
            description={description}
            label={label}
          />
        );
      }

      return (props: ItemAutoFormComponentProps) => (
        <RoleSwitchField {...props} description={description} label={label} />
      );
    }
    if (setting.type === "select") {
      const items = (setting.options ?? []).map(option => ({
        label: t(`${prefix}.options.${option}`),
        value: option,
      }));

      return (props: ItemAutoFormComponentProps) => (
        <RoleSelectField
          {...props}
          description={description}
          items={items}
          label={label}
        />
      );
    }
    const min = setting.min ?? 0;

    return (props: ItemAutoFormComponentProps) => (
      <RoleNumberField
        {...props}
        description={description}
        label={label}
        max={setting.max}
        min={min}
        resumeValue={
          typeof setting.default === "number" ? setting.default : min
        }
        unitLabel={optional(`${prefix}.unit`) ?? ""}
        unlimitedLabel={setting.unlimited ? unlimitedLabel : undefined}
      />
    );
  };

  const categories: RoleSettingsCategory[] = plugins.map(
    ({ groups, pluginId }, pluginIndex) => ({
      icon: PuzzlePieceIcon,
      id: `plugin-${pluginIndex}`,
      label: t(`${pluginId}.title`),
      sections: groups.map(({ id, settings }, groupIndex) => ({
        description: optional(`${pluginId}.role_settings.${id}.desc`),
        fields: settings.map((_, settingIndex) =>
          fieldId(pluginIndex, groupIndex, settingIndex),
        ),
        title: t(`${pluginId}.role_settings.${id}.title`),
      })),
    }),
  );

  return {
    categories,
    fields: placed.map(entry => ({ component: fieldOf(entry), id: entry.id })),
    searchText: Object.fromEntries(
      placed.map(entry => {
        const prefix = prefixOf(entry);

        return [
          entry.id,
          [t(`${prefix}.label`), optional(`${prefix}.desc`)].filter(
            (text): text is string => !!text,
          ),
        ];
      }),
    ),
    shape: Object.fromEntries(
      placed.map(entry => [entry.id, schemaOf(entry.setting)]),
    ),
    /** The values to save, as `PUT /admin/roles/{id}/settings` takes them. */
    valuesOf: (
      values: Record<string, unknown>,
    ): AdminRolePluginSettingInput[] =>
      placed.map(({ id, pluginId, setting }) => ({
        key: setting.key,
        pluginId,
        value: (values[id] ?? null) as AdminRolePluginSettingInput["value"],
      })),
  };
};
