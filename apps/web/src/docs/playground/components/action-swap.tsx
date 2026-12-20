import type React from 'react'

import {
  BellRingingIcon,
  BellSlashIcon,
  CheckIcon,
  ListIcon,
  PaperPlaneTiltIcon,
  PauseIcon,
  PlayIcon,
  SquaresFourIcon,
} from '@phosphor-icons/react/ssr'
import {
  ActionSwapButton,
  type ActionSwapItem,
} from '@vitnode/core/components/ui/action-swap'

import { iconWeight, isLineIcon } from '../icon-weight'
import { definePlayground, PlaygroundSelect, unlessDefault } from '../shell'

interface ItemSpec {
  ariaLabel: string
  icon: React.ComponentType
  iconName: string
  id: string
  label: string
}

const ITEM_SETS = {
  'Watch / Muted': [
    {
      ariaLabel: 'Watch thread',
      icon: BellRingingIcon,
      iconName: 'BellRingingIcon',
      id: 'watch',
      label: 'Watch thread',
    },
    {
      ariaLabel: 'Unmute thread',
      icon: BellSlashIcon,
      iconName: 'BellSlashIcon',
      id: 'mute',
      label: 'Muted',
    },
  ],
  'Play / Pause': [
    {
      ariaLabel: 'Play',
      icon: PlayIcon,
      iconName: 'PlayIcon',
      id: 'play',
      label: 'Play',
    },
    {
      ariaLabel: 'Pause',
      icon: PauseIcon,
      iconName: 'PauseIcon',
      id: 'pause',
      label: 'Pause',
    },
  ],
  'List / Grid': [
    {
      ariaLabel: 'Show as grid',
      icon: ListIcon,
      iconName: 'ListIcon',
      id: 'list',
      label: 'List',
    },
    {
      ariaLabel: 'Show as list',
      icon: SquaresFourIcon,
      iconName: 'SquaresFourIcon',
      id: 'grid',
      label: 'Grid',
    },
  ],
  'Send / Sent': [
    {
      ariaLabel: 'Send invite',
      icon: PaperPlaneTiltIcon,
      iconName: 'PaperPlaneTiltIcon',
      id: 'send',
      label: 'Send invite',
    },
    {
      ariaLabel: 'Invite sent',
      icon: CheckIcon,
      iconName: 'CheckIcon',
      id: 'sent',
      label: 'Sent',
    },
  ],
} satisfies Record<string, ItemSpec[]>

type ItemSetName = keyof typeof ITEM_SETS

interface Values extends Record<string, unknown> {
  animation: 'blur' | 'cascade' | 'morph' | 'roll'
  cycle: boolean
  items: ItemSetName
  size:
    | 'default'
    | 'icon'
    | 'icon-lg'
    | 'icon-sm'
    | 'icon-xs'
    | 'lg'
    | 'sm'
    | 'xs'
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

type IconSize = Extract<Values['size'], `icon${string}`>

const isIconSize = (size: Values['size']): size is IconSize =>
  size.startsWith('icon')

// Props are indented two spaces under the root element, so the array's items
// sit at four.
const itemsExpression = (values: Values) => {
  const iconOnly = isIconSize(values.size)
  const lines = ITEM_SETS[values.items].map(
    ({ ariaLabel, iconName, id, label }) =>
      `    { ${iconOnly ? `ariaLabel: '${ariaLabel}', ` : ''}id: '${id}', icon: <${iconName} aria-hidden${isLineIcon(iconName) ? '' : ' weight="duotone"'} />, label: '${label}' },`,
  )

  return `[\n${lines.join('\n')}\n  ]`
}

export default definePlayground<Values>({
  initial: {
    animation: 'blur',
    cycle: true,
    items: 'Watch / Muted',
    size: 'default',
    variant: 'outline',
  },
  controls: {
    items: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <PlaygroundSelect
          id={id}
          onChange={(items) => set({ items: items as ItemSetName })}
          options={Object.keys(ITEM_SETS)}
          value={values.items}
        />
      ),
    },
    cycle: { kind: 'boolean' },
    animation: { kind: 'select' },
    variant: { kind: 'select' },
    size: { kind: 'select' },
  },
  render: (values) => {
    const { size } = values
    const iconOnly = isIconSize(size)
    const items: ActionSwapItem[] = ITEM_SETS[values.items].map(
      ({ ariaLabel, icon: Icon, iconName, id, label }) => ({
        ariaLabel: iconOnly ? ariaLabel : undefined,
        icon: <Icon aria-hidden {...iconWeight(iconName)} />,
        id,
        label,
      }),
    )
    const shared = {
      animation: values.animation,
      cycle: values.cycle,
      items,
      variant: values.variant,
    }

    // A new set of states starts over from its first item.
    return isIconSize(size) ? (
      <ActionSwapButton
        {...shared}
        aria-label={ITEM_SETS[values.items][0].ariaLabel}
        key={values.items}
        size={size}
      />
    ) : (
      <ActionSwapButton {...shared} key={values.items} size={size} />
    )
  },
  code: (values) => ({
    name: 'ActionSwapButton',
    props: {
      'aria-label': isIconSize(values.size)
        ? ITEM_SETS[values.items][0].ariaLabel
        : undefined,
      animation: unlessDefault(values.animation, 'blur'),
      cycle: values.cycle ? undefined : { expression: 'false' },
      items: { expression: itemsExpression(values) },
      size: unlessDefault(values.size, 'default'),
      variant: unlessDefault(values.variant, 'default'),
    },
  }),
})
