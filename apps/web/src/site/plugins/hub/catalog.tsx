import type { LucideIcon } from 'lucide-react'

import { cn } from 'cn'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Cloud,
  CreditCard,
  Mail,
  Search,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { ScreenShot } from '@/site/marketing/screen-frame'
import { SCREENS } from '@/site/marketing/screens'

import type { ShelfPlugin } from './content'

import { SHELF_PLUGINS } from './content'
import { Product } from './product'

interface Integration {
  detail: string
  example: string
  guide: string
  Icon: LucideIcon
  name: string
  text: string
  tone: string
}

const integrations: Integration[] = [
  {
    name: 'Stripe',
    Icon: CreditCard,
    tone: 'ps-jade',
    text: 'Take one-time payments with Stripe Checkout.',
    guide: 'payments/stripe',
    example: 'Payment received',
    detail: 'Workshop ticket · $25.00',
  },
  {
    name: 'Resend',
    Icon: Mail,
    tone: 'ps-rose',
    text: 'Send sign-in links and account emails from your domain.',
    guide: 'email/resend',
    example: 'Welcome, Tabby!',
    detail: 'Confirm your email address',
  },
  {
    name: 'S3 storage',
    Icon: Cloud,
    tone: 'ps-azure',
    text: 'Keep uploads in an Amazon S3 or Cloudflare R2 bucket.',
    guide: 'storage/s3-r2',
    example: 'Upload complete',
    detail: 'team-photo.webp · 248 KB',
  },
  {
    name: 'Elasticsearch',
    Icon: Search,
    tone: 'ps-amber',
    text: 'Help members find answers across a growing library.',
    guide: 'search-elasticsearch',
    example: 'Reset my password',
    detail: '3 matching guides',
  },
]

type Entry = Integration | ShelfPlugin
type SelectPlugin = (plugin: ShelfPlugin) => void

const tone = (item: Entry) => ('slug' in item ? `ps-${item.slug}` : item.tone)
const summaries: Partial<Record<ShelfPlugin['slug'], string>> = {
  blog: 'Write articles together and invite readers to comment.',
  forum: 'Give members a place to ask questions and share answers.',
}

const Art = ({ item }: { item: Entry }) => (
  <span aria-hidden className={cn('ps-art', tone(item))}>
    {'slug' in item ? (
      <span className="ps-thumbnail">
        <ScreenShot screen={SCREENS[item.views[0].screen]} />
      </span>
    ) : (
      <span className="ps-sample">
        <item.Icon className="size-6" />
        <span className="grid gap-1">
          <strong>{item.example}</strong>
          <span className="text-muted-foreground text-sm">{item.detail}</span>
        </span>
        <CheckCircle2 className="text-success size-4" />
      </span>
    )}
  </span>
)

const Identity = ({ item }: { item: Entry }) => (
  <span className="flex items-center gap-3">
    <span className={cn('ps-icon shrink-0', tone(item))}>
      <item.Icon aria-hidden className="size-5" />
    </span>
    <span className="grid gap-0.5">
      <strong className="text-lg font-semibold tracking-tight">
        {item.name}
      </strong>
      <span className="text-muted-foreground text-sm">
        {'slug' in item ? 'Plugin' : 'Integration'}
      </span>
    </span>
  </span>
)

const Tile = ({ item, open }: { item: Entry; open: SelectPlugin }) => {
  const contents = (
    <>
      <Art item={item} />
      <span className="ps-tile-info">
        <Identity item={item} />
        <span className="text-muted-foreground leading-relaxed text-pretty">
          {'slug' in item ? (summaries[item.slug] ?? item.text) : item.text}
        </span>
        <span className="ps-link">
          {'slug' in item ? 'Preview' : 'Setup guide'}
          <ArrowUpRight aria-hidden />
        </span>
      </span>
    </>
  )
  return 'slug' in item ? (
    <button
      aria-haspopup="dialog"
      className="ps-tile"
      onClick={() => open(item)}
      type="button"
    >
      {contents}
    </button>
  ) : (
    <a className="ps-tile" href={`/docs/dev/${item.guide}`}>
      {contents}
    </a>
  )
}

