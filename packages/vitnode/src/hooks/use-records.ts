"use client";

import type {
  ActionMap,
  FieldMap,
  RecordContract,
} from "@vitnode/api/lib/record-contract";

import { createElement } from "react";

import { useJsonResource } from "./use-json-resource";

interface Target {
  id: number;
  allowed: string[];
}

const fieldType = {
  count: "number",
  flag: "checkbox",
  instant: "datetime-local",
  int: "number",
  text: "text",
} as const;

/** A single form control for one explicitly requested command. The page owns its layout. */
export function useRecords<F extends FieldMap, A extends ActionMap>(
  url: string,
  contract: RecordContract<F, A>,
) {
  const { data, failed, submit, write } = useJsonResource(url, contract);

  const action = (name: keyof A & string, row?: Target) => {
    const allowed = row ? row.allowed : data?.allowed;
    if (!allowed?.includes(name)) return null;
    const entries = Object.entries(contract.actions[name] ?? {});
    const onSubmit = submit(fields => {
      const pairs = entries.map(([field, kind]) => {
        const value = String(fields.get(field) ?? "");
        if (kind === "flag") return [field, fields.has(field)];
        if (kind === "int" || kind === "count") return [field, Number(value)];
        if (kind === "instant") {
          const time = new Date(value);

          return [
            field,
            Number.isNaN(time.getTime()) ? value : time.toISOString(),
          ];
        }

        return [field, value];
      });

      return {
        ...Object.fromEntries(pairs),
        id: row?.id,
        op: name.toLowerCase(),
      };
    });

    return createElement(
      "form",
      { method: "post", onSubmit },
      ...entries.map(([field, kind]) =>
        createElement(
          "label",
          { key: field },
          field,
          createElement("input", {
            name: field,
            required: kind !== "flag",
            type: fieldType[kind],
            min: kind === "int" ? 1 : kind === "count" ? 0 : undefined,
          }),
        ),
      ),
      createElement("button", { type: "submit" }, name),
    );
  };

  return { action, failed, rows: data?.rows, write };
}
