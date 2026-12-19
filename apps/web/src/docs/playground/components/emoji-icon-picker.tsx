import type { EmojiIconValue } from '@vitnode/core/lib/emoji-icon'

import { EmojiIconPicker } from '@vitnode/core/components/ui/emoji-icon-picker'
import { Label } from '@vitnode/core/components/ui/label'
import { serializeEmojiIcon } from '@vitnode/core/lib/emoji-icon'
import React from 'react'

import { definePlayground, PlaygroundSelect } from '../shell'

type Allow = "['emoji', 'icon']" | "['emoji']" | "['icon']"

interface Values extends Record<string, unknown> {
  allow: Allow
  allowRemove: boolean
  disabled: boolean
  placeholder: string
}

const ALLOW: Record<Allow, readonly ('emoji' | 'icon')[]> = {
  "['emoji', 'icon']": ['emoji', 'icon'],
  "['emoji']": ['emoji'],
  "['icon']": ['icon'],
}

const PickerStage = ({ values }: { values: Values }) => {
  const id = React.useId()
  const [value, setValue] = React.useState<EmojiIconValue | undefined>({
    type: 'emoji',
    value: '🚀',
  })

  return (
    <div className="flex w-72 flex-col gap-2">
      <Label htmlFor={id}>Category icon</Label>
      <EmojiIconPicker
        allow={ALLOW[values.allow]}
        allowRemove={values.allowRemove}
        disabled={values.disabled}
        id={id}
        onChange={setValue}
        placeholder={values.placeholder || undefined}
        value={value}
      />
      <p className="text-muted-foreground text-sm leading-relaxed">
        Stored as: <code>{serializeEmojiIcon(value) || 'empty string'}</code>
      </p>
    </div>
  )
}

export default definePlayground<Values>({
  initial: {
    allow: "['emoji', 'icon']",
    allowRemove: true,
    disabled: false,
    placeholder: '',
  },
  controls: {
    allow: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <PlaygroundSelect
          id={id}
          onChange={(allow) => set({ allow: allow as Allow })}
          options={Object.keys(ALLOW)}
          value={values.allow}
        />
      ),
    },
    allowRemove: { kind: 'boolean' },
    placeholder: { kind: 'text', placeholder: 'Pick an emoji or icon' },
    disabled: { kind: 'boolean' },
  },
  render: (values) => <PickerStage values={values} />,
  code: (values) => ({
    name: 'EmojiIconPicker',
    props: {
      allow:
        values.allow === "['emoji', 'icon']"
          ? undefined
          : { expression: values.allow },
      allowRemove: values.allowRemove,
      disabled: values.disabled,
      onChange: { expression: 'setIcon' },
      placeholder: values.placeholder || undefined,
      value: { expression: 'icon' },
    },
  }),
})
