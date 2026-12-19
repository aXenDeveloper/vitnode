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
  icon: IconName
  iconPosition: 'end' | 'start'
  variant:
    | 'default'
    | 'destructive'
    | 'ghost'
    | 'link'
    | 'outline'
    | 'secondary'
    | 'success'
    | 'warning'
}

const preset = (variant: Values['variant'], children: string) => ({
  label: variant,
  values: { children, icon: 'none', variant } satisfies Partial<Values>,
})

export default definePlayground<Values>({
  initial: {
    children: 'Published',
    icon: 'none',
    iconPosition: 'start',
    variant: 'success',
  },
  presets: [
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
        weight="duotone"
      />
    ) : null

    return (
      <Badge variant={values.variant}>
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
              weight: 'duotone',
            },
          }

    return {
      name: 'Badge',
      props: { variant: unlessDefault(values.variant, 'default') },
      children: [
        values.iconPosition === 'start' && icon,
        values.children || 'Badge',
        values.iconPosition === 'end' && icon,
      ],
    }
  },
})
