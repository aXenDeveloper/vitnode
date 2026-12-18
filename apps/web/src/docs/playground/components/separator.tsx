import { Separator } from '@vitnode/core/components/ui/separator'
import { cn } from 'cn'

import { definePlayground, unlessDefault } from '../shell'

interface Values extends Record<string, unknown> {
  orientation: 'horizontal' | 'vertical'
}

const LINKS = ['Forum', 'Blog', 'Docs']

export default definePlayground<Values>({
  initial: { orientation: 'horizontal' },
  controls: {
    orientation: { kind: 'select' },
  },
  render: ({ orientation }) => (
    <div
      className={cn(
        'text-foreground flex gap-4 text-sm',
        orientation === 'vertical' ? 'h-5 items-center' : 'w-80 flex-col',
      )}
    >
      {LINKS.flatMap((link, index) => [
        index > 0 && (
          <Separator key={`${link}-separator`} orientation={orientation} />
        ),
        <span key={link}>{link}</span>,
      ])}
    </div>
  ),
  code: ({ orientation }) => ({
    name: 'div',
    props: {
      className:
        orientation === 'vertical'
          ? 'flex h-5 items-center gap-4'
          : 'flex flex-col gap-4',
    },
    children: LINKS.flatMap((link, index) => [
      index > 0 && {
        name: 'Separator',
        props: { orientation: unlessDefault(orientation, 'horizontal') },
      },
      { name: 'span', children: [link] },
    ]),
  }),
})
