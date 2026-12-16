import { LightboxImage } from '@vitnode/core/components/ui/lightbox'
import { useTranslations } from 'use-intl'

import night from '@/site/home/assets/mobile-dark.webp'
import day from '@/site/home/assets/mobile-light.webp'
import { ScreenShot } from '@/site/marketing/screen-frame'
import { SCREENS } from '@/site/marketing/screens'

export const AppPreview = () => {
  const t = useTranslations('site.home.hero')
  return (
    <div className="vn-duo">
      <div className="vn-duo-panel">
        <ScreenShot
          alt={t('admin')}
          priority
          screen={SCREENS.adminArticles}
          zoom
        />
      </div>
      <div className="vn-duo-phone">
        <div className="vn-duo-glass">
          <span className="vn-duo-lens" />
          <LightboxImage
            alt={t('mobile')}
            className="w-full dark:hidden"
            height={1624}
            loading="eager"
            src={day}
            width={780}
          />
          <LightboxImage
            alt={t('mobile')}
            className="hidden w-full dark:block"
            height={1624}
            loading="eager"
            src={night}
            width={780}
          />
        </div>
      </div>
    </div>
  )
}
