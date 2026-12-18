import { CursorClickIcon } from '@phosphor-icons/react/ssr'
import {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from '@vitnode/core/components/ui/context-menu'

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

const TRIGGER_CLASS =
  'flex h-40 items-center justify-center rounded-xl border-2 border-dashed'

const shortcut = (keys: string): JsxNode => ({
  name: 'ContextMenuShortcut',
  children: [keys],
})

export default definePlayground<Values>({
  initial: {
    align: 'start',
    alignOffset: 0,
    disabled: true,
    inset: false,
    side: 'bottom',
    sideOffset: 4,
    variant: 'destructive',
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
    <ContextMenu>
      <ContextMenuTrigger className="border-muted-foreground/30 bg-muted/40 text-muted-foreground flex h-40 w-full max-w-sm flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-4 text-center">
        <CursorClickIcon aria-hidden className="size-6" weight="duotone" />
        <span className="text-foreground text-sm font-medium text-balance">
          Right-click here
        </span>
        <span className="text-xs leading-relaxed text-pretty">
          On a touch device, long-press instead.
        </span>
      </ContextMenuTrigger>
      <ContextMenuContent
        align={values.align}
        alignOffset={values.alignOffset}
        className="w-56"
        side={values.side}
        sideOffset={values.sideOffset}
      >
        <ContextMenuItem inset={values.inset}>
          Back
          <ContextMenuShortcut>⌘[</ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem disabled={values.disabled} inset={values.inset}>
          Forward
          <ContextMenuShortcut>⌘]</ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem inset={values.inset}>
          Reload
          <ContextMenuShortcut>⌘R</ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuCheckboxItem defaultChecked>
          Show bookmarks bar
        </ContextMenuCheckboxItem>
        <ContextMenuSeparator />
        <ContextMenuItem inset={values.inset} variant={values.variant}>
          Delete
          <ContextMenuShortcut>⌘⌫</ContextMenuShortcut>
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  ),
  code: (values) => ({
    name: 'ContextMenu',
    children: [
      {
        name: 'ContextMenuTrigger',
        props: { className: TRIGGER_CLASS },
        children: ['Right-click here'],
      },
      {
        name: 'ContextMenuContent',
        props: {
          className: 'w-56',
          side: unlessDefault(values.side, 'bottom'),
          align: unlessDefault(values.align, 'start'),
          sideOffset: unlessDefault(values.sideOffset, 4),
          alignOffset: unlessDefault(values.alignOffset, 0),
        },
        children: [
          {
            name: 'ContextMenuItem',
            props: { inset: values.inset },
            children: ['Back', shortcut('⌘[')],
          },
          {
            name: 'ContextMenuItem',
            props: { inset: values.inset, disabled: values.disabled },
            children: ['Forward', shortcut('⌘]')],
          },
          {
            name: 'ContextMenuItem',
            props: { inset: values.inset },
            children: ['Reload', shortcut('⌘R')],
          },
          { name: 'ContextMenuSeparator' },
          {
            name: 'ContextMenuCheckboxItem',
            props: { defaultChecked: true },
            children: ['Show bookmarks bar'],
          },
          { name: 'ContextMenuSeparator' },
          {
            name: 'ContextMenuItem',
            props: {
              inset: values.inset,
              variant: unlessDefault(values.variant, 'default'),
            },
            children: ['Delete', shortcut('⌘⌫')],
          },
        ],
      },
    ],
  }),
})
