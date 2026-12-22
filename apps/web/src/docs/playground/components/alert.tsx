import {
  BellIcon,
  CalendarDotsIcon,
  HardDriveIcon,
  ShieldCheckIcon,
} from '@phosphor-icons/react/ssr'
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from '@vitnode/core/components/ui/alert'

import {
  definePlayground,
  PlaygroundSelect,
  PlaygroundText,
  unlessDefault,
} from '../shell'

const ICONS = {
  BellIcon,
  CalendarDotsIcon,
  HardDriveIcon,
  ShieldCheckIcon,
}

/** `variant` keeps the variant's own icon, `null` hides it. */
type IconName = 'null' | 'variant' | keyof typeof ICONS

interface Values extends Record<string, unknown> {
  description: string
  icon: IconName
  title: string
  variant: 'default' | 'destructive' | 'info' | 'success' | 'warning'
}

const preset = (variant: Values['variant'], title: string) => ({
  label: variant,
  values: { icon: 'variant', title, variant } satisfies Partial<Values>,
})

export default definePlayground<Values>({
  initial: {
    description: 'Scheduled jobs won’t run until you configure one.',
    icon: 'variant',
    title: 'Cron adapter missing',
    variant: 'warning',
  },
  presetValues: { description: '' },
  presets: [
    preset('default', 'Drafts are private'),
    preset('info', 'Reindexing in the background'),
    preset('success', 'Changes saved'),
    preset('warning', 'Cron adapter missing'),
    preset('destructive', 'Search engine unreachable'),
  ],
  controls: {
    variant: { kind: 'select' },
    icon: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <PlaygroundSelect
          id={id}
          onChange={(icon) => set({ icon: icon as IconName })}
          options={['variant', 'null', ...Object.keys(ICONS)]}
          value={values.icon}
        />
      ),
    },
    children: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <div className="flex flex-col gap-2">
          <PlaygroundText
            id={id}
            onChange={(title) => set({ title })}
            placeholder="Title"
            value={values.title}
          />
          <PlaygroundText
            id={`${id}-description`}
            onChange={(description) => set({ description })}
            placeholder="Description"
            value={values.description}
          />
        </div>
      ),
    },
  },
  render: (values) => {
    const Icon =
      values.icon === 'variant' || values.icon === 'null'
        ? null
        : ICONS[values.icon]

    return (
      <Alert
        icon={
          values.icon === 'variant'
            ? undefined
            : values.icon === 'null'
              ? null
              : Icon && <Icon aria-hidden weight="duotone" />
        }
        variant={values.variant}
      >
        <AlertTitle>{values.title || 'Alert'}</AlertTitle>
        {values.description ? (
          <AlertDescription>{values.description}</AlertDescription>
        ) : null}
      </Alert>
    )
  },
  code: (values) => ({
    name: 'Alert',
    props: {
      icon:
        values.icon === 'variant'
          ? undefined
          : {
              expression:
                values.icon === 'null'
                  ? 'null'
                  : `<${values.icon} aria-hidden weight="duotone" />`,
            },
      variant: unlessDefault(values.variant, 'default'),
    },
    children: [
      { name: 'AlertTitle', children: [values.title || 'Alert'] },
      values.description
        ? { name: 'AlertDescription', children: [values.description] }
        : null,
    ],
  }),
})
