import type { PluginManifest } from "./plugin-manifest";

/** Group and setting names: lowercase words joined by `_`, like `max_choices`. */
const NAME_PATTERN = /^[a-z][a-z0-9_]{0,47}$/;

/** Names a group cannot take: they hold the definition itself. */
const RESERVED_GROUPS = new Set(["config", "pluginId"]);

interface RoleSettingBase {
  /**
   * Whether the Guest role has the setting. `false` hides it on the Guest
   * role and gives visitors who are not signed in the "off" value (`false`,
   * `0` or the first option). Defaults to `true`.
   */
  guests?: boolean;
}

/** An on/off setting. A member gets `true` when any of their roles has it on. */
export interface RoleSettingBoolean extends RoleSettingBase {
  /** The value of a role nobody has changed it on, new roles included. */
  default: boolean;
  type: "boolean";
}

/**
 * A limit. `null` means unlimited, and the role editor offers it only when
 * `default` is `null` or `unlimited` is `true`. A member gets the highest
 * value of their roles; unlimited beats any number.
 */
export interface RoleSettingNumber extends RoleSettingBase {
  default: null | number;
  /** Largest value the editor accepts. */
  max?: number;
  /** Smallest value the editor accepts. Defaults to `0`. */
  min?: number;
  type: "number";
  /** Offers "unlimited" (`null`) even when `default` is a number. */
  unlimited?: boolean;
}

/**
 * One of a fixed list of values, ordered from the least to the most
 * permissive. A member gets the most permissive value of their roles.
 */
export interface RoleSettingSelect<
  Option extends string = string,
> extends RoleSettingBase {
  default: NoInfer<Option>;
  options: readonly Option[];
  type: "select";
}

export type RoleSettingDefinition =
  | RoleSettingBoolean
  | RoleSettingNumber
  | RoleSettingSelect;

/** Settings grouped into sections of the role editor, as `defineRoleSettings` takes them. */
export type RoleSettingGroups = Readonly<
  Record<string, Readonly<Record<string, RoleSettingDefinition>>>
>;

/** The value a member resolves a setting to. */
export type RoleSettingValue<D extends RoleSettingDefinition> =
  D extends RoleSettingBoolean
    ? boolean
    : D extends RoleSettingNumber
      ? null | number
      : D extends RoleSettingSelect<infer Option>
        ? Option
        : never;

declare const roleSettingBrand: unique symbol;

/**
 * A reference to one declared role setting, from {@link defineRoleSettings}.
 * Pass it to `getRoleSetting` on the server to read the member's value.
 */
export interface RoleSettingRef<
  D extends RoleSettingDefinition = RoleSettingDefinition,
> {
  readonly definition: D;
  /** The section it is shown in. */
  readonly group: string;
  /** `{group}.{name}`: how it is stored and sent. */
  readonly key: string;
  readonly name: string;
  readonly pluginId: string;
  readonly [roleSettingBrand]: D;
}

/** `{ polls: { vote: {...} } }` → `{ polls: { vote: RoleSettingRef<...> } }`. */
export type RoleSettingRefs<G extends RoleSettingGroups> = {
  readonly [Group in keyof G & string]: {
    readonly [Name in keyof G[Group] & string]: RoleSettingRef<G[Group][Name]>;
  };
};

/** What `buildApiPlugin({ roleSettings })` reads. */
export interface RoleSettingsConfig {
  readonly groups: RoleSettingGroups;
  readonly pluginId: string;
}

export type DefinedRoleSettings<
  Plugin extends string = string,
  G extends RoleSettingGroups = RoleSettingGroups,
> = RoleSettingRefs<G> & {
  readonly config: RoleSettingsConfig;
  readonly pluginId: Plugin;
};

const assertDefinition = (
  key: string,
  definition: RoleSettingDefinition,
): void => {
  const fail = (reason: string) => {
    throw new Error(`defineRoleSettings: "${key}" ${reason}.`);
  };

  if (definition.type === "number") {
    const min = definition.min ?? 0;
    if (definition.max !== undefined && definition.max < min) {
      fail("has a max below its min");
    }
    if (
      definition.default !== null &&
      (!Number.isInteger(definition.default) ||
        definition.default < min ||
        (definition.max !== undefined && definition.default > definition.max))
    ) {
      fail("has a default outside its min and max");
    }
  }
  if (definition.type === "select") {
    if (definition.options.length < 2) fail("needs at least two options");
    if (new Set(definition.options).size !== definition.options.length) {
      fail("lists an option twice");
    }
    if (!definition.options.includes(definition.default)) {
      fail("has a default that is not one of its options");
    }
  }
};

