import { ActionSwapButton } from '@vitnode/core/components/ui/action-swap'
import { cn } from 'cn'
import { Check, CreditCard, RotateCcw, Ticket } from 'lucide-react'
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
          <Ticket aria-hidden className="size-5" />
        </span>
        {t('products.pass.name')}
      </div>
      <strong className="border-b border-dashed pb-3 text-3xl tracking-tight">
        {format.number(12, { currency: 'USD', style: 'currency' })}
      </strong>
      <span className="flex min-h-6 items-center gap-2" role="status">
        {paid ? (
          <Check aria-hidden className="vn-in text-success size-4" />
        ) : (
          <CreditCard aria-hidden className="size-4" />
        )}
        {paid ? t('owned') : `${t('pay_with')} Stripe`}
      </span>
      <ActionSwapButton
        className="w-full"
        items={[
          { id: 'buy', icon: <CreditCard aria-hidden />, label: t('buy') },
          { id: 'reset', icon: <RotateCcw aria-hidden />, label: t('reset') },
        ]}
        onValueChange={(value) => setPaid(value === 'reset')}
        size="lg"
      />
    </div>
  )
}
