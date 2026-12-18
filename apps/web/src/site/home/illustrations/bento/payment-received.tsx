import { ActionSwapButton } from '@vitnode/core/components/ui/action-swap'
import { ArrowCounterClockwiseIcon } from '@vitnode/core/icons/arrow-counter-clockwise'
import { CheckIcon } from '@vitnode/core/icons/check'
import { CreditCardIcon } from '@vitnode/core/icons/credit-card'
import { TicketIcon } from '@vitnode/core/icons/ticket'
import { cn } from 'cn'
import { useState } from 'react'
import { useFormatter, useTranslations } from 'use-intl'

import { SURFACE } from '@/site/home/illustrations/bento/scene'

export const PaymentReceivedScene = () => {
  const t = useTranslations('site.home.bento.earn')
  const format = useFormatter()
  const [paid, setPaid] = useState(false)
  return (
    <div className={cn('grid gap-4 p-5 text-sm', SURFACE)}>
      <div className="flex items-center gap-3 font-medium">
        <span className="bg-success/10 text-success grid size-10 place-items-center rounded-xl">
          <TicketIcon aria-hidden className="size-5" />
        </span>
        {t('products.pass.name')}
      </div>
      <strong className="border-b border-dashed pb-3 text-3xl tracking-tight">
        {format.number(12, { currency: 'USD', style: 'currency' })}
      </strong>
      <span className="flex min-h-6 items-center gap-2" role="status">
        {paid ? (
          <CheckIcon aria-hidden className="vn-in text-success size-4" />
        ) : (
          <CreditCardIcon aria-hidden className="size-4" />
        )}
        {paid ? t('owned') : `${t('pay_with')} Stripe`}
      </span>
      <ActionSwapButton
        className="w-full"
        items={[
          { id: 'buy', icon: <CreditCardIcon aria-hidden />, label: t('buy') },
          {
            id: 'reset',
            icon: <ArrowCounterClockwiseIcon aria-hidden />,
            label: t('reset'),
          },
        ]}
        onValueChange={(value) => setPaid(value === 'reset')}
        size="lg"
      />
    </div>
  )
}
