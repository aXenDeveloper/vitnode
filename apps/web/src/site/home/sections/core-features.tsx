import {
  ArrowCounterClockwiseIcon,
  CheckIcon,
  DeviceMobileIcon,
  EyeSlashIcon,
  FingerprintIcon,
  FlagIcon,
  LockKeyIcon,
} from '@phosphor-icons/react/ssr'
import { Pet } from '@vitnode/core/components/pet/pet'
import { ActionSwapButton } from '@vitnode/core/components/ui/action-swap'
import { cn } from 'cn'
import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useTranslations } from 'use-intl'

import { InboxScene } from '@/site/home/illustrations/bento/inbox'
import { PaymentReceivedScene } from '@/site/home/illustrations/bento/payment-received'
import { SURFACE } from '@/site/home/illustrations/bento/scene'
import { SearchDialogScene } from '@/site/home/illustrations/bento/search-dialog'
import { TranslatedPostScene } from '@/site/home/illustrations/bento/translated-post'

const Passkey = () => {
  const t = useTranslations('site.home.features.passkey')
  const [signedIn, setSignedIn] = useState(false)
  return (
    <div className={cn('grid justify-items-center gap-4 p-5 text-sm', SURFACE)}>
      <span className="flex items-center gap-2 font-medium">
        <LockKeyIcon aria-hidden className="size-4" weight="duotone" />{' '}
        {t('title')}
      </span>
      <span className="bg-primary/10 text-primary grid size-16 place-items-center rounded-full">
        {signedIn ? (
          <CheckIcon aria-hidden className="vn-in size-9" />
        ) : (
          <FingerprintIcon aria-hidden className="vn-in size-10" />
        )}
      </span>
      <strong className="flex items-center gap-2" role="status">
        {!signedIn && (
          <DeviceMobileIcon aria-hidden className="size-4" weight="duotone" />
        )}
        {t(signedIn ? 'welcome' : 'phone')}
      </strong>
      <ActionSwapButton
        className="w-full"
        items={[
          {
            id: 'login',
            icon: <FingerprintIcon aria-hidden />,
            label: t('sign_in'),
          },
          {
            id: 'reset',
            icon: <ArrowCounterClockwiseIcon aria-hidden />,
            label: t('reset'),
          },
        ]}
        onValueChange={(id) => setSignedIn(id === 'reset')}
        size="lg"
      />
    </div>
  )
}

const Moderation = () => {
  const t = useTranslations('site.home.features.moderation')
  const [verdict, setVerdict] = useState<'hidden' | 'kept' | null>(null)
  const actionsRef = useRef<HTMLDivElement>(null)
  // The pressed button is replaced, so the focus moves to the one after it.
  const decide = (next: typeof verdict) => {
    flushSync(() => setVerdict(next))
    actionsRef.current?.querySelector('button')?.focus({ preventScroll: true })
  }
  return (
    <div className={cn('overflow-hidden text-sm', SURFACE)}>
      <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <strong className="flex items-center gap-2 font-medium">
          <FlagIcon
            aria-hidden
            className="size-4 text-rose-500"
            weight="duotone"
          />
          {t('report', { id: 42 })}
        </strong>
        <span className="text-muted-foreground text-xs">
          {t(verdict ? 'resolved' : 'possible_spam')}
        </span>
      </div>
      <div aria-live="polite" className="grid min-h-32 items-center p-4">
        <div className="vn-in flex items-center gap-3" key={verdict ?? 'open'}>
          <Pet
            className="h-16 w-14 shrink-0"
            state={
              !verdict ? 'hello' : verdict === 'kept' ? 'celebrate' : 'oops'
            }
          />
          <span className="grid gap-1 leading-relaxed">
            <strong>
              {!verdict
                ? 'Kiti'
                : t(verdict === 'kept' ? 'approved' : 'hidden')}
            </strong>
            <span className="text-muted-foreground">
              {t(
                !verdict
                  ? 'post'
                  : verdict === 'kept'
                    ? 'approved_text'
                    : 'hidden_text',
              )}
            </span>
          </span>
        </div>
      </div>
      <div className="border-t p-3" ref={actionsRef}>
        {verdict ? (
          <button
            className="vn-mini w-full"
            onClick={() => decide(null)}
            type="button"
          >
            <ArrowCounterClockwiseIcon aria-hidden />
            {t('undo')}
          </button>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <button
              className="vn-mini"
              onClick={() => decide('hidden')}
              type="button"
            >
              <EyeSlashIcon aria-hidden weight="duotone" />
              {t('hide')}
            </button>
            <button
              className="vn-demo-btn"
              onClick={() => decide('kept')}
              type="button"
            >
              <CheckIcon aria-hidden />
              {t('keep')}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

export const appPictures = [
  {
    id: 'payments',
    tone: 'mint',
    Picture: PaymentReceivedScene,
    href: '/docs/dev/payments',
  },
  {
    id: 'passkeys',
    tone: 'peach',
    Picture: Passkey,
    href: '/solutions/security',
  },
  {
    id: 'notifications',
    tone: 'blue',
    Picture: InboxScene,
    href: '/docs/dev/notifications',
  },
  {
    id: 'search',
    tone: 'mint',
    Picture: SearchDialogScene,
    href: '/solutions/help-center',
  },
  {
    id: 'ai',
    tone: 'blue',
    Picture: TranslatedPostScene,
    href: '/solutions/ai',
  },
  {
    id: 'moderation',
    tone: 'peach',
    Picture: Moderation,
    href: '/docs/dev/moderation',
  },
] as const
