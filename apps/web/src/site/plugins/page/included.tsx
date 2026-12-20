import { LightboxImage } from '@vitnode/core/components/ui/lightbox'
import { cn } from 'cn'

import type { PluginPageContent } from './types'

export const IncludedSection = ({
  included: { items, screenshot, text: lead, title: heading },
}: {
  included: PluginPageContent['included']
}) => (
  <section aria-labelledby="plugin-included" className="ps-wrap ps-split">
    <div className="ps-copy">
      <h2 id="plugin-included">{heading}</h2>
      <p>{lead}</p>
      {screenshot &&
        (['light', 'dark'] as const).map((theme) => (
          <LightboxImage
            alt={screenshot.alt}
            className={cn(
              'ring-foreground/10 w-full max-w-xl rounded-2xl shadow-sm ring-1',
              theme === 'light' ? 'dark:hidden' : 'hidden dark:block',
            )}
            height={screenshot.height}
            imageClassName="h-auto w-full rounded-[inherit]"
            key={theme}
            src={screenshot[theme]}
            width={screenshot.width}
          />
        ))}
    </div>
    <dl className="divide-y border-y">
      {items.map(({ title, text, key }) => (
        <div className="grid gap-1 py-4 sm:grid-cols-3 sm:gap-4" key={key}>
          <dt className="font-semibold leading-relaxed">{title}</dt>
          <dd className="text-muted-foreground leading-relaxed text-pretty sm:col-span-2">
            {text}
          </dd>
        </div>
      ))}
    </dl>
  </section>
)
