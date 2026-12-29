import type {
  ContentFieldMap,
  ContentLeafColumn,
  ResolvedContentLocalizationConfig,
  ResolvedContentProvenanceConfig,
} from "./types";

import { contentAttributionKey } from "./attribution-key";
import {
  CONTENT_ATTRIBUTIONS_TABLE_SUFFIX,
  CONTENT_FILE_BINDINGS_TABLE_SUFFIX,
} from "./const";
import { ContentEngineError } from "./errors";
import { shortenIdentifier } from "./indexes";

/** Whether a flag is on. Refuses anything but a boolean on the one kind that has it. */
const flagOf = (
  id: string,
  name: string,
  fieldValue: { kind: string },
  flag: "attachmentBindings" | "historicalAttribution",
  kind: "richText" | "user",
): boolean => {
  const value = (fieldValue as Record<string, unknown>)[flag];
  if (value === undefined) return false;
  if (typeof value !== "boolean") {
    throw new ContentEngineError(
      `Field "${name}" has a \`${flag}\` that is not \`true\` or \`false\`.`,
      { contentTypeId: id },
    );
  }
  if (value && fieldValue.kind !== kind) {
    throw new ContentEngineError(
      `Field "${name}" is a "${fieldValue.kind}" field with \`${flag}: true\`. Only a top-level \`field.${kind}()\` supports it.`,
      { contentTypeId: id },
    );
  }

  return value;
};

/**
 * Resolves `historicalAttribution` on user fields and `attachmentBindings` on
 * rich-text fields: which fields opted in, and the names of the side tables
 * that hold their metadata. Both are `null` when no field opted in, and the
 * content type then generates nothing new.
 */
export const resolveContentProvenance = ({
  fields,
  id,
  leaves,
  localization,
  tableName,
  tableNames,
}: {
  fields: ContentFieldMap;
  id: string;
  leaves: readonly ContentLeafColumn[];
  localization: ResolvedContentLocalizationConfig;
  tableName: string;
  /** Tables the content type generates already. */
  tableNames: readonly string[];
}): ResolvedContentProvenanceConfig => {
  const attributionFields: string[] = [];
  const bindingFields: string[] = [];
  const taken = new Set([
    ...Object.keys(fields),
    ...leaves.map(leaf => leaf.columnName),
  ]);

  for (const [name, fieldValue] of Object.entries(fields)) {
    if (flagOf(id, name, fieldValue, "attachmentBindings", "richText")) {
      bindingFields.push(name);
    }
    if (!flagOf(id, name, fieldValue, "historicalAttribution", "user")) {
      continue;
    }

    if (fieldValue.kind === "user" && fieldValue.multiple) {
      throw new ContentEngineError(
        `User field "${name}" is \`historicalAttribution: true\` and \`multiple: true\`. An attribution stands in for one missing account - drop one of them.`,
        { contentTypeId: id },
      );
    }
    if (fieldValue.required || !fieldValue.nullable) {
      throw new ContentEngineError(
        `User field "${name}" is \`historicalAttribution: true\` but ${fieldValue.required ? "required" : "not nullable"}. An attribution describes a record with no account, so the field has to be optional and nullable.`,
        { contentTypeId: id },
      );
    }

    const key = contentAttributionKey(name);
    if (taken.has(key)) {
      throw new ContentEngineError(
        `User field "${name}" is \`historicalAttribution: true\`, which reserves "${key}" for its result, but this content type already declares it. Rename one of them.`,
        { contentTypeId: id },
      );
    }
    attributionFields.push(name);
  }

  const generated = new Set([
    tableName,
    ...(localization.enabled ? [localization.translationTableName] : []),
    ...tableNames,
  ]);
  const sideTable = (suffix: string, flag: string): string => {
    const name = shortenIdentifier(`${tableName}${suffix}`);
    if (generated.has(name)) {
      throw new ContentEngineError(
        `\`${flag}\` generates the table "${name}", which this content type already uses. Rename the field that generates it.`,
        { contentTypeId: id },
      );
    }

    return name;
  };

  const attributions = () => {
    const table = sideTable(
      CONTENT_ATTRIBUTIONS_TABLE_SUFFIX,
      "historicalAttribution",
    );

    return {
      fields: attributionFields,
      primaryKeyName: shortenIdentifier(`${table}_pk`),
      tableName: table,
    };
  };
  const fileBindings = () => {
    const table = sideTable(
      CONTENT_FILE_BINDINGS_TABLE_SUFFIX,
      "attachmentBindings",
    );

    return {
      fields: bindingFields,
      fileIndexName: shortenIdentifier(`${table}_file_id_idx`),
      itemIndexName: shortenIdentifier(`${table}_item_id_idx`),
      localeKeyName: shortenIdentifier(`${table}_locale_key`),
      sharedKeyName: shortenIdentifier(`${table}_shared_key`),
      tableName: table,
      translationForeignKeyName: shortenIdentifier(`${table}_translation_fkey`),
    };
  };

  return {
    attributions: attributionFields.length > 0 ? attributions() : null,
    fileBindings: bindingFields.length > 0 ? fileBindings() : null,
  };
};
