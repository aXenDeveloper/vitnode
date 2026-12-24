import { UserFormat } from '@vitnode/core/components/user-format'

import { definePlayground, PlaygroundSelect, PlaygroundText } from '../shell'

const ROLES = {
  Administrator: { color: '#dc2626', prefix: 'icon:crown' },
  Moderator: { color: '#16a34a', prefix: 'icon:shield' },
  Member: { color: null, prefix: null },
} as const

type RoleName = keyof typeof ROLES

interface Values extends Record<string, unknown> {
  avatar: boolean
  avatarSize: number
  format: boolean
  fullName: string
  link: boolean
  name: string
  preview: boolean
  role: RoleName
}

const AVATAR_COLORS: Record<RoleName, string> = {
  Administrator: 'dc2626',
  Member: '2563eb',
  Moderator: '16a34a',
}

export default definePlayground<Values>({
  initial: {
    avatar: true,
    avatarSize: 20,
    format: true,
    fullName: '',
    link: true,
    name: 'Ada Lovelace',
    preview: true,
    role: 'Administrator',
  },
  controls: {
    user: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <div className="flex flex-col gap-2">
          <PlaygroundText
            id={id}
            onChange={(name) => set({ name })}
            value={values.name}
          />
          <PlaygroundText
            id={`${id}-full-name`}
            onChange={(fullName) => set({ fullName })}
            placeholder="fullName: shown instead of the name"
            value={values.fullName}
          />
          <PlaygroundSelect
            aria-label="Role"
            id={`${id}-role`}
            onChange={(role) => set({ role: role as RoleName })}
            options={Object.keys(ROLES)}
            value={values.role}
          />
        </div>
      ),
    },
    avatar: { kind: 'boolean' },
    avatarSize: {
      kind: 'number',
      disabled: (values) => !values.avatar,
      max: 64,
      min: 16,
      step: 4,
    },
    format: { kind: 'boolean' },
    link: { kind: 'boolean' },
    preview: { kind: 'boolean', disabled: (values) => !values.link },
  },
  render: (values) => (
    <UserFormat
      avatar={values.avatar}
      avatarSize={values.avatarSize}
      format={values.format}
      link={values.link}
      preview={values.preview}
      user={{
        avatarColor: AVATAR_COLORS[values.role],
        fullName: values.fullName || null,
        name: values.name || 'ada',
        nameCode: 'ada',
        role: ROLES[values.role],
      }}
    />
  ),
  code: (values) => ({
    name: 'UserFormat',
    props: {
      avatar: values.avatar,
      avatarSize:
        values.avatar && values.avatarSize !== 20
          ? values.avatarSize
          : undefined,
      format: values.format,
      link: values.link,
      preview:
        values.link && !values.preview ? { expression: 'false' } : undefined,
      user: { expression: 'user' },
    },
  }),
})