const Shelf = ({
  description,
  items,
  open,
  title,
}: {
  description: string
  items: readonly Entry[]
  open: SelectPlugin
  title: string
}) => {
  const rail = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ end: true, start: true })
  const id = `shelf-${title.toLowerCase()}`

  const measure = () => {
    const node = rail.current
    if (!node) return
    const end = node.scrollWidth - node.clientWidth
    const start = node.scrollLeft <= 8
    const last = node.scrollLeft >= end - 8
    setEdges((previous) =>
      previous.start === start && previous.end === last
        ? previous
        : { start, end: last },
    )
  }

  useEffect(() => {
    const node = rail.current
    if (!node) return
    const resize = new ResizeObserver(measure)
    resize.observe(node)
    return () => resize.disconnect()
  }, [])

  const scroll = (direction: number) => {
    const node = rail.current
    const [first, second] = node?.children ?? []
    if (!node || !first) return
    const step = second
      ? second.getBoundingClientRect().left - first.getBoundingClientRect().left
      : node.clientWidth
    node.scrollBy({ left: direction * step })
  }

  return (
    <section aria-labelledby={id} className="grid min-w-0 gap-5">
      <div className="flex items-end justify-between gap-4">
        <div className="grid gap-1">
          <h3
            className="flex items-baseline gap-2 text-2xl font-semibold tracking-tight text-balance"
            id={id}
          >
            {title}
            <span className="text-muted-foreground text-base font-medium tabular-nums">
              {items.length}
            </span>
          </h3>
          <p className="text-muted-foreground leading-relaxed text-pretty">
            {description}
          </p>
        </div>
        <div
          className={cn(
            'flex shrink-0 gap-2',
            edges.start && edges.end && 'invisible',
          )}
        >
          {[ArrowLeft, ArrowRight].map((Icon, index) => (
            <button
              aria-controls={`${id}-rail`}
              aria-label={`${index === 0 ? 'Previous' : 'Next'} ${title.toLowerCase()}`}
              className="ps-shelf-arrow"
              disabled={index === 0 ? edges.start : edges.end}
              key={index === 0 ? 'prev' : 'next'}
              onClick={() => scroll(index === 0 ? -1 : 1)}
              type="button"
            >
              <Icon aria-hidden className="size-5" />
            </button>
          ))}
        </div>
      </div>
      <div className="ps-shelf" id={`${id}-rail`} onScroll={measure} ref={rail}>
        {items.map((item) => (
          <Tile item={item} key={item.name} open={open} />
        ))}
      </div>
    </section>
  )
}

/** The official plugins and integrations, each on its own scrollable shelf. Plugins open a preview dialog; integrations link to their setup guide. */
export const HubCatalog = ({ install }: { install: SelectPlugin }) => {
  const [preview, setPreview] = useState<ShelfPlugin>()
  const dialog = useRef<HTMLDialogElement>(null)
  const open = (plugin: ShelfPlugin) => {
    setPreview(plugin)
    dialog.current?.showModal()
  }
  return (
    <section
      aria-labelledby="catalog-title"
      className="ps-wrap ps-block"
      id="plugins"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="ps-copy">
          <h2 id="catalog-title">Official plugins.</h2>
          <p>Add a feature or connect a service you already use.</p>
        </div>
        <a className="ps-link" href="#add">
          How to install <ArrowDown aria-hidden />
        </a>
      </div>
      <Shelf
        description="New features for your community."
        items={SHELF_PLUGINS}
        open={open}
        title="Plugins"
      />
      <Shelf
        description="Connect the services you already use."
        items={integrations}
        open={open}
        title="Integrations"
      />
      <dialog
        aria-label={`${preview?.name ?? 'Plugin'} preview`}
        className="ps-dialog ps-overview"
        onClose={(event) => {
          if (event.target === event.currentTarget) setPreview(undefined)
        }}
        ref={dialog}
      >
        <div className="flex items-center justify-between border-b px-4">
          <strong>Plugin preview</strong>
          <button
            aria-label="Close plugin preview"
            className="grid size-11 cursor-pointer place-items-center"
            onClick={() => dialog.current?.close()}
            type="button"
          >
            <X aria-hidden className="size-5" />
          </button>
        </div>
        {preview && (
          <Product
            install={(plugin) => {
              dialog.current?.close()
              install(plugin)
            }}
            key={preview.slug}
            plugin={preview}
          />
        )}
      </dialog>
    </section>
  )
}
