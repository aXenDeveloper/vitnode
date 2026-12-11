import { useTranslations } from 'use-intl'

import { ContentEnginePlayground } from '@/site/marketing/content-engine-playground'
import {
  headingMark,
  MarketingSection,
  SectionHeading,
  SectionRow,
  TextLink,
} from '@/site/marketing/shared'

export const ContentEngineSection = () => {
  const t = useTranslations('site.home.content_engine')

  return (
    <MarketingSection id="content-engine" labelledBy="content-engine-title">
      <SectionRow
        action={
          <TextLink params={{ _splat: 'content-engine' }} to="/docs/$">
            {t('docs_link')}
          </TextLink>
        }
      >
        <SectionHeading
          eyebrow={t('eyebrow')}
          id="content-engine-title"
          title={t.rich('title', { mark: headingMark })}
        >
          {t('description')}
        </SectionHeading>
      </SectionRow>

      <ContentEnginePlayground />
    </MarketingSection>
  )
}
