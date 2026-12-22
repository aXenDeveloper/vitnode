import type { Icon as PhosphorIcon } from '@phosphor-icons/react'

import {
  BellIcon,
  GearSixIcon,
  NotePencilIcon,
  ShieldIcon,
  UserIcon,
  UsersIcon,
} from '@phosphor-icons/react/ssr'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from '@vitnode/core/components/ui/command'
import React from 'react'

import type { JsxNode } from '../jsx-code'

import { definePlayground } from '../shell'

interface Values extends Record<string, unknown> {
  label: string
  loop: boolean
  shouldFilter: boolean
  vimBindings: boolean
}

interface Item {
  disabled?: boolean
  icon: PhosphorIcon
  iconName: string
  label: string
  shortcut?: string
}

const GROUPS: { heading: string; items: Item[] }[] = [
  {
    heading: 'Suggestions',
    items: [
      { icon: NotePencilIcon, iconName: 'NotePencilIcon', label: 'New topic' },
      { icon: UsersIcon, iconName: 'UsersIcon', label: 'Search members' },
      {
        disabled: true,
        icon: ShieldIcon,
        iconName: 'ShieldIcon',
        label: 'Moderation queue',
      },
    ],
  },
  {
    heading: 'Settings',
    items: [
      {
        icon: UserIcon,
        iconName: 'UserIcon',
        label: 'Profile',
        shortcut: '⌘P',
      },
      {
        icon: BellIcon,
        iconName: 'BellIcon',
        label: 'Notifications',
        shortcut: '⌘N',
      },
      {
        icon: GearSixIcon,
        iconName: 'GearSixIcon',
        label: 'Settings',
        shortcut: '⌘S',
      },
    ],
  },
]

const PLACEHOLDER = 'Type a command or search…'
const EMPTY = 'No commands match. Try fewer letters.'

export default definePlayground<Values>({
  initial: {
    label: 'Command menu',
    loop: false,
    shouldFilter: true,
    vimBindings: true,
  },
  controls: {
    label: { kind: 'text', placeholder: 'Command menu' },
    shouldFilter: { kind: 'boolean' },
    loop: { kind: 'boolean' },
    vimBindings: { kind: 'boolean' },
  },
  render: (values) => (
    <Command
      className="w-full max-w-md rounded-xl border shadow-md"
      label={values.label || undefined}
      loop={values.loop}
      shouldFilter={values.shouldFilter}
      vimBindings={values.vimBindings}
    >
      <CommandInput placeholder={PLACEHOLDER} />
      <CommandList>
        <CommandEmpty>{EMPTY}</CommandEmpty>
        {GROUPS.map(({ heading, items }, index) => (
          <React.Fragment key={heading}>
            {index > 0 && <CommandSeparator />}
            <CommandGroup heading={heading}>
              {items.map(({ disabled, icon: Icon, label, shortcut }) => (
                <CommandItem disabled={disabled} key={label}>
                  <Icon aria-hidden weight="duotone" />
                  <span>{label}</span>
                  {shortcut ? (
                    <CommandShortcut>{shortcut}</CommandShortcut>
                  ) : null}
                </CommandItem>
              ))}
            </CommandGroup>
          </React.Fragment>
        ))}
      </CommandList>
    </Command>
  ),
  code: (values) => ({
    name: 'Command',
    props: {
      className: 'rounded-xl border shadow-md',
      label: values.label || undefined,
      shouldFilter: values.shouldFilter ? undefined : { expression: 'false' },
      loop: values.loop,
      vimBindings: values.vimBindings ? undefined : { expression: 'false' },
    },
    children: [
      { name: 'CommandInput', props: { placeholder: PLACEHOLDER } },
      {
        name: 'CommandList',
        children: [
          { name: 'CommandEmpty', children: [EMPTY] },
          ...GROUPS.flatMap(({ heading, items }, index): JsxNode[] => [
            ...(index > 0 ? [{ name: 'CommandSeparator' }] : []),
            {
              name: 'CommandGroup',
              props: { heading },
              children: items.map(
                ({ disabled, iconName, label, shortcut }) => ({
                  name: 'CommandItem',
                  props: { disabled },
                  children: [
                    {
                      name: iconName,
                      props: { 'aria-hidden': true, weight: 'duotone' },
                    },
                    { name: 'span', children: [label] },
                    shortcut
                      ? { name: 'CommandShortcut', children: [shortcut] }
                      : null,
                  ],
                }),
              ),
            },
          ]),
        ],
      },
    ],
  }),
})
