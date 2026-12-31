"use client";

import type {
  ActionMap,
  FieldMap,
  PublicRecord,
  RecordContract,
  RecordInput,
} from "@vitnode/api/lib/record-contract";
import type { ComponentType, ReactNode } from "react";

import { createElement, Fragment } from "react";

import { useJsonResource } from "./use-json-resource";
import { useCursor } from "./use-relation-page";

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
  const cursor = useCursor(url);
  const { data, failed, submit, write } = useJsonResource(cursor.url, contract);

  const { action, controls } = recordControls(
    contract.actions,
    data?.allowed,
    submit,
  );

  return {
    action,
    controls,
    failed,
    rows: data?.rows,
    write,
    next: data?.next,
    advance: () => cursor.advance(data?.next),
    reset: cursor.reset,
  };
}

type ViewProps<F extends FieldMap, A extends ActionMap> = Omit<
  ReturnType<typeof useRecords<F, A>>,
  "rows"
> & {
  error: ReactNode;
  rows: PublicRecord<F>[];
};

/** Mount a developer-provided component only once its initial data is ready. */
export function recordView<F extends FieldMap, A extends ActionMap>(
  url: string,
  contract: RecordContract<F, A>,
  View: ComponentType<ViewProps<F, A>>,
) {
  return function RecordView() {
    const resource = useRecords(url, contract);
    const error = resource.failed
      ? createElement("p", { role: "alert" }, "Request failed")
      : null;

    return resource.rows
      ? createElement(View, { ...resource, error, rows: resource.rows })
      : error;
  };
}

function recordControls<A extends ActionMap>(
  actions: A,
  permitted: string[] | undefined,
  submit: ReturnType<typeof useJsonResource<unknown, RecordInput>>["submit"],
) {
  const action = (name: keyof A & string, row?: Target) => {
    const allowed = row ? row.allowed : permitted;
    if (!allowed?.includes(name)) return null;
    const entries = Object.entries(actions[name] ?? {});
    const onSubmit = submit(fields => {
      const pairs = entries.map(([field, kind]) => {
        const raw = fields.get(field);
        const value = typeof raw === "string" ? raw : "";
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
      { key: name, method: "post", onSubmit },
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

  const controls = (row?: Target) =>
    (row ? row.allowed : permitted)?.map(name => action(name, row));

  return { action, controls };
}

interface ActionData<Row> {
  rows: (Row & Target)[];
  actions: ActionMap;
  allowed: string[];
}

/** Render only the actions exposed by the current server response. */
export function useQueryActions<Row = Record<string, unknown>>(url: string) {
  const { data, failed, write, submit } = useJsonResource<
    ActionData<Row>,
    RecordInput
  >(url);

  return {
    ...recordControls(data?.actions ?? {}, data?.allowed, submit),
    rows: data?.rows,
    failed,
    write,
  };
}

type ActionProps<Row> = Omit<
  ReturnType<typeof useQueryActions<Row>>,
  "rows"
> & {
  rows: ActionData<Row>["rows"];
  each: (
    render: (row: Row & Target, actions: ReactNode) => ReactNode,
  ) => ReactNode;
  error: ReactNode;
};

export function actionView<Row>(
  url: string,
  View: ComponentType<ActionProps<Row>>,
  failure: ReactNode = "Request failed",
) {
  return function ActionView() {
    const resource = useQueryActions<Row>(url);
    const error = resource.failed
      ? createElement("p", { role: "alert" }, failure)
      : null;

    const rows = resource.rows;
    if (!rows) return error;
    const each: ActionProps<Row>["each"] = render =>
      rows.map(row =>
        createElement(
          Fragment,
          { key: row.id },
          render(row, resource.controls(row)),
        ),
      );

    return createElement(View, { ...resource, each, error, rows });
  };
}
