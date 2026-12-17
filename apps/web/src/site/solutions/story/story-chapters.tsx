import { useTranslations } from 'use-intl'

import type { StoryChapters } from './chapters'

import { Film } from './film'
import { Docs, Shot } from './media'

const DETAILS = [0, 1] as const

/** The middle chapter is wide; the others put their picture right, then left. */
const layoutOf = (index: number, count: number) => {
  const middle = Math.floor(count / 2)
  if (index === middle) return 'wide'

  return (index < middle ? index : index - 1) % 2 ? 'reverse' : 'split'
}

export const Chapters = ({
  items,
  namespace,
}: {
  items: StoryChapters
  /** Where the words are: `<index>.label`, `<index>.headline` and so on. */
  namespace: string
}) => {
  const t = useTranslations(namespace)
  const tStory = useTranslations('site.solutions.story')

  return (
    <>
      <nav aria-label={tStory('contents')} className="sp-contents sp-container">
        {items.map((chapter, i) => (
          <a
            href={'#chapter-' + String(i + 1)}
            key={'film' in chapter ? chapter.film : chapter.screen}
          >
            {t(`${i}.label`)}
          </a>
        ))}
      </nav>
      {items.map((chapter, i) => (
        <section
          className="sp-chapter sp-container"
          data-layout={layoutOf(i, items.length)}
          id={'chapter-' + String(i + 1)}
          key={'film' in chapter ? chapter.film : chapter.screen}
          tabIndex={-1}
        >
          <div className="sp-narrative">
            <div className="grid gap-3">
              <span className="sp-caption">{t(`${i}.label`)}</span>
              <h2 className="sp-h2">{t(`${i}.headline`)}</h2>
            </div>
            <div className="grid gap-5">
              <p className="sp-lead">{t(`${i}.body`)}</p>
              {'film' in chapter && (
                <ul className="grid gap-4">
                  {DETAILS.map((detail) => (
                    <li
                      className="text-muted-foreground text-pretty leading-relaxed"
                      key={detail}
                    >
                      <strong className="text-foreground font-semibold">
                        {t(`${i}.details.${detail}.title`)}
                      </strong>{' '}
                      {t(`${i}.details.${detail}.text`)}
                    </li>
                  ))}
                </ul>
              )}
              <Docs to={chapter.guide}>{t(`${i}.link`)}</Docs>
            </div>
          </div>
          {'film' in chapter ? (
            <Film label={t(`${i}.recording`)} scene={chapter.film} />
          ) : (
            <Shot
              image={chapter.screen}
              inset={chapter.inset}
              label={t(`${i}.label`)}
            />
          )}
        </section>
      ))}
    </>
  )
}
