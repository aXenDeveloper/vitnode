import { AtIcon } from '@phosphor-icons/react/ssr'
import { AutoForm } from '@vitnode/core/components/form/auto-form'
import { AutoFormCheckbox } from '@vitnode/core/components/form/fields/checkbox'
import { AutoFormInput } from '@vitnode/core/components/form/fields/input'
import { AutoFormSelect } from '@vitnode/core/components/form/fields/select'
import { AutoFormTextarea } from '@vitnode/core/components/form/fields/textarea'
import { InputGroupAddon } from '@vitnode/core/components/ui/input-group'
import { toast } from 'sonner'
import { z } from 'zod'

import { definePlayground, PlaygroundSelect, PlaygroundText } from '../shell'

type SubmitVariant = 'default' | 'outline' | 'secondary' | 'success'

interface Values extends Record<string, unknown> {
  fieldLayout: 'split' | 'stacked'
  mode: 'all' | 'onBlur' | 'onChange' | 'onSubmit' | 'onTouched'
  submitLabel: string
  submitVariant: SubmitVariant
}

const formSchema = z.object({
  username: z.string().min(3, 'Use at least 3 characters.').default(''),
  email: z
    .email('Enter an email like name@example.com.')
    .default('')
    .describe('Only used for notifications. Never shown publicly.'),
  role: z.enum(['member', 'moderator', 'admin']),
  bio: z.string().max(160).optional(),
  acceptRules: z.boolean().refine((value) => value, {
    message: 'Accept the community rules to continue.',
  }),
})

const submitButtonCode = (values: Values) => {
  const parts = [
    values.submitLabel ? `children: '${values.submitLabel}'` : null,
    values.submitVariant === 'default'
      ? null
      : `variant: '${values.submitVariant}'`,
  ].filter(Boolean)

  return parts.length ? { expression: `{ ${parts.join(', ')} }` } : undefined
}

export default definePlayground<Values>({
  initial: {
    fieldLayout: 'stacked',
    mode: 'onTouched',
    submitLabel: 'Invite member',
    submitVariant: 'default',
  },
  stageClassName: 'items-start',
  controls: {
    mode: { kind: 'select' },
    fieldLayout: { kind: 'select' },
    submitButtonProps: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <div className="flex flex-wrap gap-2">
          <PlaygroundText
            className="w-56"
            id={id}
            onChange={(submitLabel) => set({ submitLabel })}
            placeholder="Save"
            value={values.submitLabel}
          />
          <div className="w-40">
            <PlaygroundSelect
              aria-label="Submit button variant"
              id={`${id}-variant`}
              onChange={(variant) =>
                set({ submitVariant: variant as SubmitVariant })
              }
              options={['default', 'secondary', 'outline', 'success']}
              value={values.submitVariant}
            />
          </div>
        </div>
      ),
    },
  },
  render: (values) => (
    <AutoForm
      className="w-full"
      disableBeforeUnload
      fieldLayout={values.fieldLayout}
      fields={[
        {
          id: 'username',
          component: (props) => (
            <AutoFormInput {...props} label="Username" placeholder="captain">
              <InputGroupAddon>
                <AtIcon aria-hidden weight="duotone" />
              </InputGroupAddon>
            </AutoFormInput>
          ),
        },
        {
          id: 'email',
          component: (props) => (
            <AutoFormInput {...props} label="Email" type="email" />
          ),
        },
        {
          id: 'role',
          component: (props) => (
            <AutoFormSelect
              {...props}
              label="Role"
              labels={[
                { value: 'member', label: 'Member' },
                { value: 'moderator', label: 'Moderator' },
                { value: 'admin', label: 'Administrator' },
              ]}
            />
          ),
        },
        {
          id: 'bio',
          component: (props) => (
            <AutoFormTextarea
              {...props}
              description="Shown on the member’s profile card."
              label="Bio"
            />
          ),
        },
        {
          id: 'acceptRules',
          component: (props) => (
            <AutoFormCheckbox {...props} label="I accept the community rules" />
          ),
        },
      ]}
      formSchema={formSchema}
      // Messages already shown stay until the form starts over in the new mode.
      key={`${values.mode}-${values.fieldLayout}`}
      mode={values.mode}
      onSubmit={(submitted) => {
        toast.success('Member invited', {
          description: `@${submitted.username} gets an email in a minute.`,
        })
      }}
      submitButtonProps={{
        children: values.submitLabel || undefined,
        variant: values.submitVariant,
      }}
    />
  ),
  code: (values) => ({
    name: 'AutoForm',
    props: {
      formSchema: { expression: 'formSchema' },
      fields: { expression: 'fields' },
      mode: values.mode === 'onTouched' ? undefined : values.mode,
      fieldLayout:
        values.fieldLayout === 'stacked' ? undefined : values.fieldLayout,
      submitButtonProps: submitButtonCode(values),
      onSubmit: { expression: 'onSubmit' },
    },
  }),
})
