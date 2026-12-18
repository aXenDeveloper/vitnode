import { FolderSimpleIcon } from '@phosphor-icons/react/ssr'
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from '@vitnode/core/components/ui/avatar'
import { Button } from '@vitnode/core/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@vitnode/core/components/ui/empty'
import { cn } from 'cn'

import type { JsxNode } from '../jsx-code'

import { definePlayground, PlaygroundSelect } from '../shell'

const LOGO = '/logo_vitnode_icon.svg'

interface Values extends Record<string, unknown> {
  className: 'border' | 'none'
  /** Shrinks the padding in the presets strip. */
  compact: boolean
  EmptyContent: boolean
  EmptyDescription: string
  EmptyTitle: string
  media: 'default' | 'icon'
}

const mediaCode = (media: Values['media']): JsxNode =>
  media === 'icon'
    ? {
        name: 'EmptyMedia',
        props: { variant: 'icon' },
        children: [
          {
            name: 'FolderSimpleIcon',
            props: { 'aria-hidden': true, weight: 'duotone' },
          },
        ],
      }
    : {
        name: 'EmptyMedia',
        children: [
          {
            name: 'Avatar',
            props: { size: 'lg' },
            children: [
              { name: 'AvatarImage', props: { alt: '', src: LOGO } },
              { name: 'AvatarFallback', children: ['VN'] },
            ],
          },
        ],
      }

export default definePlayground<Values>({
  initial: {
    className: 'none',
    compact: false,
    EmptyContent: true,
    EmptyDescription: 'Start a fresh one or import a repository.',
    EmptyTitle: 'No projects yet',
    media: 'icon',
  },
  presetValues: { compact: true, EmptyContent: false, EmptyDescription: '' },
  presets: [
    { label: 'icon', values: { EmptyTitle: 'No projects yet', media: 'icon' } },
    {
      label: 'default',
      values: { EmptyTitle: 'Ada is offline', media: 'default' },
    },
  ],
  controls: {
    'EmptyMedia variant': {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <PlaygroundSelect
          id={id}
          onChange={(media) => set({ media: media as Values['media'] })}
          options={['icon', 'default']}
          value={values.media}
        />
      ),
    },
    EmptyTitle: { kind: 'text' },
    EmptyDescription: { kind: 'text' },
    EmptyContent: { kind: 'boolean' },
    className: { kind: 'select', options: ['none', 'border'] },
  },
  render: (values) => (
    <Empty
      className={cn(
        values.className === 'border' && 'border',
        values.compact ? 'w-56 p-4 md:p-4' : 'w-md',
      )}
    >
      <EmptyHeader>
        {values.media === 'icon' ? (
          <EmptyMedia variant="icon">
            <FolderSimpleIcon aria-hidden weight="duotone" />
          </EmptyMedia>
        ) : (
          <EmptyMedia>
            <Avatar size="lg">
              <AvatarImage alt="" src={LOGO} />
              <AvatarFallback>VN</AvatarFallback>
            </Avatar>
          </EmptyMedia>
        )}
        <EmptyTitle>{values.EmptyTitle || 'Nothing here yet'}</EmptyTitle>
        {values.EmptyDescription ? (
          <EmptyDescription>{values.EmptyDescription}</EmptyDescription>
        ) : null}
      </EmptyHeader>
      {values.EmptyContent ? (
        <EmptyContent>
          <Button>Create project</Button>
        </EmptyContent>
      ) : null}
    </Empty>
  ),
  code: (values) => ({
    name: 'Empty',
    props: { className: values.className === 'border' ? 'border' : undefined },
    children: [
      {
        name: 'EmptyHeader',
        children: [
          mediaCode(values.media),
          {
            name: 'EmptyTitle',
            children: [values.EmptyTitle || 'Nothing here yet'],
          },
          values.EmptyDescription
            ? { name: 'EmptyDescription', children: [values.EmptyDescription] }
            : null,
        ],
      },
      values.EmptyContent && {
        name: 'EmptyContent',
        children: [{ name: 'Button', children: ['Create project'] }],
      },
    ],
  }),
})
