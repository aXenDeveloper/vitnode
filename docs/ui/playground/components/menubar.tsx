import {
  Menubar,
  MenubarCheckboxItem,
  MenubarContent,
  MenubarItem,
  MenubarLabel,
  MenubarMenu,
  MenubarRadioGroup,
  MenubarRadioItem,
  MenubarSeparator,
  MenubarShortcut,
  MenubarTrigger,
} from "@vitnode/core/components/ui/menubar";

import type { JsxNode } from "../jsx-code";

import { definePlayground, unlessDefault } from "../shell";

interface Values extends Record<string, unknown> {
  align: "center" | "end" | "start";
  alignOffset: number;
  disabled: boolean;
  loopFocus: boolean;
  modal: boolean;
  side: "bottom" | "inline-end" | "inline-start" | "left" | "right" | "top";
  sideOffset: number;
}

interface Row {
  checked?: boolean;
  kind?: "checkbox" | "label" | "radio" | "separator";
  label?: string;
  shortcut?: string;
}

const MENUS: { className: string; rows: Row[]; trigger: string }[] = [
  {
    trigger: "File",
    className: "w-56",
    rows: [
      { label: "New tab", shortcut: "⌘T" },
      { label: "New window", shortcut: "⌘N" },
      { kind: "separator" },
      { label: "Print…", shortcut: "⌘P" },
    ],
  },
  {
    trigger: "Edit",
    className: "w-56",
    rows: [
      { label: "Undo", shortcut: "⌘Z" },
      { label: "Redo", shortcut: "⇧⌘Z" },
    ],
  },
  {
    trigger: "View",
    className: "w-60",
    rows: [
      { kind: "checkbox", label: "Always show bookmarks bar", checked: true },
      { kind: "checkbox", label: "Always show full URLs" },
    ],
  },
  {
    trigger: "Profiles",
    className: "w-52",
    rows: [
      { kind: "label", label: "Switch profile" },
      { kind: "radio", label: "Andy" },
      { kind: "radio", label: "Benoit" },
      { kind: "radio", label: "Luis" },
    ],
  },
];

const DEFAULT_PROFILE = "benoit";

const renderRows = (rows: Row[]) => {
  const radios = rows.filter(row => row.kind === "radio");
  const rest = rows.filter(row => row.kind !== "radio");

  return (
    <>
      {rest.map((row, index) => {
        if (row.kind === "separator")
          // Separators have no identity beyond their position.
          // oxlint-disable-next-line react/no-array-index-key
          return <MenubarSeparator key={index} />;
        if (row.kind === "label")
          return (
            <MenubarLabel inset key={row.label}>
              {row.label}
            </MenubarLabel>
          );
        if (row.kind === "checkbox")
          return (
            <MenubarCheckboxItem defaultChecked={row.checked} key={row.label}>
              {row.label}
            </MenubarCheckboxItem>
          );

        return (
          <MenubarItem key={row.label}>
            {row.label}
            {row.shortcut ? (
              <MenubarShortcut>{row.shortcut}</MenubarShortcut>
            ) : null}
          </MenubarItem>
        );
      })}
      {radios.length ? (
        <MenubarRadioGroup defaultValue={DEFAULT_PROFILE}>
          {radios.map(row => (
            <MenubarRadioItem
              key={row.label}
              value={row.label?.toLowerCase() ?? ""}
            >
              {row.label}
            </MenubarRadioItem>
          ))}
        </MenubarRadioGroup>
      ) : null}
    </>
  );
};

const codeRows = (rows: Row[]): JsxNode[] => {
  const radios = rows.filter(row => row.kind === "radio");
  const rest: JsxNode[] = rows
    .filter(row => row.kind !== "radio")
    .map(row => {
      if (row.kind === "separator") return { name: "MenubarSeparator" };
      if (row.kind === "label")
        return {
          name: "MenubarLabel",
          props: { inset: true },
          children: [row.label],
        };
      if (row.kind === "checkbox")
        return {
          name: "MenubarCheckboxItem",
          props: { defaultChecked: row.checked },
          children: [row.label],
        };

      return {
        name: "MenubarItem",
        children: [
          row.label,
          row.shortcut
            ? { name: "MenubarShortcut", children: [row.shortcut] }
            : null,
        ],
      };
    });

  if (!radios.length) return rest;

  return [
    ...rest,
    {
      name: "MenubarRadioGroup",
      props: { defaultValue: DEFAULT_PROFILE },
      children: radios.map(row => ({
        name: "MenubarRadioItem",
        props: { value: row.label?.toLowerCase() },
        children: [row.label],
      })),
    },
  ];
};

export default definePlayground<Values>({
  initial: {
    align: "start",
    alignOffset: -4,
    disabled: false,
    loopFocus: true,
    modal: true,
    side: "bottom",
    sideOffset: 8,
  },
  controls: {
    loopFocus: { kind: "boolean" },
    modal: { kind: "boolean" },
    disabled: { kind: "boolean" },
    side: { kind: "select" },
    align: { kind: "select" },
    sideOffset: { kind: "number", min: 0, max: 48, step: 2 },
    alignOffset: { kind: "number", min: -48, max: 48, step: 2 },
  },
  render: values => (
    <Menubar
      disabled={values.disabled}
      loopFocus={values.loopFocus}
      modal={values.modal}
    >
      {MENUS.map(menu => (
        <MenubarMenu key={menu.trigger}>
          <MenubarTrigger>{menu.trigger}</MenubarTrigger>
          <MenubarContent
            align={values.align}
            alignOffset={values.alignOffset}
            className={menu.className}
            side={values.side}
            sideOffset={values.sideOffset}
          >
            {renderRows(menu.rows)}
          </MenubarContent>
        </MenubarMenu>
      ))}
    </Menubar>
  ),
  code: values => ({
    name: "Menubar",
    props: {
      loopFocus: values.loopFocus ? undefined : { expression: "false" },
      modal: values.modal ? undefined : { expression: "false" },
      disabled: values.disabled,
    },
    children: MENUS.map(menu => ({
      name: "MenubarMenu",
      children: [
        { name: "MenubarTrigger", children: [menu.trigger] },
        {
          name: "MenubarContent",
          props: {
            className: menu.className,
            side: unlessDefault(values.side, "bottom"),
            align: unlessDefault(values.align, "start"),
            sideOffset: unlessDefault(values.sideOffset, 8),
            alignOffset: unlessDefault(values.alignOffset, -4),
          },
          children: codeRows(menu.rows),
        },
      ],
    })),
  }),
});
