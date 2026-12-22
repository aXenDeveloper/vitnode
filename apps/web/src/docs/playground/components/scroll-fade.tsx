import { cn } from 'cn'

import { definePlayground, PlaygroundSelect, unlessDefault } from '../shell'

const EDGES = [
  'scroll-fade',
  'scroll-fade-y',
  'scroll-fade-x',
  'scroll-fade-t',
  'scroll-fade-b',
  'scroll-fade-s',
  'scroll-fade-e',
  'scroll-fade-l',
  'scroll-fade-r',
  'scroll-fade-none',
] as const

// Spelled out in full so Tailwind generates every class the controls can pick.
const SIZES = [
  'default',
  'scroll-fade-8',
  'scroll-fade-16',
  'scroll-fade-[15%]',
] as const

const REVEALS = {
  '48px': '[--scroll-fade-reveal:48px]',
  '96px': undefined,
  '160px': '[--scroll-fade-reveal:160px]',
} as const

interface Values extends Record<string, unknown> {
  edges: (typeof EDGES)[number]
  reveal: keyof typeof REVEALS
  size: (typeof SIZES)[number]
}

const HORIZONTAL = new Set<Values['edges']>([
  'scroll-fade-e',
  'scroll-fade-l',
  'scroll-fade-r',
  'scroll-fade-s',
  'scroll-fade-x',
])

const TOPICS = [
  'Announcements',
  'Releases',
  'Plugins',
  'Themes',
  'Tutorials',
  'Showcase',
  'Help wanted',
  'Feedback',
  'Bug reports',
  'Off-topic',
]

const NOTIFICATIONS = [
  { title: 'New sign-up from Warsaw', time: '2 min ago' },
  { title: 'Blog post published', time: '14 min ago' },
  { title: 'Plugin “search” updated', time: '1 h ago' },
  { title: 'Backup finished', time: '2 h ago' },
  { title: 'Staff role edited', time: '3 h ago' },
  { title: 'Cron job “cleanup” ran', time: '5 h ago' },
  { title: 'Theme “midnight” enabled', time: 'Yesterday' },
  { title: 'Passkey added', time: 'Yesterday' },
  { title: 'Navigation reordered', time: '2 days ago' },
  { title: 'Language “pl” installed', time: '3 days ago' },
]

const isHorizontal = (edges: Values['edges']) => HORIZONTAL.has(edges)

const scrollerClasses = ({ edges, reveal, size }: Values) => {
  const fades = edges !== 'scroll-fade-none'
  return cn(
    edges,
    fades && unlessDefault(size, 'default'),
    fades && REVEALS[reveal],
    isHorizontal(edges)
      ? 'no-scrollbar overflow-x-auto'
      : 'h-64 overflow-y-auto',
  )
}

export default definePlayground<Values>({
  initial: { edges: 'scroll-fade-x', reveal: '96px', size: 'default' },
  controls: {
    edges: { kind: 'select' },
    size: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <PlaygroundSelect
          disabled={values.edges === 'scroll-fade-none'}
          id={id}
          onChange={(size) => set({ size: size as Values['size'] })}
          options={SIZES}
          value={values.size}
        />
      ),
    },
    '--scroll-fade-reveal': {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <PlaygroundSelect
          disabled={values.edges === 'scroll-fade-none'}
          id={id}
          onChange={(reveal) => set({ reveal: reveal as Values['reveal'] })}
          options={Object.keys(REVEALS)}
          value={values.reveal}
        />
      ),
    },
  },
  render: (values) =>
    isHorizontal(values.edges) ? (
      <div className="bg-card text-card-foreground flex w-full max-w-md flex-col gap-3 rounded-xl border p-4">
        <h3 className="text-sm font-medium">Browse by topic</h3>
        <div className="has-focus-visible:ring-ring/50 rounded-lg has-focus-visible:ring-3">
          <div
            aria-label="Topics"
            className={cn(
              scrollerClasses(values),
              'overscroll-x-contain py-1 outline-none',
            )}
            role="region"
            tabIndex={0}
          >
            <ul className="flex w-max gap-2">
              {TOPICS.map((topic) => (
                <li
                  className="bg-secondary text-secondary-foreground shrink-0 rounded-full px-3 py-1 text-sm"
                  key={topic}
                >
                  {topic}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    ) : (
      <section className="bg-card text-card-foreground flex w-full max-w-sm flex-col rounded-xl border">
        <h3 className="border-b px-4 py-3 text-sm font-medium">
          Notifications
        </h3>
        <div className="has-focus-visible:ring-ring/50 rounded-b-xl has-focus-visible:ring-3">
          <div
            aria-label="Notifications"
            className={cn(
              scrollerClasses(values),
              'overscroll-y-contain px-4 py-2 outline-none',
            )}
            role="region"
            tabIndex={0}
          >
            <ul className="flex flex-col">
              {NOTIFICATIONS.map((notification) => (
                <li
                  className="flex items-center justify-between gap-4 border-b py-3 text-sm last:border-b-0"
                  key={notification.title}
                >
                  <span className="truncate">{notification.title}</span>
                  <span className="text-muted-foreground shrink-0 text-xs">
                    {notification.time}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    ),
  code: (values) => ({
    name: 'div',
    props: { className: scrollerClasses(values) },
    children: [
      {
        name: 'ul',
        props: {
          className: isHorizontal(values.edges)
            ? 'flex w-max gap-2'
            : undefined,
        },
        children: ['...'],
      },
    ],
  }),
  stageClassName: 'min-h-96',
})
