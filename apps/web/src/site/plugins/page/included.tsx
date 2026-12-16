import type { PluginPageContent } from './types'

export const IncludedSection = ({
  included,
}: {
  included: PluginPageContent['included']
}) => (
  <section aria-labelledby="plugin-included" className="ps-wrap ps-split">
    <div className="ps-copy">
      <h2 id="plugin-included">{included.title}</h2>
      <p>{included.text}</p>
    </div>
    <dl className="divide-y border-y">
      {included.items.map(({ title, text, key }) => (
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
