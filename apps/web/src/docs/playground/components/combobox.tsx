import { AutoForm } from '@vitnode/core/components/form/auto-form'
import { AutoFormCombobox } from '@vitnode/core/components/form/fields/combobox'
import { z } from 'zod'

import { definePlayground, PlaygroundSelect } from '../shell'

interface Values extends Record<string, unknown> {
  description: string
  disabled: boolean
  label: string
  labels: 'flat' | 'grouped'
  maxVisibleChips: number
  multiple: boolean
  placeholder: string
  showClear: boolean
}

const CATEGORIES = [
  { group: 'Community', label: 'Announcements', value: 'announcements' },
  { group: 'Community', label: 'General discussion', value: 'general' },
  { group: 'Community', label: 'Off-topic', value: 'off-topic' },
  { group: 'Help', label: 'Help & support', value: 'support' },
  { group: 'Help', label: 'Bug reports', value: 'bugs' },
  { group: 'Make', label: 'Plugins & themes', value: 'plugins' },
  { group: 'Make', label: 'Showcase', value: 'showcase' },
] as const

const VALUES = CATEGORIES.map((category) => category.value) as [
  (typeof CATEGORIES)[number]['value'],
  ...(typeof CATEGORIES)[number]['value'][],
]

const single = z.object({ category: z.enum(VALUES) })
const multiple = z.object({
  category: z
    .array(z.enum(VALUES))
    .min(1, 'Pick at least one category')
    .default(['general', 'support', 'plugins', 'showcase']),
})

const SINGLE = {
  description: 'Where your thread will be posted.',
  label: 'Category',
  maxVisibleChips: 0,
  multiple: false,
  placeholder: 'Search categories...',
} satisfies Partial<Values>

export default definePlayground<Values>({
  initial: {
    ...SINGLE,
    disabled: false,
    labels: 'flat',
    showClear: false,
  },
  presets: [
    { label: 'single', values: SINGLE },
    {
      label: 'multiple',
      values: {
        description: 'Only the first three show up.',
        label: 'Cross-post to',
        maxVisibleChips: 3,
        multiple: true,
        placeholder: 'Add a category...',
      },
    },
  ],
  controls: {
    label: { kind: 'text' },
    description: { kind: 'text' },
    labels: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <PlaygroundSelect
          id={id}
          onChange={(value) => set({ labels: value as Values['labels'] })}
          options={['flat', 'grouped']}
          value={values.labels}
        />
      ),
    },
    placeholder: { kind: 'text', placeholder: 'Select an option' },
    multiple: { kind: 'boolean' },
    maxVisibleChips: {
      kind: 'number',
      min: 0,
      disabled: (values) => !values.multiple,
    },
    showClear: { kind: 'boolean', disabled: (values) => values.multiple },
    disabled: { kind: 'boolean' },
  },
  render: (values) => (
    <AutoForm
      className="w-80"
      disableBeforeUnload
      fields={[
        {
          id: 'category',
          component: (props) => (
            <AutoFormCombobox
              {...props}
              description={values.description || undefined}
              disabled={values.disabled}
              label={values.label || undefined}
              labels={
                values.labels === 'grouped'
                  ? [...CATEGORIES]
                  : CATEGORIES.map(({ label, value }) => ({ label, value }))
              }
              maxVisibleChips={
                values.multiple && values.maxVisibleChips > 0
                  ? values.maxVisibleChips
                  : undefined
              }
              multiple={values.multiple}
              placeholder={values.placeholder || undefined}
              showClear={!values.multiple && values.showClear}
            />
          ),
        },
      ]}
      formSchema={values.multiple ? multiple : single}
      key={String(values.multiple)}
      layout={(rendered) => <>{rendered.category}</>}
    />
  ),
  code: (values) => ({
    name: 'AutoFormCombobox',
    props: {
      '{...props}': true,
      label: values.label || undefined,
      description: values.description || undefined,
      labels: {
        expression:
          values.labels === 'grouped' ? 'groupedCategories' : 'categories',
      },
      placeholder: values.placeholder || undefined,
      multiple: values.multiple,
      maxVisibleChips:
        values.multiple && values.maxVisibleChips > 0
          ? values.maxVisibleChips
          : undefined,
      showClear: !values.multiple && values.showClear,
      disabled: values.disabled,
    },
  }),
})