/**
 * Declares the per-role settings a plugin adds to AdminCP → Users → Roles →
 * edit role. Admins set them per role; core stores the values, shows them in
 * the role editor and resolves them for a member with `getRoleSetting`.
 * Universal: import it from both halves of the plugin.
 *
 * Labels come from the plugin's frontend messages:
 * `{pluginId}.role_settings.{group}.title` for a section and
 * `{pluginId}.role_settings.{group}.{name}.label` (optional `.desc`) for a
 * setting; a select option is `{pluginId}.role_settings.{group}.{name}.options.{option}`.
 *
 * @throws When a group or setting name is not lowercase words joined by `_`,
 * or a definition contradicts itself (a default outside its options or range).
 *
 * @example
 * ```ts
 * import { defineRoleSettings } from "@vitnode/api/lib/role-settings";
 *
 * import { manifest } from "@/manifest.gen";
 *
 * export const roleSettings = defineRoleSettings(manifest, {
 *   polls: {
 *     start: { type: "boolean", default: false, guests: false },
 *     max_choices: { type: "number", default: 4, min: 2, max: 10 },
 *   },
 * });
 *
 * // In a route: const canStart = await getRoleSetting(c, roleSettings.polls.start);
 * ```
 */
export const defineRoleSettings = <
  const Plugin extends string,
  const G extends RoleSettingGroups,
>(
  manifest: Pick<PluginManifest<Plugin>, "id">,
  groups: G,
): DefinedRoleSettings<Plugin, G> => {
  const refs: Record<string, Record<string, RoleSettingRef>> = {};

  for (const [group, settings] of Object.entries(groups)) {
    if (!NAME_PATTERN.test(group) || RESERVED_GROUPS.has(group)) {
      throw new Error(
        `defineRoleSettings: group "${group}" must be lowercase words joined by "_", and not "config" or "pluginId".`,
      );
    }
    const entries = Object.entries(settings);
    if (entries.length === 0) {
      throw new Error(`defineRoleSettings: group "${group}" has no settings.`);
    }
    refs[group] = Object.fromEntries(
      entries.map(([name, definition]) => {
        const key = `${group}.${name}`;
        if (!NAME_PATTERN.test(name)) {
          throw new Error(
            `defineRoleSettings: setting "${key}" must be lowercase words joined by "_".`,
          );
        }
        assertDefinition(key, definition);

        return [
          name,
          Object.freeze({
            definition,
            group,
            key,
            name,
            pluginId: manifest.id,
          }) as unknown as RoleSettingRef,
        ];
      }),
    );
  }

  return Object.freeze({
    ...refs,
    config: Object.freeze({ groups, pluginId: manifest.id }),
    pluginId: manifest.id,
  }) as unknown as DefinedRoleSettings<Plugin, G>;
};

/** The value visitors who are not signed in get for a setting with `guests: false`. */
export const roleSettingOffValue = (
  definition: RoleSettingDefinition,
): boolean | null | number | string => {
  if (definition.type === "boolean") return false;
  if (definition.type === "number") return 0;

  return definition.options[0] ?? definition.default;
};

/** Whether the editor offers "unlimited" (`null`) for a number setting. */
export const roleSettingAllowsUnlimited = (
  definition: RoleSettingNumber,
): boolean => definition.default === null || definition.unlimited === true;

/**
 * Whether `value` fits `definition`: the right type, inside the range, one of
 * the options. What the API checks before it stores a value. Pure.
 */
export const isRoleSettingValue = (
  definition: RoleSettingDefinition,
  value: unknown,
): value is boolean | null | number | string => {
  if (definition.type === "boolean") return typeof value === "boolean";
  if (definition.type === "select") {
    return typeof value === "string" && definition.options.includes(value);
  }
  if (value === null) return roleSettingAllowsUnlimited(definition);

  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= (definition.min ?? 0) &&
    (definition.max === undefined || value <= definition.max)
  );
};

/**
 * A member's value from each of their roles' values: any `true`, the highest
 * number (`null` is unlimited and wins), or the most permissive option. With
 * no roles, the definition's default. Pure.
 */
export const combineRoleSettingValues = (
  definition: RoleSettingDefinition,
  values: readonly unknown[],
): boolean | null | number | string => {
  if (values.length === 0) return definition.default;

  if (definition.type === "boolean")
    return values.some(value => value === true);
  if (definition.type === "number") {
    if (values.some(value => value === null)) return null;

    return Math.max(
      ...values.map(value => (typeof value === "number" ? value : 0)),
    );
  }
  const options = definition.options;
  const best = Math.max(
    ...values.map(value =>
      typeof value === "string" ? options.indexOf(value) : -1,
    ),
  );

  return options[best] ?? definition.default;
};
