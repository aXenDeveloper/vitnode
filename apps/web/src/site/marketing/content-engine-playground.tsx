import { Badge } from '@vitnode/core/components/ui/badge'
import { Button } from '@vitnode/core/components/ui/button'
import { cn } from 'cn'
import {
  Braces,
  CalendarClock,
  Check,
  Database,
  DollarSign,
  Globe,
  Image,
  Languages,
  LayoutDashboard,
  Plus,
  Search,
  Send,
  Sparkles,
  Star,
  ThumbsUp,
  Users,
} from 'lucide-react'
import { useState } from 'react'

import { WindowDots } from '@/site/marketing/screen-frame'

type FeatureFlag = 'autoTranslate' | 'liveEditing' | 'publication' | 'reactions'
type ExtraField = 'cover' | 'price' | 'rating'
type OutputTab = 'admin' | 'api' | 'public' | 'schema'
type DemoLocale = 'de' | 'en' | 'pl'

interface PlaygroundState {
  fields: Record<ExtraField, boolean>
  flags: Record<FeatureFlag, boolean>
}

const FLAG_META: readonly {
  codeLine: (on: boolean) => string
  key: FeatureFlag
  label: string
}[] = [
  {
    codeLine: (on) => `publication: ${String(on)},`,
    key: 'publication',
    label: 'Drafts & scheduling',
  },
  {
    codeLine: (on) =>
      on
        ? 'autoTranslate: { fields: ["title", "content"] },'
        : 'autoTranslate: false,',
    key: 'autoTranslate',
    label: 'Per-field AI i18n',
  },
  {
    codeLine: (on) => `reactions: ${String(on)},`,
    key: 'reactions',
    label: 'Reactions & points',
  },
  {
    codeLine: (on) => `liveEditing: ${String(on)},`,
    key: 'liveEditing',
    label: 'Co-author cursors',
  },
]

const FIELD_META: readonly {
  codeDef: string
  Icon: typeof Image
  key: ExtraField
  label: string
}[] = [
  {
    codeDef: 'cover: field.image({ webp: true }),',
    Icon: Image,
    key: 'cover',
    label: 'cover',
  },
  {
    codeDef: 'price: field.money({ currency: "USD" }),',
    Icon: DollarSign,
    key: 'price',
    label: 'price',
  },
  {
    codeDef: 'rating: field.number({ min: 1, max: 5 }),',
    Icon: Star,
    key: 'rating',
    label: 'rating',
  },
]

const LOCALE_CONTENT: Record<
  DemoLocale,
  { body: string; path: string; slug: string; title: string }
> = {
  de: {
    body: 'Zwölf Stunden im Kühlschrank und ein grober Mahlgrad für einen klaren, schokoladigen Geschmack.',
    path: '/de/guides/cold-brew-saison',
    slug: 'cold-brew-saison',
    title: 'Die Cold-Brew-Saison beginnt',
  },
  en: {
    body: 'Twelve hours in the fridge and a coarse grind for a clean, chocolatey cup every morning.',
    path: '/guides/cold-brew-season',
    slug: 'cold-brew-season',
    title: 'Cold brew season is coming',
  },
  pl: {
    body: 'Dwanaście godzin w lodówce i grube mielenie dają czysty, czekoladowy smak każdego ranka.',
    path: '/pl/guides/sezon-cold-brew',
    slug: 'sezon-cold-brew',
    title: 'Nadchodzi sezon na cold brew',
  },
}

const OUTPUT_TABS: readonly {
  Icon: typeof LayoutDashboard
  key: OutputTab
  label: string
}[] = [
  { Icon: LayoutDashboard, key: 'admin', label: 'AdminCP Form' },
  { Icon: Database, key: 'schema', label: 'Postgres SQL' },
  { Icon: Braces, key: 'api', label: 'Typed API' },
  { Icon: Globe, key: 'public', label: 'Public & SEO' },
]

