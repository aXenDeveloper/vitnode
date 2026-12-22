import { Button } from '@vitnode/core/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@vitnode/core/components/ui/dropdown-menu'

import type { JsxNode } from '../jsx-code'

import { definePlayground, unlessDefault } from '../shell'

interface Values extends Record<string, unknown> {
  align: 'center' | 'end' | 'start'
  alignOffset: number
  disabled: boolean
  inset: boolean
  side: 'bottom' | 'inline-end' | 'inline-start' | 'left' | 'right' | 'top'
  sideOffset: number
  variant: 'default' | 'destructive'
}

const shortcut = (keys: string): JsxNode => ({
  name: 'DropdownMenuShortcut',
  children: [keys],
})

export default definePlayground<Values>({
  initial: {
    align: 'start',
    alignOffset: 0,
    disabled: false,
    inset: false,
    side: 'bottom',
    sideOffset: 4,
    variant: 'default',
  },
  controls: {
    side: { kind: 'select' },
    align: { kind: 'select' },
    sideOffset: { kind: 'number', min: 0, max: 48, step: 2 },
    alignOffset: { kind: 'number', min: -48, max: 48, step: 2 },
    variant: { kind: 'select' },
    inset: { kind: 'boolean' },
    disabled: { kind: 'boolean' },
  },
  render: (values) => (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="outline">Open menu</Button>}
      />
      <DropdownMenuContent
        align={values.align}
        alignOffset={values.alignOffset}
        className="w-56"
        side={values.side}
        sideOffset={values.sideOffset}
      >
        <DropdownMenuLabel inset={values.inset}>My account</DropdownMenuLabel>
        <DropdownMenuItem inset={values.inset}>
          Profile
          <DropdownMenuShortcut>⇧⌘P</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem disabled={values.disabled} inset={values.inset}>
          Settings
          <DropdownMenuShortcut>⌘S</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuCheckboxItem defaultChecked>
          Show online status
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem inset={values.inset} variant={values.variant}>
          Sign out
          <DropdownMenuShortcut>⇧⌘Q</DropdownMenuShortcut>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  ),
  code: (values) => ({
    name: 'DropdownMenu',
    children: [
      {
        name: 'DropdownMenuTrigger',
        props: {
          render: {
            expression: '<Button variant="outline">Open menu</Button>',
          },
        },
      },
      {
        name: 'DropdownMenuContent',
        props: {
          className: 'w-56',
          side: unlessDefault(values.side, 'bottom'),
          align: unlessDefault(values.align, 'start'),
          sideOffset: unlessDefault(values.sideOffset, 4),
          alignOffset: unlessDefault(values.alignOffset, 0),
        },
        children: [
          {
            name: 'DropdownMenuLabel',
            props: { inset: values.inset },
            children: ['My account'],
          },
          {
            name: 'DropdownMenuItem',
            props: { inset: values.inset },
            children: ['Profile', shortcut('⇧⌘P')],
          },
          {
            name: 'DropdownMenuItem',
            props: { inset: values.inset, disabled: values.disabled },
            children: ['Settings', shortcut('⌘S')],
          },
          {
            name: 'DropdownMenuCheckboxItem',
            props: { defaultChecked: true },
            children: ['Show online status'],
          },
          { name: 'DropdownMenuSeparator' },
          {
            name: 'DropdownMenuItem',
            props: {
              inset: values.inset,
              variant: unlessDefault(values.variant, 'default'),
            },
            children: ['Sign out', shortcut('⇧⌘Q')],
          },
        ],
      },
    ],
  }),
})
