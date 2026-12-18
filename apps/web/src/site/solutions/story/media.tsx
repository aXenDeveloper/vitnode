import { LightboxImage } from '@vitnode/core/components/ui/lightbox'
import { ArrowsOutIcon } from '@vitnode/core/icons/arrows-out'
import { BookOpenIcon } from '@vitnode/core/icons/book-open'
import { useTranslations } from 'use-intl'

import { ScreenShot } from '@/site/marketing/screen-frame'
import { SCREENS } from '@/site/marketing/screens'

import { type Photo, photos } from './topics'

export const Docs = ({ to, children }: { children?: string; to: string }) => {
  const t = useTranslations('site.solutions.story')
  return (
    <a className="sp-link" href={to}>
      <BookOpenIcon aria-hidden size={17} />
      {children ?? t('read_guide')}
    </a>
  )
}
const photo = (key: Photo): key is keyof typeof photos =>
  Object.hasOwn(photos, key)
export const Shot = ({
  image,
  label,
  priority = false,
  inset,
}: {
  image: Photo
  inset?: Photo
  label: string
  priority?: boolean
}) => {
  const t = useTranslations('site.solutions.story')
  const tScreens = useTranslations('site.screens')
  const picture = photo(image) ? (
    <LightboxImage
      alt={label}
      className="sp-photo"
      imageClassName="rounded-[inherit]"
      priority={priority}
      src={photos[image]}
    />
  ) : (
    <ScreenShot
      alt={tScreens(image)}
      priority={priority}
      screen={SCREENS[image]}
      zoom
    />
  )
  return (
    <div className="sp-capture">
      <div className="sp-image" key={image}>
        {picture}
      </div>
      {inset && (
        <div className="sp-inset">
          <Shot image={inset} label={t('detail', { label })} />
        </div>
      )}
      <span aria-hidden className="sp-zoom">
        <ArrowsOutIcon size={42} />
      </span>
    </div>
  )
}
