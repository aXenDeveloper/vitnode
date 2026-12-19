import { useState } from 'react'
import { useTranslations } from 'use-intl'

import { WHAT_PARTS } from './content'
import { HubWindow } from './hub-window'

const SCREENS = WHAT_PARTS.map(({ screen }) => screen)

/**
 * "What a plugin is": the three things a plugin brings, shown beside one
 * large window. Picking one cross-fades to its screen and glides the bright
 * region onto the place where it lives.
 */
export const HubWhat = () => {
  const t = useTranslations('site.plugins.hub.what')
  const [index, setIndex] = useState(0)
  const part = WHAT_PARTS[index]

  return (
    <section aria-labelledby="what-title" className="ps-build" id="what">
      <div className="ps-wrap ps-block">
        <div className="ps-copy">
          <h2 id="what-title">{t('title')}</h2>
        </div>
        <div className="ps-split ps-what">
          <div aria-label={t('parts_label')} className="ps-parts" role="group">
            {WHAT_PARTS.map(({ Icon, key }, partIndex) => (
              <button
                aria-pressed={partIndex === index}
                key={key}
                onClick={() => setIndex(partIndex)}
                type="button"
              >
                <span>
                  <Icon aria-hidden weight="duotone" />
                  {t(`parts.${key}.title`)}
                </span>
                <span>{t(`parts.${key}.text`)}</span>
              </button>
            ))}
          </div>
          <div className="ps-live">
            <HubWindow
              active={part.screen}
              chip={t(`parts.${part.key}.chip`)}
              screens={SCREENS}
              spot={part.spot}
            />
          </div>
        </div>
      </div>
    </section>
  )
}
