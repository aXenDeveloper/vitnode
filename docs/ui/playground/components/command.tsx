import type { Icon as PhosphorIcon } from "@phosphor-icons/react";

import {
  BellIcon,
  GearSixIcon,
  NotePencilIcon,
  ShieldIcon,
  UserIcon,
  UsersIcon,
} from "@phosphor-icons/react/ssr";
import { Card, CardFooter } from "@vitnode/core/components/ui/card";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@vitnode/core/components/ui/command";
import { Kbd } from "@vitnode/core/components/ui/kbd";
import { toast } from "sonner";

import type { JsxNode } from "../jsx-code";

import { definePlayground } from "../shell";

interface Values extends Record<string, unknown> {
  label: string;
  loop: boolean;
  shouldFilter: boolean;
  vimBindings: boolean;
}

interface Item {
  context: string;
  disabled?: boolean;
  icon: PhosphorIcon;
  iconName: string;
  label: string;
  shortcut?: string;
}

const GROUPS: { heading: string; items: Item[] }[] = [
  {
    heading: "Suggestions",
    items: [
      {
        icon: NotePencilIcon,
        iconName: "NotePencilIcon",
        label: "New topic",
        context: "Forum",
        shortcut: "1",
      },
      {
        icon: UsersIcon,
        iconName: "UsersIcon",
        label: "Search members",
        context: "Community",
        shortcut: "2",
      },
      {
        disabled: true,
        icon: ShieldIcon,
        iconName: "ShieldIcon",
        label: "Moderation queue",
        context: "ModCP",
      },
    ],
  },
  {
    heading: "Settings",
    items: [
      {
        icon: UserIcon,
        iconName: "UserIcon",
        label: "Profile",
        context: "Account",
        shortcut: "3",
      },
      {
        icon: BellIcon,
        iconName: "BellIcon",
        label: "Notifications",
        context: "Email and alerts",
      },
      {
        icon: GearSixIcon,
        iconName: "GearSixIcon",
        label: "Settings",
        context: "AdminCP",
      },
    ],
  },
];

const PLACEHOLDER = "Type a command or search…";
const EMPTY = "No commands match. Try fewer letters.";

const selectCommand = (label: string) =>
  toast("Command selected", { description: label });

export default definePlayground<Values>({
  initial: {
    label: "Command menu",
    loop: false,
    shouldFilter: true,
    vimBindings: true,
  },
  controls: {
    label: { kind: "text", placeholder: "Command menu" },
    shouldFilter: { kind: "boolean" },
    loop: { kind: "boolean" },
    vimBindings: { kind: "boolean" },
  },
  render: values => (
    <Card className="not-prose w-full max-w-150!" variant="secondary">
      <Command
        label={values.label || undefined}
        loop={values.loop}
        onKeyDown={event => {
          if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
            return;
          const key = /^Digit(\d)$/.exec(event.code)?.[1];
          if (!key) return;
          const item = event.currentTarget.querySelector<HTMLElement>(
            `[data-shortcut="${key}"]`,
          );
          if (!item || item.closest("[hidden]")) return;
          event.preventDefault();
          item.click();
        }}
        shouldFilter={values.shouldFilter}
        vimBindings={values.vimBindings}
      >
        <CommandInput hint="↵ Enter" placeholder={PLACEHOLDER} />
        <CommandList>
          <CommandEmpty>{EMPTY}</CommandEmpty>
          {GROUPS.map(({ heading, items }) => (
            <CommandGroup heading={heading} key={heading}>
              {items.map(
                ({ context, disabled, icon: Icon, label, shortcut }) => (
                  <CommandItem
                    data-shortcut={shortcut}
                    disabled={disabled}
                    key={label}
                    onSelect={() => selectCommand(label)}
                    value={label}
                  >
                    <Icon aria-hidden weight="duotone" />
                    <span className="min-w-0 truncate">{label}</span>
                    <span className="text-muted-foreground max-w-2/5 truncate max-sm:hidden">
                      {context}
                    </span>
                    {shortcut ? (
                      <CommandShortcut>
                        <Kbd>Alt</Kbd>
                        <Kbd>{shortcut}</Kbd>
                      </CommandShortcut>
                    ) : null}
                  </CommandItem>
                ),
              )}
            </CommandGroup>
          ))}
        </CommandList>
      </Command>
      <CardFooter className="justify-between pointer-coarse:hidden">
        <span className="flex items-center gap-1">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd> to navigate
        </span>
        <span className="flex items-center gap-1">
          <Kbd>↵</Kbd> to select
        </span>
      </CardFooter>
    </Card>
  ),
  code: values => ({
    name: "Card",
    props: { className: "w-full max-w-150", variant: "secondary" },
    children: [
      {
        name: "Command",
        props: {
          label: values.label || undefined,
          shouldFilter: values.shouldFilter
            ? undefined
            : { expression: "false" },
          loop: values.loop,
          vimBindings: values.vimBindings ? undefined : { expression: "false" },
        },
        children: [
          {
            name: "CommandInput",
            props: { hint: "↵ Enter", placeholder: PLACEHOLDER },
          },
          {
            name: "CommandList",
            children: [
              { name: "CommandEmpty", children: [EMPTY] },
              ...GROUPS.map(({ heading, items }): JsxNode => ({
                name: "CommandGroup",
                props: { heading },
                children: items.map(
                  ({ context, disabled, iconName, label, shortcut }) => ({
                    name: "CommandItem",
                    props: { disabled, value: label },
                    children: [
                      {
                        name: iconName,
                        props: { "aria-hidden": true, weight: "duotone" },
                      },
                      {
                        name: "span",
                        props: { className: "min-w-0 truncate" },
                        children: [label],
                      },
                      {
                        name: "span",
                        props: {
                          className:
                            "text-muted-foreground max-w-2/5 truncate max-sm:hidden",
                        },
                        children: [context],
                      },
                      shortcut
                        ? {
                            name: "CommandShortcut",
                            children: [
                              { name: "Kbd", children: ["Alt"] },
                              { name: "Kbd", children: [shortcut] },
                            ],
                          }
                        : null,
                    ],
                  }),
                ),
              })),
            ],
          },
        ],
      },
      {
        name: "CardFooter",
        props: {
          className: "justify-between pointer-coarse:hidden",
        },
        children: [
          {
            name: "span",
            props: { className: "flex items-center gap-1" },
            children: [
              { name: "Kbd", children: ["↑"] },
              { name: "Kbd", children: ["↓"] },
              " to navigate",
            ],
          },
          {
            name: "span",
            props: { className: "flex items-center gap-1" },
            children: [{ name: "Kbd", children: ["↵"] }, " to select"],
          },
        ],
      },
    ],
  }),
});
