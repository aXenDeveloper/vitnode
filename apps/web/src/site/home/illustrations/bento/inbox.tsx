import { SlidingNumber } from '@vitnode/core/components/ui/sliding-number'
import { ArrowBendUpLeftIcon } from '@vitnode/core/icons/arrow-bend-up-left'
import { AtIcon } from '@vitnode/core/icons/at'
import { BellIcon } from '@vitnode/core/icons/bell'
import { SmileyStickerIcon } from '@vitnode/core/icons/smiley-sticker'
import { cn } from 'cn'
import { useState } from 'react'
import { useTranslations } from 'use-intl'

import { SceneAvatar, SURFACE } from '@/site/home/illustrations/bento/scene'

const items = [
  {
    Icon: ArrowBendUpLeftIcon,
    key: 'comment',
    tone: 'bg-amber-400 text-amber-950',
  },
  { Icon: AtIcon, key: 'mention', tone: 'bg-emerald-600 text-white' },
  { Icon: SmileyStickerIcon, key: 'reaction', tone: 'bg-sky-600 text-white' },
] as const

export const InboxScene = () => {
  const t = useTranslations('site.home.bento.notifications')
  const [read, setRead] = useState<string[]>([])
  return (
    <div className={cn('grid overflow-hidden text-sm', SURFACE)}>
      <div className="flex items-center gap-2 border-b px-4 py-3 font-medium">
        <BellIcon aria-hidden className="size-4" />
        {t('heading')}
        <span
          className="bg-primary text-primary-foreground ml-auto grid size-6 place-items-center rounded-full"
          role="status"
        >
          <SlidingNumber value={items.length - read.length} />
        </span>
      </div>
      {items.map(({ Icon, key, tone }) => {
        const unread = !read.includes(key)
        return (
          <button
            aria-pressed={unread}
            className="hover:bg-muted aria-pressed:bg-primary/5 flex min-h-16 cursor-pointer items-center gap-3 px-4 text-left leading-relaxed transition-colors"
            key={key}
            onClick={() =>
              setRead(
                unread ? [...read, key] : read.filter((item) => item !== key),
              )
            }
            type="button"
          >
            <span className="relative shrink-0">
              <SceneAvatar
                className={cn('size-8', tone)}
                initial={t(`items.${key}.who`).charAt(0)}
              />
              <Icon
                aria-hidden
                className="bg-card text-primary absolute -right-1 -bottom-1 size-4 rounded-full p-0.5"
              />
            </span>
            <span>
              <strong>{t(`items.${key}.who`)}</strong>{' '}
              {t(`items.${key}.action`)} {t(`items.${key}.subject`)}
            </span>
            <span
              aria-hidden
              className={cn(
                'bg-primary ml-auto size-2 shrink-0 rounded-full transition-opacity',
                !unread && 'opacity-0',
              )}
            />
          </button>
        )
      })}
    </div>
  )
}
