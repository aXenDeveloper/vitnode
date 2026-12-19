import { AutoForm } from '@vitnode/core/components/form/auto-form'
import {
  AutoFormUser,
  type UserOption,
} from '@vitnode/core/components/form/fields/input-users'
import { z } from 'zod'

import { definePlayground, PlaygroundSelect } from '../shell'

interface Values extends Record<string, unknown> {
  clearable: boolean
  description: string
  disabled: boolean
  label: string
  placeholder: string
  searchPlaceholder: string
  selected: 'Ada Lovelace' | 'null'
}

const PEOPLE: UserOption[] = [
  {
    avatarColor: '2563eb',
    id: 1,
    name: 'Ada Lovelace',
    nameCode: 'ada',
    role: { color: '#dc2626', prefix: 'icon:shield' },
  },
  {
    avatarColor: 'db2777',
    id: 2,
    name: 'Grace Hopper',
    nameCode: 'grace',
    role: { color: '#16a34a' },
  },
  {
    avatarColor: '0891b2',
    id: 3,
    name: 'Alan Turing',
    nameCode: 'alan',
  },
]

const search = async (value: string) =>
  Promise.resolve(
    PEOPLE.filter((person) =>
      person.name.toLowerCase().includes(value.toLowerCase()),
    ),
  )

// The saved id and the person shown for it always change together.
const emptySchema = z.object({ authorId: z.number().nullable().default(null) })
const savedSchema = z.object({ authorId: z.number().nullable().default(1) })

export default definePlayground<Values>({
  initial: {
    clearable: false,
    description: 'Search by name, pick one person.',
    disabled: false,
    label: 'Author',
    placeholder: 'Select an author',
    searchPlaceholder: '',
    selected: 'null',
  },
  controls: {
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
          options={['null', 'Ada Lovelace']}
          value={values.selected}
        />
      ),
    },
    clearable: { kind: 'boolean' },
    disabled: { kind: 'boolean' },
  },
  render: (values) => (
    <AutoForm
      className="w-80"
      disableBeforeUnload
      fields={[
        {
          id: 'authorId',
          component: (props) => (
            <AutoFormUser
              {...props}
              clearable={values.clearable}
              description={values.description || undefined}
              disabled={values.disabled}
              label={values.label || undefined}
              placeholder={values.placeholder || undefined}
              search={search}
              searchPlaceholder={values.searchPlaceholder || undefined}
              selected={values.selected === 'null' ? null : PEOPLE[0]}
            />
          ),
        },
      ]}
      formSchema={values.selected === 'null' ? emptySchema : savedSchema}
      key={values.selected}
      layout={(rendered) => <>{rendered.authorId}</>}
    />
  ),
  code: (values) => ({
    name: 'AutoFormUser',
    props: {
      '{...props}': true,
      label: values.label || undefined,
      description: values.description || undefined,
      placeholder: values.placeholder || undefined,
      searchPlaceholder: values.searchPlaceholder || undefined,
      search: { expression: 'searchAdminUsersInBrowser' },
      selected:
        values.selected === 'null'
          ? undefined
          : { expression: "{ id: 1, name: 'Ada Lovelace' }" },
      clearable: values.clearable,
      disabled: values.disabled,
    },
  }),
})
