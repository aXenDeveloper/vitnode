import {
  ChatIcon,
  CheckCircleIcon,
  GitBranchIcon,
  InfoIcon,
  MagnifyingGlassIcon,
  WarningCircleIcon,
  XCircleIcon,
} from '@phosphor-icons/react/ssr'
import {
  Marker,
  MarkerContent,
  MarkerIcon,
} from '@vitnode/core/components/ui/marker'
import { Spinner } from '@vitnode/core/components/ui/spinner'
import { cn } from 'cn'

import {
  definePlayground,
  PlaygroundSelect,
  PlaygroundText,
  unlessDefault,
} from '../shell'

const ICONS = {
  WarningCircleIcon,
  CheckCircleIcon,
  XCircleIcon,
  GitBranchIcon,
  InfoIcon,
  ChatIcon,
  MagnifyingGlassIcon,
  Spinner,
}

type IconName = 'none' | keyof typeof ICONS

interface Values extends Record<string, unknown> {
  children: string
  /** Narrows the marker in the presets strip, so separator lines still show. */
  compact: boolean
  icon: IconName
  tone: 'destructive' | 'info' | 'neutral' | 'success' | 'warning'
  variant: 'border' | 'default' | 'separator'
}

export default definePlayground<Values>({
  initial: {
    children: 'Explored 4 files',
    compact: false,
    icon: 'MagnifyingGlassIcon',
    tone: 'neutral',
    variant: 'default',
  },
  presetValues: { compact: true },
  presets: [
    {
      label: 'default',
      values: {
        children: 'Ada pinned this thread',
        icon: 'none',
        tone: 'neutral',
        variant: 'default',
      },
    },
    {
      label: 'separator',
      values: {
        children: 'Yesterday',
        icon: 'none',
        tone: 'neutral',
        variant: 'separator',
      },
    },
    {
      label: 'border',
      values: {
        children: 'Moved to Plugins',
        icon: 'none',
        tone: 'neutral',
        variant: 'border',
      },
    },
    {
      label: 'info',
      values: {
        children: 'Sorted by votes',
        icon: 'InfoIcon',
        tone: 'info',
        variant: 'default',
      },
    },
    {
      label: 'success',
      values: {
        children: 'Backup finished',
        icon: 'CheckCircleIcon',
        tone: 'success',
        variant: 'default',
      },
    },
    {
      label: 'warning',
      values: {
        children: 'License expires soon',
        icon: 'WarningCircleIcon',
        tone: 'warning',
        variant: 'default',
      },
    },
    {
      label: 'destructive',
      values: {
        children: 'Email delivery failed',
        icon: 'XCircleIcon',
        tone: 'destructive',
        variant: 'default',
      },
    },
  ],
  controls: {
    variant: { kind: 'select' },
    tone: { kind: 'select' },
    children: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <div className="flex flex-col gap-2">
          <PlaygroundText
            id={id}
            onChange={(children) => set({ children })}
            value={values.children}
          />
          <div className="w-48">
            <PlaygroundSelect
              id={`${id}-icon`}
              onChange={(icon) => set({ icon: icon as IconName })}
              options={['none', ...Object.keys(ICONS)]}
              value={values.icon}
            />
          </div>
        </div>
      ),
    },
  },
  render: (values) => {
    const Icon = values.icon === 'none' ? null : ICONS[values.icon]

    return (
      <Marker
        className={values.compact ? 'w-44' : 'w-md'}
        tone={values.tone}
        variant={values.variant}
      >
        {Icon ? (
          <MarkerIcon>
            <Icon aria-hidden weight="duotone" />
          </MarkerIcon>
        ) : null}
        <MarkerContent className={cn(values.compact && 'truncate')}>
          {values.children || 'Marker'}
        </MarkerContent>
      </Marker>
    )
  },
  code: (values) => ({
    name: 'Marker',
    props: {
      variant: unlessDefault(values.variant, 'default'),
      tone: unlessDefault(values.tone, 'neutral'),
    },
    children: [
      values.icon !== 'none' && {
        name: 'MarkerIcon',
        children: [
          {
            name: values.icon,
            props: { 'aria-hidden': true, weight: 'duotone' },
          },
        ],
      },
      { name: 'MarkerContent', children: [values.children || 'Marker'] },
    ],
  }),
})
