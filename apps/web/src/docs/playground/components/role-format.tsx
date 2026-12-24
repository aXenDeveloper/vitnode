import { RoleFormat } from '@vitnode/core/components/role-format'

import { definePlayground, PlaygroundSelect, PlaygroundText } from '../shell'

const COLORS = ['#dc2626', '#16a34a', '#2563eb', '#d97706', 'null'] as const
const PREFIXES = [
  'icon:crown',
  'icon:shield',
  'icon:sparkles',
  'emoji:🎨',
  'emoji:🚀',
  'null',
] as const

interface Values extends Record<string, unknown> {
  color: (typeof COLORS)[number]
  id: number
  name: string
  prefix: (typeof PREFIXES)[number]
}

const roleOf = (values: Values) => ({
  color: values.color === 'null' ? null : values.color,
  id: values.id,
  name: values.name ? [{ languageCode: 'en', name: values.name }] : [],
  prefix: values.prefix === 'null' ? null : values.prefix,
})

const roleExpression = (values: Values) => {
  const role = roleOf(values)
  const name = role.name.length
    ? `[{ languageCode: 'en', name: '${values.name.replaceAll("'", "\\'")}' }]`
    : '[]'
  const parts = [
    `id: ${role.id}`,
    `color: ${role.color ? `'${role.color}'` : 'null'}`,
    `name: ${name}`,
    role.prefix ? `prefix: '${role.prefix}'` : null,
  ].filter(Boolean)

  // The prop always breaks onto its own line, so the object is indented under it.
  return `{\n${parts.map((part) => `    ${part},`).join('\n')}\n  }`
}

const preset = (
  label: string,
  id: number,
  color: Values['color'],
  prefix: Values['prefix'],
) => ({ label, values: { color, id, name: label, prefix } })

export default definePlayground<Values>({
  initial: {
    color: '#16a34a',
    id: 2,
    name: 'Moderator',
    prefix: 'icon:shield',
  },
  presets: [
    preset('Administrator', 1, '#dc2626', 'icon:crown'),
    preset('Moderator', 2, '#16a34a', 'icon:shield'),
    preset('Designer', 3, '#2563eb', 'emoji:🎨'),
    preset('Member', 4, 'null', 'null'),
  ],
  controls: {
    role: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <div className="flex flex-col gap-2">
          <PlaygroundText
            id={id}
            onChange={(name) => set({ name })}
            placeholder="Shows the id when empty"
            value={values.name}
          />
          <div className="flex flex-wrap gap-2">
            <div className="w-40">
              <PlaygroundSelect
                aria-label="Color"
                id={`${id}-color`}
                onChange={(color) => set({ color: color as Values['color'] })}
                options={COLORS}
                value={values.color}
              />
            </div>
            <div className="w-44">
              <PlaygroundSelect
                aria-label="Prefix"
                id={`${id}-prefix`}
                onChange={(prefix) =>
                  set({ prefix: prefix as Values['prefix'] })
                }
                options={PREFIXES}
                value={values.prefix}
              />
            </div>
          </div>
        </div>
      ),
    },
  },
  render: (values) => <RoleFormat role={roleOf(values)} />,
  code: (values) => ({
    name: 'RoleFormat',
    props: { role: { expression: roleExpression(values) } },
  }),
})
