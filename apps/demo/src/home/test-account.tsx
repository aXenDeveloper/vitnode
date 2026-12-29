import { Card, CardPanel } from '@vitnode/core/components/ui/card'
import { CopyButton } from '@vitnode/core/components/ui/copy-button'
import { useTranslations } from 'use-intl'

import { demoAccount } from './config'

export const TestAccount = () => {
  const t = useTranslations('site.demo')
  const account = demoAccount
  if (!account) return null

  return (
    <Card variant="secondary">
      <h2 className="px-3 py-2 text-sm font-medium">{t('account')}</h2>
      <CardPanel>
        <dl className="grid min-w-0 divide-y min-[390px]:grid-cols-[1.2fr_1fr] min-[390px]:divide-x min-[390px]:divide-y-0">
          {(['email', 'password'] as const).map((field) => (
            <div
              key={field}
              className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-1 gap-y-0.5 px-1.5 py-2 sm:px-4 sm:py-3"
            >
              <dt className="text-muted-foreground text-sm">{t(field)}</dt>
              <dd className="contents">
                <code className="col-start-1 row-start-2 w-fit max-w-full font-mono text-sm font-medium wrap-anywhere select-all">
                  {account[field]}
                </code>
                <CopyButton
                  size="icon-sm"
                  className="col-start-2 row-span-2 row-start-1 pointer-coarse:size-11 pointer-coarse:after:inset-0"
                  variant="ghost"
                  aria-label={t(`copy_${field}`)}
                  content={account[field]}
                />
              </dd>
            </div>
          ))}
        </dl>
      </CardPanel>
    </Card>
  )
}
