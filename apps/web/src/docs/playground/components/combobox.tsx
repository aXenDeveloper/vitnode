import { AutoForm } from '@vitnode/core/components/form/auto-form'
import {
  AutoFormCombobox,
  type ComboboxAsyncItem,
} from '@vitnode/core/components/form/fields/combobox'
import { Avatar, AvatarFallback } from '@vitnode/core/components/ui/avatar'
import { ComboboxMatch } from '@vitnode/core/components/ui/combobox'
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

const REVIEWERS = [
  {
    group: 'Design',
    label: 'Mila Chen',
    role: 'Product designer',
    value: 'mila',
  },
  { group: 'Design', label: 'Jon Bell', role: 'Design lead', value: 'jon' },
  {
    group: 'Design',
    label: 'Priya Shah',
    role: 'Brand designer',
    value: 'priya',
  },
  {
    group: 'Engineering',
    label: 'Sara Ali',
    role: 'Staff engineer',
    value: 'sara',
  },
  {
    group: 'Engineering',
    label: 'Leo Martins',
    role: 'Frontend',
    value: 'leo',
  },
  {
    group: 'Engineering',
    label: 'Nina Petrova',
    role: 'Backend',
    value: 'nina',
  },
  { group: 'Engineering', label: 'Tom Becker', role: 'iOS', value: 'tom' },
  {
    group: 'Product',
    label: 'Elif Kaya',
    role: 'Head of product',
    value: 'elif',
  },
  {
    group: 'Product',
    label: 'Daniel Park',
    role: 'Product manager',
    value: 'daniel',
  },
] as const

const roles = new Map<string, string>(
  REVIEWERS.map(({ value, role }) => [value, role]),
)
const members = REVIEWERS.map(({ label, value }) => ({ label, value }))
const reviewer = z.enum(members.map(({ value }) => value))
const single = z.object({ reviewers: reviewer })
const multiple = z.object({
  reviewers: z
    .array(reviewer)
    .min(1, 'Pick at least one reviewer.')
    .default(['mila', 'sara']),
})

const ReviewerAvatar = ({
  name,
  compact = false,
}: {
  compact?: boolean
  name: string
}) => (
  <Avatar aria-hidden className={compact ? 'size-5' : 'size-6'}>
    <AvatarFallback className="bg-foreground/5 text-muted-foreground text-[0.625rem]">
      {name
        .split(' ')
        .map((part) => part[0])
        .join('')}
    </AvatarFallback>
  </Avatar>
)

const renderReviewer = ({ label, value }: ComboboxAsyncItem) => (
  <>
    <ReviewerAvatar name={label} />
    <span className="flex min-w-0 items-baseline gap-2">
      <span className="shrink-0">
        <ComboboxMatch>{label}</ComboboxMatch>
      </span>
      <span className="text-muted-foreground truncate text-xs">
        {roles.get(value)}
      </span>
    </span>
  </>
)

const renderReviewerChip = ({ label }: ComboboxAsyncItem) => (
  <span className="flex min-w-0 items-center gap-1.5">
    <ReviewerAvatar compact name={label} />
    <span className="truncate">{label}</span>
  </span>
)

const MULTIPLE = {
  description: '',
  disabled: false,
  label: 'Reviewers',
  labels: 'grouped',
  maxVisibleChips: 0,
  multiple: true,
  placeholder: 'Add reviewers…',
  showClear: false,
} satisfies Values

export default definePlayground<Values>({
  initial: MULTIPLE,
  presets: [
    { label: 'multiple', values: MULTIPLE },
    {
      label: 'single',
      values: {
        ...MULTIPLE,
        label: 'Reviewer',
        multiple: false,
        placeholder: 'Find a reviewer…',
        showClear: true,
      },
    },
    { label: 'limited', values: { ...MULTIPLE, maxVisibleChips: 1 } },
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
      className="w-full max-w-105"
      disableBeforeUnload
      fields={[
        {
          id: 'reviewers',
          component: (props) => (
            <AutoFormCombobox
              {...props}
              description={values.description || undefined}
              disabled={values.disabled}
              label={values.label || undefined}
              labels={values.labels === 'grouped' ? [...REVIEWERS] : members}
              maxVisibleChips={
                values.multiple && values.maxVisibleChips > 0
                  ? values.maxVisibleChips
                  : undefined
              }
              multiple={values.multiple}
              placeholder={values.placeholder || undefined}
              renderChip={renderReviewerChip}
              renderItem={renderReviewer}
              showClear={!values.multiple && values.showClear}
            />
          ),
        },
      ]}
      formSchema={values.multiple ? multiple : single}
      key={String(values.multiple)}
      layout={(rendered) => <>{rendered.reviewers}</>}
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
          values.labels === 'grouped' ? 'groupedReviewers' : 'members',
      },
      placeholder: values.placeholder || undefined,
      multiple: values.multiple,
      maxVisibleChips:
        values.multiple && values.maxVisibleChips > 0
          ? values.maxVisibleChips
          : undefined,
      renderItem: { expression: 'renderReviewer' },
      renderChip: values.multiple
        ? { expression: 'renderReviewerChip' }
        : undefined,
      showClear: !values.multiple && values.showClear,
      disabled: values.disabled,
    },
  }),
})