const AdminOutput = ({
  locale,
  onLocaleChange,
  state,
}: {
  locale: DemoLocale
  onLocaleChange: (next: DemoLocale) => void
  state: PlaygroundState
}) => {
  const { fields, flags } = state
  const activeLocale: DemoLocale = flags.autoTranslate ? locale : 'en'
  const copy = LOCALE_CONTENT[activeLocale]

  return (
    <div className="flex h-full flex-col gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold">Edit guide</span>
          {flags.publication ? (
            <Badge variant="secondary">Draft · v4</Badge>
          ) : (
            <Badge variant="success">Live</Badge>
          )}
          {flags.liveEditing ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              <Users aria-hidden className="size-3" />
              Ewa editing
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-1.5">
          {flags.publication ? (
            <>
              <span className="bg-muted text-muted-foreground inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium">
                <CalendarClock aria-hidden className="size-3.5" />
                Schedule
              </span>
              <span className="bg-primary text-primary-foreground inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-xs font-medium">
                <Send aria-hidden className="size-3" />
                Publish
              </span>
            </>
          ) : (
            <span className="bg-primary text-primary-foreground inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-xs font-medium">
              <Check aria-hidden className="size-3" />
              Save
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium">Title</span>
            {flags.autoTranslate ? (
              <div
                aria-label="Field language"
                className="bg-muted flex items-center gap-0.5 rounded-md p-0.5"
                role="group"
              >
                {(['en', 'pl', 'de'] as const).map((code) => (
                  <button
                    aria-pressed={activeLocale === code}
                    className={cn(
                      'cursor-pointer rounded px-1.5 py-0.5 font-mono text-xs uppercase transition-colors',
                      activeLocale === code
                        ? 'bg-background text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                    key={code}
                    onClick={() => {
                      onLocaleChange(code)
                    }}
                    type="button"
                  >
                    {code}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          <div className="bg-background relative flex items-center justify-between rounded-lg border px-3 py-2 text-sm font-medium">
            <span className="truncate">{copy.title}</span>
            {flags.liveEditing ? (
              <span className="bg-primary text-primary-foreground ms-2 shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold">
                Ewa
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium">Content</span>
          <div className="bg-background text-muted-foreground rounded-lg border px-3 py-2 text-xs leading-relaxed">
            {copy.body}
          </div>
        </div>

        {fields.cover || fields.price || fields.rating ? (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {fields.cover ? (
              <div className="border-primary/40 bg-primary/5 flex items-center gap-2.5 rounded-lg border border-dashed px-3 py-2 sm:col-span-2">
                <Image aria-hidden className="text-primary size-4 shrink-0" />
                <span className="text-xs font-medium">
                  cover.webp · auto-optimised
                </span>
              </div>
            ) : null}
            {fields.price ? (
              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium">Price (USD)</span>
                <div className="bg-background rounded-lg border px-3 py-1.5 font-mono text-xs tabular-nums">
                  $19.00
                </div>
              </div>
            ) : null}
            {fields.rating ? (
              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium">Rating (1–5)</span>
                <div className="bg-background flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs">
                  <Star
                    aria-hidden
                    className="fill-primary text-primary size-3.5"
                  />
                  <span className="font-mono tabular-nums">4.9 / 5</span>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <p className="text-muted-foreground mt-auto flex items-center gap-1.5 pt-2 text-xs">
        <Sparkles aria-hidden className="text-primary size-3.5 shrink-0" />
        Generated automatically by AutoForm + AdminCP — zero form code written.
      </p>
    </div>
  )
}

const SchemaOutput = ({ state }: { state: PlaygroundState }) => {
  const { fields, flags } = state

  const columns: { highlight?: boolean; line: string }[] = [
    { line: 'id          uuid PRIMARY KEY,' },
    { line: 'slug        text NOT NULL UNIQUE,' },
    { line: 'author_id   uuid REFERENCES core_users(id),' },
    ...(flags.publication
      ? [
          {
            highlight: true,
            line: "status      text DEFAULT 'draft', -- draft | scheduled | published",
          },
          { highlight: true, line: 'publish_at  timestamptz,' },
        ]
      : []),
    ...(flags.reactions
      ? [
          {
            highlight: true,
            line: 'points      int NOT NULL DEFAULT 0,',
          },
        ]
      : []),
    ...(fields.cover
      ? [
          {
            highlight: true,
            line: 'cover_id    uuid REFERENCES core_files(id),',
          },
        ]
      : []),
    ...(fields.price
      ? [{ highlight: true, line: 'price_cents int NOT NULL DEFAULT 0,' }]
      : []),
    ...(fields.rating
      ? [
          {
            highlight: true,
            line: 'rating      numeric(2,1) CHECK (rating BETWEEN 1 AND 5),',
          },
        ]
      : []),
  ]

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="bg-background flex-1 overflow-x-auto rounded-xl border p-3.5 font-mono text-xs leading-relaxed">
        <p className="text-muted-foreground">-- Generated Drizzle migration</p>
        <p className="text-primary font-semibold">CREATE TABLE guides (</p>
        <div className="flex flex-col">
          {columns.map(({ highlight, line }) => (
            <span
              className={cn(
                'block rounded-sm ps-3 pe-2',
                highlight
                  ? 'border-primary bg-primary/10 text-foreground border-l-2'
                  : 'text-muted-foreground',
              )}
              key={line}
            >
              {line}
            </span>
          ))}
        </div>
        <p className="text-primary font-semibold">);</p>

        {flags.autoTranslate ? (
          <div className="border-primary bg-primary/10 mt-3 rounded-r-md border-l-2 py-1 ps-3 pe-2">
            <p className="text-primary font-semibold">
              CREATE TABLE guides_translations (
            </p>
            <p className="text-foreground ps-3">
              entry_id uuid REFERENCES guides(id),
            </p>
            <p className="text-foreground ps-3">
              locale text, title text, slug text, content jsonb
            </p>
            <p className="text-primary font-semibold">);</p>
          </div>
        ) : null}
      </div>
      <p className="text-muted-foreground text-xs leading-relaxed">
        Standard PostgreSQL tables you own — query with Drizzle or migrate in
        seconds.
      </p>
    </div>
  )
}

const ApiOutput = ({ state }: { state: PlaygroundState }) => {
  const { fields, flags } = state
  const endpoints = [
    { method: 'GET', path: '/api/content/guides' },
    { method: 'GET', path: '/api/content/guides/:slug' },
    { method: 'POST', path: '/api/admin/content/guides' },
    ...(flags.publication
      ? [{ method: 'POST', path: '/api/admin/content/guides/:id/publish' }]
      : []),
    ...(flags.autoTranslate
      ? [{ method: 'POST', path: '/api/admin/content/guides/:id/translate' }]
      : []),
    ...(flags.reactions
      ? [{ method: 'POST', path: '/api/content/guides/:id/reactions' }]
      : []),
  ]

  const extraReturned = [
    fields.cover && 'coverUrl: string',
    fields.price && 'priceCents: number',
    fields.rating && 'rating: number',
    flags.reactions && 'points: number',
  ].filter(Boolean)

  return (
    <div className="flex h-full flex-col gap-3">
      <ul className="flex flex-col gap-1.5">
        {endpoints.map(({ method, path }) => (
          <li
            className="bg-background flex items-center gap-2 rounded-lg border px-3 py-1.5 font-mono text-xs"
            key={`${method}-${path}`}
          >
            <span
              className={cn(
                'w-10 shrink-0 font-semibold',
                method === 'GET'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-primary',
              )}
            >
              {method}
            </span>
            <span className="text-muted-foreground truncate">{path}</span>
          </li>
        ))}
      </ul>

      <pre className="bg-background text-muted-foreground mt-auto overflow-x-auto rounded-xl border p-3.5 font-mono text-xs leading-relaxed">
        <code>
          <span className="text-primary">const</span> {'{ data } = '}
          <span className="text-primary">await</span>{' '}
          <span className="text-foreground">fetcher</span>
          {'({\n  plugin: '}
          <span className="text-foreground">&quot;@my/guides&quot;</span>
          {',\n  module: '}
          <span className="text-foreground">&quot;content/guides&quot;</span>
          {',\n  path: '}
          <span className="text-foreground">&quot;/:slug&quot;</span>
          {',\n  method: '}
          <span className="text-foreground">&quot;get&quot;</span>
          {',\n});'}
          {'\n// Inferred: { title, content'}
          {extraReturned.length > 0 ? `, ${extraReturned.join(', ')}` : ''}
          {' }'}
        </code>
      </pre>
    </div>
  )
}

const PublicOutput = ({
  locale,
  onLocaleChange,
  state,
}: {
  locale: DemoLocale
  onLocaleChange: (next: DemoLocale) => void
  state: PlaygroundState
}) => {
  const { fields, flags } = state
  const [liked, setLiked] = useState(false)
  const activeLocale: DemoLocale = flags.autoTranslate ? locale : 'en'
  const copy = LOCALE_CONTENT[activeLocale]

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="bg-background overflow-hidden rounded-xl border">
        <div className="bg-muted/60 flex items-center justify-between gap-2 border-b px-3 py-2">
          <span className="text-muted-foreground truncate font-mono text-xs">
            yourcommunity.com{copy.path}
          </span>
          {flags.autoTranslate ? (
            <div className="flex shrink-0 items-center gap-1">
              {(['en', 'pl', 'de'] as const).map((code) => (
                <button
                  aria-pressed={activeLocale === code}
                  className={cn(
                    'cursor-pointer rounded px-1.5 py-0.5 font-mono text-[11px] uppercase transition-colors',
                    activeLocale === code
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                  key={code}
                  onClick={() => {
                    onLocaleChange(code)
                  }}
                  type="button"
                >
                  {code}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-3 p-4">
          {fields.cover ? (
            <div className="from-primary/15 via-primary/5 to-muted flex h-20 items-center justify-between rounded-lg border bg-linear-to-r px-4">
              <span className="text-primary flex items-center gap-1.5 text-xs font-medium">
                <Image aria-hidden className="size-4" />
                WebP cover image + OG card
              </span>
              <Badge variant="outline">1200×630</Badge>
            </div>
          ) : null}

          <div className="flex items-start justify-between gap-3">
            <h4 className="text-base leading-snug font-semibold tracking-tight text-balance">
              {copy.title}
            </h4>
            {fields.price ? (
              <Badge className="shrink-0 font-mono tabular-nums">$19</Badge>
            ) : null}
          </div>

          <p className="text-muted-foreground text-xs leading-relaxed">
            {copy.body}
          </p>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {flags.reactions ? (
              <Button
                aria-pressed={liked}
                className={cn('tabular-nums', liked && 'text-primary')}
                onClick={() => {
                  setLiked((prev) => !prev)
                }}
                size="sm"
                variant="outline"
              >
                <ThumbsUp aria-hidden />
                {14 + (liked ? 1 : 0)}
              </Button>
            ) : null}
            {fields.rating ? (
              <Badge variant="secondary">
                <Star
                  aria-hidden
                  className="fill-primary text-primary size-3"
                />
                4.9
              </Badge>
            ) : null}
          </div>
        </div>
      </div>

      <div className="mt-auto flex flex-wrap gap-1.5">
        <Badge variant="outline">
          <Search aria-hidden className="size-3" />
          Indexed in site search
        </Badge>
        <Badge variant="outline">sitemap.xml</Badge>
        <Badge variant="outline">301 slug redirects</Badge>
        {flags.autoTranslate ? (
          <Badge variant="outline">
            <Languages aria-hidden className="size-3" />
            hreflang=&quot;{activeLocale}&quot;
          </Badge>
        ) : null}
      </div>
    </div>
  )
}

/**
 * Interactive Content Engine playground: flip switches or add fields right inside
 * `defineContentType()` and watch AdminCP, Postgres SQL, typed API routes, and
 * public SEO output update live with zero layout shift.
 */
export const ContentEnginePlayground = ({
  className,
}: {
  className?: string
}) => {
  const [state, setState] = useState<PlaygroundState>({
    fields: { cover: true, price: false, rating: false },
    flags: {
      autoTranslate: true,
      liveEditing: false,
      publication: true,
      reactions: true,
    },
  })
  const [tab, setTab] = useState<OutputTab>('admin')
  const [locale, setLocale] = useState<DemoLocale>('en')

  const toggleFlag = (key: FeatureFlag) => {
    setState((prev) => ({
      ...prev,
      flags: { ...prev.flags, [key]: !prev.flags[key] },
    }))
  }

  const toggleField = (key: ExtraField) => {
    setState((prev) => ({
      ...prev,
      fields: { ...prev.fields, [key]: !prev.fields[key] },
    }))
  }

  const tablesCount = state.flags.autoTranslate ? 2 : 1
  const routesCount =
    3 +
    (state.flags.publication ? 1 : 0) +
    (state.flags.autoTranslate ? 1 : 0) +
    (state.flags.reactions ? 1 : 0)

  return (
    <div
      className={cn('grid gap-5 lg:grid-cols-12 lg:items-stretch', className)}
    >
      {/* Left: Interactive defineContentType editor */}
      <div className="bg-card flex min-w-0 flex-col overflow-hidden rounded-2xl border shadow-sm lg:col-span-6">
        <div className="bg-muted/60 flex h-10 shrink-0 items-center justify-between gap-3 border-b px-4">
          <div className="flex items-center gap-3">
            <WindowDots />
            <span className="text-muted-foreground font-mono text-xs">
              content/guide.ts
            </span>
          </div>
          <span className="text-primary flex items-center gap-1 text-xs font-medium">
            <Sparkles aria-hidden className="size-3.5" />
            Click switches to toggle
          </span>
        </div>

        <div className="flex flex-1 flex-col gap-1 p-4 font-mono text-xs leading-relaxed sm:p-5 sm:text-sm">
          <p className="text-muted-foreground">
            <span className="text-primary">export const</span> guide ={' '}
            <span className="text-foreground font-semibold">
              defineContentType
            </span>
            ({'{'}
          </p>
          <p className="text-muted-foreground ps-4">
            id:{' '}
            <span className="text-foreground">&quot;guides.entry&quot;</span>,
          </p>
          <p className="text-muted-foreground ps-4">
            tableName:{' '}
            <span className="text-foreground">&quot;guides&quot;</span>,
          </p>

          <div className="my-1.5 flex flex-col gap-1.5 ps-4">
            {FLAG_META.map(({ codeLine, key, label }) => {
              const isOn = state.flags[key]

              return (
                <button
                  aria-pressed={isOn}
                  className={cn(
                    'mk-press group flex w-full cursor-pointer touch-manipulation items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-start transition-colors',
                    isOn
                      ? 'border-primary/40 bg-primary/10 text-foreground'
                      : 'bg-muted/40 text-muted-foreground hover:text-foreground border-transparent',
                  )}
                  key={key}
                  onClick={() => {
                    toggleFlag(key)
                  }}
                  type="button"
                >
                  <span className="truncate font-mono text-xs">
                    {codeLine(isOn)}
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5 font-sans text-[11px] font-medium">
                    <span className="hidden sm:inline">{label}</span>
                    <span
                      aria-hidden
                      className={cn(
                        'inline-flex h-4 w-7 items-center rounded-full p-0.5 transition-colors',
                        isOn
                          ? 'bg-primary justify-end'
                          : 'bg-foreground/20 justify-start',
                      )}
                    >
                      <span className="bg-background size-3 rounded-full shadow-xs" />
                    </span>
                  </span>
                </button>
              )
            })}
          </div>

          <p className="text-muted-foreground ps-4">fields: {'{'}</p>
          <p className="text-muted-foreground ps-8">
            title: <span className="text-foreground">field.string()</span>,
          </p>
          <p className="text-muted-foreground ps-8">
            content: <span className="text-foreground">field.richText()</span>,
          </p>
          {FIELD_META.filter(({ key }) => state.fields[key]).map(
            ({ codeDef, key }) => (
              <p className="text-primary ps-8 font-medium" key={key}>
                {codeDef}
              </p>
            ),
          )}
          <div className="flex flex-wrap items-center gap-1.5 py-1.5 ps-8 font-sans">
            {FIELD_META.map(({ Icon, key, label }) => {
              const isOn = state.fields[key]

              return (
                <button
                  aria-pressed={isOn}
                  className={cn(
                    'mk-press inline-flex h-7 cursor-pointer touch-manipulation items-center gap-1 rounded-full border px-2.5 text-xs font-medium transition-colors pointer-coarse:h-9',
                    isOn
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'bg-muted/60 text-muted-foreground hover:text-foreground',
                  )}
                  key={key}
                  onClick={() => {
                    toggleField(key)
                  }}
                  type="button"
                >
                  {isOn ? (
                    <Check aria-hidden className="size-3" />
                  ) : (
                    <Plus aria-hidden className="size-3" />
                  )}
                  <Icon aria-hidden className="size-3" />
                  {label}
                </button>
              )
            })}
          </div>
          <p className="text-muted-foreground ps-4">{'}'},</p>
          <p className="text-muted-foreground">{'});'}</p>
        </div>

        <div className="bg-muted/50 text-muted-foreground flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5 text-xs">
          <span>
            Generated live:{' '}
            <strong className="text-foreground tabular-nums">
              {tablesCount} {tablesCount === 1 ? 'table' : 'tables'}
            </strong>{' '}
            ·{' '}
            <strong className="text-foreground tabular-nums">
              {routesCount} API routes
            </strong>{' '}
            ·{' '}
            <strong className="text-foreground">AdminCP + Search + SEO</strong>
          </span>
        </div>
      </div>

      {/* Right: Live generated result across 4 tabs */}
      <div className="bg-card flex min-w-0 flex-col overflow-hidden rounded-2xl border shadow-sm lg:col-span-6">
        <div className="bg-muted/60 flex flex-wrap items-center gap-1 border-b p-1.5">
          {OUTPUT_TABS.map(({ Icon, key, label }) => (
            <button
              aria-pressed={tab === key}
              className={cn(
                'mk-press inline-flex h-8 flex-1 cursor-pointer touch-manipulation items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-medium whitespace-nowrap transition-colors pointer-coarse:h-10',
                tab === key
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
              key={key}
              onClick={() => {
                setTab(key)
              }}
              type="button"
            >
              <Icon aria-hidden className="size-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="min-h-88 flex-1 p-4 sm:p-5">
          {tab === 'admin' ? (
            <AdminOutput
              locale={locale}
              onLocaleChange={setLocale}
              state={state}
            />
          ) : null}
          {tab === 'schema' ? <SchemaOutput state={state} /> : null}
          {tab === 'api' ? <ApiOutput state={state} /> : null}
          {tab === 'public' ? (
            <PublicOutput
              locale={locale}
              onLocaleChange={setLocale}
              state={state}
            />
          ) : null}
        </div>
      </div>
    </div>
  )
}
