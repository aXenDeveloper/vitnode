import {
  ArchiveIcon,
  SignOutIcon,
  TrashIcon,
  UserMinusIcon,
} from '@phosphor-icons/react/ssr'
import { ConfirmActionAlertDialog } from '@vitnode/core/components/confirm-action/confirm-action-alert-dialog'
import { Button } from '@vitnode/core/components/ui/button'
import { toast } from 'sonner'

import { iconWeight, isLineIcon } from '../icon-weight'
import { definePlayground, PlaygroundSelect, unlessDefault } from '../shell'

const ICONS = { ArchiveIcon, SignOutIcon, TrashIcon, UserMinusIcon }

type IconName = 'default' | keyof typeof ICONS

interface Values extends Record<string, unknown> {
  description: string
  icon: IconName
  submitVariant:
    | 'default'
    | 'destructive'
    | 'ghost'
    | 'link'
    | 'outline'
    | 'secondary'
    | 'success'
    | 'warning'
  textSubmit: string
  title: string
}

const onSubmitCode = [
  'async ({ onClose }) => {',
  '    await deleteCategory(id)',
  '    onClose()',
  '  }',
].join('\n')

export default definePlayground<Values>({
  initial: {
    description: 'Its 12 threads move to Uncategorized.',
    icon: 'TrashIcon',
    submitVariant: 'destructive',
    textSubmit: 'Delete category',
    title: 'Delete “General discussion”?',
  },
  controls: {
    title: { kind: 'text', placeholder: 'Continue with this action?' },
    description: {
      kind: 'text',
      placeholder: 'You can’t undo this.',
    },
    icon: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <PlaygroundSelect
          id={id}
          onChange={(icon) => set({ icon: icon as IconName })}
          options={['default', ...Object.keys(ICONS)]}
          value={values.icon}
        />
      ),
    },
    textSubmit: { kind: 'text', placeholder: 'Continue' },
    submitVariant: { kind: 'select' },
  },
  render: (values) => {
    const Icon = values.icon === 'default' ? null : ICONS[values.icon]

    return (
      <ConfirmActionAlertDialog
        description={values.description || undefined}
        icon={
          Icon ? <Icon aria-hidden {...iconWeight(values.icon)} /> : undefined
        }
        onSubmit={({ onClose }) => {
          toast.success('Category deleted', {
            description: 'General discussion is gone.',
          })
          onClose()
        }}
        submitVariant={values.submitVariant}
        textSubmit={values.textSubmit || undefined}
        title={values.title || undefined}
      >
        <Button variant="destructive">
          <TrashIcon aria-hidden weight="duotone" />
          Delete category
        </Button>
      </ConfirmActionAlertDialog>
    )
  },
  code: (values) => ({
    name: 'ConfirmActionAlertDialog',
    props: {
      description: values.description || undefined,
      icon:
        values.icon === 'default'
          ? undefined
          : {
              expression: `<${values.icon} aria-hidden${isLineIcon(values.icon) ? '' : ' weight="duotone"'} />`,
            },
      onSubmit: { expression: onSubmitCode },
      submitVariant: unlessDefault(values.submitVariant, 'destructive'),
      textSubmit: values.textSubmit || undefined,
      title: values.title || undefined,
    },
    children: [
      {
        name: 'Button',
        props: { variant: 'destructive' },
        children: [
          {
            name: 'TrashIcon',
            props: { 'aria-hidden': true, weight: 'duotone' },
          },
          'Delete category',
        ],
      },
    ],
  }),
})
