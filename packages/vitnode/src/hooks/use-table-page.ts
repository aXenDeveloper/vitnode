"use client";

import type { ComponentType } from "react";

import { createElement } from "react";

import { useRelationPage } from "./use-relation-page";

interface Command {
  name: string;
  row: boolean;
  fields: Record<string, "text" | "https" | readonly string[]>;
}

interface Target {
  id: number;
}

interface Labels {
  error?: string;
  next?: string;
  label?: (key: string) => string;
}

/** All sent values are validated independently by the server. */
export function useTablePage<Row extends Target>(
  url: string,
  labels: Labels = {},
) {
  const page = useRelationPage<
    Row,
    Record<string, unknown>,
    { commands: Command[] }
  >(url);
  const label = labels.label ?? ((key: string) => key);
  const commands = page.meta?.commands ?? [];
  const render = (command: Command, row?: Target) => {
    const fields = Object.entries(command.fields);
    const op = command.name.toLowerCase();
    const choices = fields.filter(([, type]) => typeof type !== "string");
    if (choices.length === 1 && fields.length === 1) {
      const [key, values] = fields[0];
      if (typeof values !== "string") {
        return values.map(value =>
          createElement(
            "button",
            {
              type: "button",
              key: command.name + "-" + value,
              onClick: () =>
                void page.write({
                  op,
                  id: row?.id,
                  [key]: value.toLowerCase(),
                }),
            },
            label(value),
          ),
        );
      }
    }

    return createElement(
      "form",
      {
        key: command.name,
        method: "post",
        onSubmit: page.submit(data => ({
          ...Object.fromEntries(data),
          op,
          id: row?.id,
        })),
      },
      ...fields.map(([name, type]) =>
        createElement(
          "label",
          { key: name },
          label(name),
          typeof type === "string"
            ? createElement("input", {
                name,
                required: true,
                type: type === "https" ? "url" : "text",
              })
            : createElement(
                "select",
                { name, required: true },
                ...type.map(value =>
                  createElement(
                    "option",
                    { key: value, value: value.toLowerCase() },
                    label(value),
                  ),
                ),
              ),
        ),
      ),
      createElement("button", { type: "submit" }, label(command.name)),
    );
  };
  const controls = (row?: Target) =>
    commands.filter(c => c.row === !!row).map(c => render(c, row));
  const error = page.failed
    ? createElement("p", { role: "alert" }, labels.error ?? "Request failed")
    : null;
  const more = page.next
    ? createElement(
        "button",
        { type: "button", onClick: page.advance },
        labels.next ?? "Next",
      )
    : null;

  return { ...page, controls, error, more };
}

type TableProps<Row extends Target> = Omit<
  ReturnType<typeof useTablePage<Row>>,
  "rows"
> & { rows: Row[] };

/** The component and every layout decision belong to the plugin. */
export function tableView<Row extends Target>(
  url: string,
  View: ComponentType<TableProps<Row>>,
  labels?: Labels,
) {
  return function TableView() {
    const page = useTablePage<Row>(url, labels);

    return page.rows
      ? createElement(View, { ...page, rows: page.rows })
      : page.error;
  };
}
