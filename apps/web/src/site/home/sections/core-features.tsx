import { Pet } from '@vitnode/core/components/pet/pet'
import { cn } from 'cn'
import {
  CalendarClock,
  Check,
  CircleCheck,
  EyeOff,
  Fingerprint,
  Flag,
  Inbox,
  Laptop,
  LockKeyhole,
  MailCheck,
  RotateCcw,
  Send,
  Smartphone,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslations } from 'use-intl'

import { EditorScene } from '@/site/home/illustrations/bento/editor'
import { InboxScene } from '@/site/home/illustrations/bento/inbox'
import { PaymentReceivedScene } from '@/site/home/illustrations/bento/payment-received'
import { GUTTER, SURFACE } from '@/site/home/illustrations/bento/scene'
import { SearchDialogScene } from '@/site/home/illustrations/bento/search-dialog'
import { TranslatedPostScene } from '@/site/home/illustrations/bento/translated-post'
import { useLoopStep } from '@/site/home/illustrations/bento/use-loop-step'

const stages = [1500, 1000, 3200] as const

const Schedule = () => {
  const t = useTranslations('site.home.features.schedule')
  const { step, ref } = useLoopStep(stages)
  return (
    <div className={cn('absolute top-0 text-sm', GUTTER, SURFACE)} ref={ref}>
      <div className="flex items-center gap-2 border-b p-4 font-medium">
        <CalendarClock aria-hidden className="size-5 text-amber-500" />
        {t('title')}
      </div>
      <div className="p-4">
        <div className="grid gap-3">
          <span className="text-muted-foreground">{t('every_monday')}</span>
          <strong className="text-3xl font-semibold tracking-tight tabular-nums">
            {step ? '08:00' : '07:59'}
          </strong>
          <div className="grid grid-cols-7 gap-1 text-center text-xs">
            {[...t('days')].map((day, index) => (
              <span
                className={cn(
                  'rounded-md py-2',
                  index === 0
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-foreground/5 text-muted-foreground',
                )}
                // The week is fixed, so its position is the day's identity.
                // oxlint-disable-next-line react/no-array-index-key
                key={index}
              >
                {day}
              </span>
            ))}
          </div>
        </div>
      </div>
      <div
        className="vn-in flex items-center gap-2 border-t p-4 font-medium"
        key={step}
      >
        {step === 2 ? (
          <CircleCheck aria-hidden className="text-success size-4" />
        ) : (
          <Send aria-hidden className="text-muted-foreground size-4" />
        )}
        {t((['scheduled', 'sending', 'sent'] as const)[step])}
      </div>
    </div>
  )
}

const Passkey = () => {
  const t = useTranslations('site.home.features.passkey')
  const { step, ref } = useLoopStep(stages)
  return (
    <div
      className={cn('absolute top-0 text-center text-sm', GUTTER, SURFACE)}
      ref={ref}
    >
      <div className="text-muted-foreground flex items-center justify-center gap-2 border-b py-3">
        <LockKeyhole aria-hidden className="size-4" /> {t('title')}
      </div>
      <div className="p-4">
        <div className="grid justify-items-center gap-4">
          <span
            className={cn(
              'grid size-16 place-items-center rounded-full',
              step === 2
                ? 'bg-success/15 text-success'
                : 'bg-primary/15 text-primary',
            )}
          >
            {step === 2 ? (
              <Check aria-hidden className="vn-in size-9" />
            ) : (
              <Fingerprint aria-hidden className="size-10" />
            )}
          </span>
          <strong className="font-medium">
            {t((['sign_in', 'checking', 'welcome'] as const)[step])}
          </strong>
          <span className="text-muted-foreground flex items-center gap-2">
            <Smartphone aria-hidden className="size-4" />
            {t('phone')}
          </span>
        </div>
      </div>
      <div className="bg-foreground/5 text-muted-foreground flex items-center justify-center gap-2 rounded-b-2xl border-t py-3">
        <Laptop aria-hidden className="size-4" />
        {t('device')}
      </div>
    </div>
  )
}

const WelcomeMail = () => {
  const t = useTranslations('site.home.features.mail')
  const { step, ref } = useLoopStep(stages)
  return (
    <div className={cn('absolute top-0 text-sm', GUTTER, SURFACE)} ref={ref}>
      <div className="flex items-center gap-2 border-b px-4 py-3 font-medium">
        <Inbox aria-hidden className="size-4" />
        {t('inbox')}
        <span className="bg-primary/15 text-foreground ml-auto rounded-full px-2 text-xs">
          {step ? 1 : 0}
        </span>
      </div>
      <div className="p-4">
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <span className="grid size-9 place-items-center rounded-full bg-rose-500 text-white">
              <MailCheck aria-hidden className="size-5" />
            </span>
            <strong>Northside Café</strong>
            <span className="text-muted-foreground ml-auto text-xs">
              {t('now')}
            </span>
          </div>
          <strong className="text-lg font-semibold tracking-tight">
            {t('subject', { name: 'Mia' })}
          </strong>
          <span className="text-muted-foreground leading-relaxed">
            {t('body')}
          </span>
          <span
            className={cn(
              'vn-in w-fit rounded-lg px-3 py-2 font-medium',
              step === 2
                ? 'bg-success/10 text-success'
                : 'bg-primary text-primary-foreground',
            )}
            key={step}
          >
            {t(step === 2 ? 'confirmed' : 'confirm')}
          </span>
        </div>
      </div>
    </div>
  )
}

const Moderation = () => {
  const t = useTranslations('site.home.features.moderation')
  const [verdict, decide] = useState<'hidden' | 'kept' | null>(null)
  return (
    <div
      className={cn('absolute top-0 overflow-hidden text-sm', GUTTER, SURFACE)}
    >
      <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <strong className="flex items-center gap-2 font-medium">
          <Flag aria-hidden className="size-4 text-rose-500" />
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
                ? 'Tabby'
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
      <div className="border-t p-3">
        {verdict ? (
          <button
            className="vn-mini w-full"
            onClick={() => decide(null)}
            type="button"
          >
            <RotateCcw aria-hidden />
            {t('undo')}
          </button>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <button
              className="vn-mini"
              onClick={() => decide('hidden')}
              type="button"
            >
              <EyeOff aria-hidden />
              {t('hide')}
            </button>
            <button
              className="vn-demo-btn"
              onClick={() => decide('kept')}
              type="button"
            >
              <Check aria-hidden />
              {t('keep')}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

export const appPictures = {
  notifications: { tone: 'vn-blue', Picture: InboxScene, interactive: false },
  websocket: { tone: 'vn-mint', Picture: EditorScene, interactive: false },
  cron: { tone: 'vn-gold', Picture: Schedule, interactive: false },
  moderation: {
    tone: 'vn-rose',
    Picture: Moderation,
    interactive: true,
  },
  ai: {
    tone: 'vn-blue vn-languages',
    Picture: TranslatedPostScene,
    interactive: true,
  },
  payments: {
    tone: 'vn-mint',
    Picture: PaymentReceivedScene,
    interactive: false,
  },
  search: { tone: 'vn-gold', Picture: SearchDialogScene, interactive: true },
  passkeys: { tone: 'vn-blue', Picture: Passkey, interactive: false },
  email: { tone: 'vn-rose', Picture: WelcomeMail, interactive: false },
}
