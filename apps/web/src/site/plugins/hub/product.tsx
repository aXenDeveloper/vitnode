import { buttonVariants } from '@vitnode/core/components/ui/button'
import { cn } from 'cn'
import { ArrowDown, ChevronRight, Expand, Eye, Sparkles, X } from 'lucide-react'
import { useRef, useState } from 'react'

import { ScreenShot } from '@/site/marketing/screen-frame'
import { SCREENS } from '@/site/marketing/screens'

import type { ShelfPlugin } from './content'

import { pluginPath } from '../slugs'
import { HubWindow } from './hub-window'

export const Product = ({
  plugin,
  install,
}: {
  install: (plugin: ShelfPlugin) => void
  plugin: ShelfPlugin
}) => {
  const { Icon, name, views, slug } = plugin
  const [selected, select] = useState(0)
  const dialog = useRef<HTMLDialogElement>(null)
  const view = views[selected]
  const heading = `product-${slug}`
  return (
    <article
      aria-labelledby={heading}
      className={cn('ps-product', `ps-${slug}`)}
      id={`plugin-${slug}`}
    >
      <div className="ps-preview">
        <button
          aria-label={`Enlarge ${name} ${view.label}`}
          className="ps-zoom"
          onClick={() => dialog.current?.showModal()}
          type="button"
        >
          <HubWindow
            active={view.screen}
            className="rounded-xl"
            priority
            screens={views.map(({ screen }) => screen)}
          />
          <span>
            <Expand aria-hidden className="size-4" />
          </span>
        </button>
      </div>
      <div className="ps-details">
        <div
          aria-label={`${name} screenshots`}
          className="ps-segments"
          role="group"
        >
          {views.map(({ label, screen }, index) => (
            <button
              aria-pressed={selected === index}
              key={screen}
              onClick={() => select(index)}
              type="button"
            >
              {label}
            </button>
          ))}
        </div>
        <h3 id={heading}>
          <span className="ps-icon">
            <Icon aria-hidden />
          </span>
          {name}
        </h3>
        <p>{plugin.text}</p>
        <p className="flex items-start gap-2 text-sm">
          <Sparkles aria-hidden className="text-primary mt-1 size-4 shrink-0" />
          {plugin.ai}.
        </p>
        <div className="mt-auto flex flex-wrap items-center gap-x-6 gap-y-2">
          <a
            className={cn(buttonVariants({ size: 'lg' }), 'ps-action')}
            href={pluginPath(slug)}
          >
            <ChevronRight aria-hidden />
            Explore {name}
          </a>
          <a className="ps-link" href="#add" onClick={() => install(plugin)}>
            <ArrowDown aria-hidden />
            Install
          </a>
          <a className="ps-link" href={plugin.live}>
            <Eye aria-hidden />
            Try it live
          </a>
        </div>
      </div>
      <dialog
        aria-label={`${name} ${view.label}`}
        className="ps-dialog"
        ref={dialog}
      >
        <div className="flex items-center justify-between border-b px-4">
          <strong>
            {name} · {view.label}
          </strong>
          <button
            aria-label="Close preview"
            className="grid size-11 cursor-pointer place-items-center"
            onClick={() => dialog.current?.close()}
            type="button"
          >
            <X aria-hidden className="size-5" />
          </button>
        </div>
        <ScreenShot screen={SCREENS[view.screen]} />
      </dialog>
    </article>
  )
}
