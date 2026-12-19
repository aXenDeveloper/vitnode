import { Kbd, KbdGroup } from '@vitnode/core/components/ui/kbd'
import { Label } from '@vitnode/core/components/ui/label'
import { Switch } from '@vitnode/core/components/ui/switch'
import React from 'react'

import type { JsxNode } from '../jsx-code'

import { definePlayground, PlaygroundText } from '../shell'

/** Symbols screen readers announce inconsistently, with the name they should hear. */
const SYMBOL_NAMES: Record<string, string> = {
  '⇧': 'Shift',
  '⌃': 'Control',
  '⌘': 'Command',
  '⌥': 'Option',
}

interface Values extends Record<string, unknown> {
  keys: string
  plus: boolean
}

const keysOf = (keys: string) => keys.split(/\s+/).filter(Boolean)

const keyCode = (key: string): JsxNode => {
  const name = SYMBOL_NAMES[key]
  if (!name) return { name: 'Kbd', children: [key] }

  return {
    name: 'Kbd',
    props: { title: name },
    children: [
      { name: 'span', props: { 'aria-hidden': 'true' }, children: [key] },
      { name: 'span', props: { className: 'sr-only' }, children: [name] },
    ],
  }
}

const KeyCap = ({ value }: { value: string }) => {
  const name = SYMBOL_NAMES[value]
  if (!name) return <Kbd>{value}</Kbd>

  return (
    <Kbd title={name}>
      <span aria-hidden="true">{value}</span>
      <span className="sr-only">{name}</span>
    </Kbd>
  )
}

const preset = (keys: string) => ({ label: keys, values: { keys } })

export default definePlayground<Values>({
  initial: { keys: '⌘ K', plus: false },
  presets: [
    preset('⌘ K'),
    preset('Ctrl C'),
    preset('⇧ ⌘ P'),
    preset('Esc'),
    preset('Enter'),
  ],
  controls: {
    Kbd: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <PlaygroundText
          id={id}
          onChange={(keys) => set({ keys })}
          placeholder="Keys, split by spaces"
          value={values.keys}
        />
      ),
    },
    KbdGroup: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <Label htmlFor={id}>
          <Switch
            checked={values.plus}
            disabled={keysOf(values.keys).length < 2}
            id={id}
            onCheckedChange={(plus) => set({ plus })}
          />
          Visible plus between keys
        </Label>
      ),
    },
  },
  render: (values) => {
    const keys = keysOf(values.keys)
    if (keys.length === 0) return <Kbd>Esc</Kbd>
    if (keys.length === 1) return <KeyCap value={keys[0]} />

    return (
      <KbdGroup>
        {keys.map((key, index) => (
          // A shortcut may repeat a key, so its place is its identity.
          // oxlint-disable-next-line react/no-array-index-key
          <React.Fragment key={index}>
            {values.plus && index > 0 ? (
              <span aria-hidden="true">+</span>
            ) : null}
            <KeyCap value={key} />
          </React.Fragment>
        ))}
      </KbdGroup>
    )
  },
  code: (values) => {
    const keys = keysOf(values.keys)
    if (keys.length === 0) return keyCode('Esc')
    if (keys.length === 1) return keyCode(keys[0])

    return {
      name: 'KbdGroup',
      children: keys.flatMap((key, index) =>
        values.plus && index > 0
          ? [
              {
                name: 'span',
                props: { 'aria-hidden': 'true' },
                children: ['+'],
              },
              keyCode(key),
            ]
          : [keyCode(key)],
      ),
    }
  },
})
