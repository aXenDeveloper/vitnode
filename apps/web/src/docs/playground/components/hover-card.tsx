import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from '@vitnode/core/components/ui/avatar'
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from '@vitnode/core/components/ui/hover-card'

import { definePlayground, unlessDefault } from '../shell'

interface Values extends Record<string, unknown> {
  align: 'center' | 'end' | 'start'
  alignOffset: number
  closeDelay: number
  delay: number
  side: 'bottom' | 'inline-end' | 'inline-start' | 'left' | 'right' | 'top'
  sideOffset: number
}

const HREF = 'https://github.com/aXenDeveloper'

export default definePlayground<Values>({
  initial: {
    align: 'center',
    alignOffset: 0,
    closeDelay: 300,
    delay: 600,
    side: 'bottom',
    sideOffset: 4,
  },
  controls: {
    side: { kind: 'select' },
    align: { kind: 'select' },
    sideOffset: { kind: 'number', min: 0, max: 48, step: 2 },
    alignOffset: { kind: 'number', min: -48, max: 48, step: 2 },
    delay: { kind: 'number', min: 0, max: 2000, step: 100 },
    closeDelay: { kind: 'number', min: 0, max: 2000, step: 100 },
  },
  render: (values) => (
    <HoverCard>
      <HoverCardTrigger
        className="text-primary font-medium underline-offset-4 hover:underline"
        closeDelay={values.closeDelay}
        delay={values.delay}
        href={HREF}
      >
        @axendev
      </HoverCardTrigger>
      <HoverCardContent
        align={values.align}
        alignOffset={values.alignOffset}
        className="flex gap-3"
        side={values.side}
        sideOffset={values.sideOffset}
      >
        <Avatar size="lg">
          <AvatarImage alt="" src="https://github.com/aXenDeveloper.png" />
          <AvatarFallback>AX</AvatarFallback>
        </Avatar>
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-sm font-medium">aXenDev</p>
          <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
            Creator of VitNode. Probably renaming a variable right now.
          </p>
        </div>
      </HoverCardContent>
    </HoverCard>
  ),
  code: (values) => ({
    name: 'HoverCard',
    children: [
      {
        name: 'HoverCardTrigger',
        props: {
          href: HREF,
          delay: unlessDefault(values.delay, 600),
          closeDelay: unlessDefault(values.closeDelay, 300),
        },
        children: ['@axendev'],
      },
      {
        name: 'HoverCardContent',
        props: {
          className: 'flex gap-3',
          side: unlessDefault(values.side, 'bottom'),
          align: unlessDefault(values.align, 'center'),
          sideOffset: unlessDefault(values.sideOffset, 4),
          alignOffset: unlessDefault(values.alignOffset, 0),
        },
        children: [
          {
            name: 'Avatar',
            props: { size: 'lg' },
            children: [
              {
                name: 'AvatarImage',
                props: { alt: '', src: 'https://github.com/aXenDeveloper.png' },
              },
              { name: 'AvatarFallback', children: ['AX'] },
            ],
          },
          {
            name: 'div',
            props: { className: 'flex flex-col gap-1' },
            children: [
              {
                name: 'p',
                props: { className: 'text-sm font-medium' },
                children: ['aXenDev'],
              },
              {
                name: 'p',
                props: { className: 'text-muted-foreground text-sm' },
                children: [
                  'Creator of VitNode. Probably renaming a variable right now.',
                ],
              },
            ],
          },
        ],
      },
    ],
  }),
})
