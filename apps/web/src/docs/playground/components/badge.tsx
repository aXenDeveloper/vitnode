import {
  ArrowUpRightIcon,
  ClockIcon,
  EyeSlashIcon,
  ProhibitIcon,
  SealCheckIcon,
  SparkleIcon,
} from '@phosphor-icons/react/ssr'
import { Badge } from '@vitnode/core/components/ui/badge'
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@vitnode/core/components/ui/toggle-group'

import {
  definePlayground,
  PlaygroundSelect,
  PlaygroundText,
  unlessDefault,
} from '../shell'

const ICONS = {
  ArrowUpRightIcon,
  SealCheckIcon,
  ProhibitIcon,
  ClockIcon,
  EyeSlashIcon,
  SparkleIcon,
}

type IconName = 'none' | keyof typeof ICONS

interface Values extends Record<string, unknown> {
  children: string
  dot: 'auto' | 'hide' | 'show'
  icon: IconName
  iconPosition: 'end' | 'start'
  live: boolean
  size: 'md' | 'sm'
  variant:
    | 'default'
    | 'destructive'
    | 'ghost'
    | 'info'
    | 'link'
    | 'outline'
    | 'secondary'
    | 'success'
    | 'warning'
}

const preset = (variant: Values['variant'], children: string) => ({
  label: variant,
  values: {
    children,
    dot: 'auto',
    icon: 'none',
    live: variant === 'info',
    variant,
  } satisfies Partial<Values>,
})

export default definePlayground<Values>({
  initial: {
    children: 'Running',
    dot: 'auto',
    live: true,
    size: 'sm',
    icon: 'none',
    iconPosition: 'start',
    variant: 'info',
  },
  presets: [
    preset('info', 'Running'),
    preset('default', 'New'),
    preset('secondary', 'Moderator'),
    preset('outline', 'Archived'),
    preset('ghost', 'Hidden'),
    preset('link', 'v2.0'),
    preset('success', 'Published'),
    preset('warning', 'Pending'),
    preset('destructive', 'Banned'),
  ],
  controls: {
    variant: { kind: 'select' },
    size: { kind: 'select' },
    live: { kind: 'boolean', disabled: (values) => values.icon !== 'none' },
    dot: {
      kind: 'select',
      options: ['auto', 'show', 'hide'],
      disabled: (values) => values.live || values.icon !== 'none',
    },
    children: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <div className="flex flex-col gap-2">
          <PlaygroundText
            id={id}
            onChange={(children) => set({ children })}
            value={values.children}
          />
          <div className="flex flex-wrap gap-2">
            <div className="w-48">
              <PlaygroundSelect
                id={`${id}-icon`}
                onChange={(icon) => set({ icon: icon as IconName })}
                options={['none', ...Object.keys(ICONS)]}
                value={values.icon}
              />
            </div>
            <ToggleGroup
              aria-label="Icon position"
              disabled={values.icon === 'none'}
              onValueChange={(value: string[]) => {
                const [next] = value
                if (next === 'start' || next === 'end')
                  set({ iconPosition: next })
              }}
              value={[values.iconPosition]}
            >
              <ToggleGroupItem value="start">Start</ToggleGroupItem>
              <ToggleGroupItem value="end">End</ToggleGroupItem>
            </ToggleGroup>
          </div>
        </div>
      ),
    },
  },
  render: (values) => {
    const Icon = values.icon === 'none' ? null : ICONS[values.icon]
    const icon = Icon ? (
      <Icon
        aria-hidden
        data-icon={`inline-${values.iconPosition}`}
        weight={values.icon === 'ArrowUpRightIcon' ? undefined : 'duotone'}
      />
    ) : null

    return (
      <Badge
        dot={values.dot === 'auto' ? undefined : values.dot === 'show'}
        live={values.live}
        size={values.size}
        variant={values.variant}
      >
        {values.iconPosition === 'start' && icon}
        {values.children || 'Badge'}
        {values.iconPosition === 'end' && icon}
      </Badge>
    )
  },
  code: (values) => {
    const icon =
      values.icon === 'none'
        ? null
        : {
            name: values.icon,
            props: {
              'aria-hidden': true,
              'data-icon': `inline-${values.iconPosition}`,
              weight:
                values.icon === 'ArrowUpRightIcon' ? undefined : 'duotone',
            },
          }

    return {
      name: 'Badge',
      props: {
        dot:
          values.live || icon || values.dot === 'auto'
            ? undefined
            : { expression: String(values.dot === 'show') },
        live: values.live && !icon,
        size: unlessDefault(values.size, 'sm'),
        variant: unlessDefault(values.variant, 'default'),
      },
      children: [
        values.iconPosition === 'start' && icon,
        values.children || 'Badge',
        values.iconPosition === 'end' && icon,
      ],
    }
  },
})
