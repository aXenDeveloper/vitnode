import type { RoleOption } from '@vitnode/core/components/form/fields/roles'

import { AutoForm } from '@vitnode/core/components/form/auto-form'
import { AutoFormRoles } from '@vitnode/core/components/form/fields/input-roles'
import { z } from 'zod'

import { definePlayground, PlaygroundSelect } from '../shell'

interface Values extends Record<string, unknown> {
  description: string
  disabled: boolean
  excludeIds: '[1]' | '[]'
  label: string
  multiple: boolean
  placeholder: string
  searchPlaceholder: string
  selected: '[]' | '[Editor]'
}

const ROLES: RoleOption[] = [
  {
    color: '#ef4444',
    id: 1,
    name: [{ languageCode: 'en', name: 'Administrator' }],
  },
  { color: '#3b82f6', id: 2, name: [{ languageCode: 'en', name: 'Editor' }] },
  { color: null, id: 3, name: [{ languageCode: 'en', name: 'Member' }] },
]

const EDITOR = ROLES.filter((role) => role.id === 2)

const search = async (value: string) =>
  Promise.resolve(
    ROLES.filter((role) =>
      role.name[0].name.toLowerCase().includes(value.toLowerCase()),
    ),
  )

// The saved ids and the roles shown for them always change together.
const SCHEMAS = {
  multiple: {
    '[]': z.object({ roles: z.array(z.number()).default([]) }),
    '[Editor]': z.object({ roles: z.array(z.number()).default([2]) }),
  },
  single: {
    '[]': z.object({ roles: z.number() }),
    '[Editor]': z.object({ roles: z.number().default(2) }),
  },
}

const SINGLE = {
  description: 'One role, replaced each time you pick.',
  label: 'Primary role',
  multiple: false,
  placeholder: 'Select a role',
} satisfies Partial<Values>

export default definePlayground<Values>({
  initial: {
    ...SINGLE,
    disabled: false,
    excludeIds: '[]',
    searchPlaceholder: '',
    selected: '[]',
  },
  presets: [
    { label: 'single', values: SINGLE },
    {
      label: 'multiple',
      values: {
        description: 'Pick as many as you like. Picking one twice removes it.',
        label: 'Additional roles',
        multiple: true,
        placeholder: 'Add a role',
      },
    },
  ],
  controls: {
    multiple: { kind: 'boolean' },
    label: { kind: 'text' },
    description: { kind: 'text' },
    placeholder: { kind: 'text', placeholder: 'Select an option' },
    searchPlaceholder: { kind: 'text', placeholder: 'Search...' },
    selected: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <PlaygroundSelect
          id={id}
          onChange={(value) => set({ selected: value as Values['selected'] })}
          options={['[]', '[Editor]']}
          value={values.selected}
        />
      ),
    },
    excludeIds: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <PlaygroundSelect
          id={id}
          onChange={(value) =>
            set({ excludeIds: value as Values['excludeIds'] })
          }
          options={['[]', '[1]']}
          value={values.excludeIds}
        />
      ),
    },
    disabled: { kind: 'boolean' },
  },
  render: (values) => (
    <AutoForm
      className="w-80"
      disableBeforeUnload
      fields={[
        {
          id: 'roles',
          component: (props) => (
            <AutoFormRoles
              {...props}
              description={values.description || undefined}
              disabled={values.disabled}
              excludeIds={values.excludeIds === '[1]' ? [1] : undefined}
              label={values.label || undefined}
              multiple={values.multiple}
              placeholder={values.placeholder || undefined}
              search={search}
              searchPlaceholder={values.searchPlaceholder || undefined}
              selected={values.selected === '[]' ? undefined : EDITOR}
            />
          ),
        },
      ]}
      formSchema={
        SCHEMAS[values.multiple ? 'multiple' : 'single'][values.selected]
      }
      key={`${values.multiple}-${values.selected}`}
      layout={(rendered) => <>{rendered.roles}</>}
    />
  ),
  code: (values) => ({
    name: 'AutoFormRoles',
    props: {
      '{...props}': true,
      label: values.label || undefined,
      description: values.description || undefined,
      multiple: values.multiple,
      placeholder: values.placeholder || undefined,
      searchPlaceholder: values.searchPlaceholder || undefined,
      search: { expression: 'searchAdminRolesInBrowser' },
      selected:
        values.selected === '[]' ? undefined : { expression: 'user.roles' },
      excludeIds:
        values.excludeIds === '[]' ? undefined : { expression: '[1]' },
      disabled: values.disabled,
    },
  }),
})
