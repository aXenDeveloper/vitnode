import { cn } from 'cn'
import { useTranslations } from 'use-intl'

import { EditorScene } from '@/site/home/illustrations/bento/editor'
import { InboxScene } from '@/site/home/illustrations/bento/inbox'
import { OneAccountScene } from '@/site/home/illustrations/bento/one-account'
import { PaymentReceivedScene } from '@/site/home/illustrations/bento/payment-received'
import { ReportQueueScene } from '@/site/home/illustrations/bento/report-queue'
import { SearchDialogScene } from '@/site/home/illustrations/bento/search-dialog'
import { TranslatedPostScene } from '@/site/home/illustrations/bento/translated-post'
import {
  headingMark,
  MarketingSection,
  SectionHeading,
} from '@/site/marketing/shared'

type TileKey =
  | 'account'
  | 'ai'
  | 'earn'
  | 'live'
  | 'moderation'
  | 'notifications'
  | 'search'

interface Tile {
  className: string
  /** Where the copy sits: over the picture or under it. */
  copy: 'bottom' | 'top'
  /** Interactive scenes stay reachable by pointer and keyboard. */
  interactive?: boolean
  key: TileKey
  order: number
  /** Height of the picture slot, when the default is too short for it. */
  picture?: string
  Scene: React.ElementType
}

const TILES: readonly Tile[] = [
  {
    className: 'md:col-span-2 xl:col-span-4',
    copy: 'top',
    interactive: true,
    key: 'account',
    order: 0,
    picture: 'min-h-72 @3xl:min-h-84',
    Scene: OneAccountScene,
  },
  {
    className: 'xl:col-span-2',
    copy: 'bottom',
    key: 'notifications',
    order: 1,
    picture: 'min-h-88',
    Scene: InboxScene,
  },
  {
    className: 'xl:col-span-2',
    copy: 'top',
    key: 'live',
    order: 0,
    Scene: EditorScene,
  },
  {
    className: 'xl:col-span-2',
    copy: 'bottom',
    interactive: true,
    key: 'ai',
    order: 1,
    Scene: TranslatedPostScene,
  },
  {
    className: 'xl:col-span-2',
    copy: 'top',
    key: 'moderation',
    order: 2,
    Scene: ReportQueueScene,
  },
  {
    className: 'xl:col-span-2',
    copy: 'top',
    interactive: true,
    key: 'search',
    order: 0,
    picture: 'min-h-80',
    Scene: SearchDialogScene,
  },
  {
    className: 'xl:col-span-4',
    copy: 'top',
    key: 'earn',
    order: 1,
    picture: 'min-h-80 @xl:min-h-68',
    Scene: PaymentReceivedScene,
  },
]

const PICTURE = 'min-h-68'

const Lead = ({ tile }: { tile: TileKey }) => {
  const t = useTranslations('site.home.bento')

  return (
    <div className="max-w-md text-lg leading-7 text-pretty">
      <h3 className="inline font-semibold">{t(`${tile}.title`)}</h3>{' '}
      <p className="text-muted-foreground inline">{t(`${tile}.desc`)}</p>
    </div>
  )
}

export const BentoSection = () => {
  const t = useTranslations('site.home.bento')

  return (
    <MarketingSection id="features" labelledBy="features-title">
      <SectionHeading
        align="center"
        eyebrow={t('eyebrow')}
        id="features-title"
        title={t.rich('title', { mark: headingMark })}
      />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-6">
        {TILES.map(
          ({ className, copy, interactive, key, order, picture, Scene }) => (
            <article
              className={cn(
                'mk-reveal bg-muted dark:bg-card @container flex flex-col overflow-hidden rounded-3xl',
                className,
              )}
              key={key}
              style={{ '--mk-n': order } as React.CSSProperties}
            >
              <div
                className={cn('p-6 sm:p-8', copy === 'bottom' && 'order-last')}
              >
                <Lead tile={key} />
              </div>
              <div
                aria-hidden={interactive ? undefined : true}
                className={cn('relative flex-1', picture ?? PICTURE)}
                inert={interactive ? undefined : true}
              >
                <Scene />
              </div>
            </article>
          ),
        )}
      </div>
    </MarketingSection>
  )
}
