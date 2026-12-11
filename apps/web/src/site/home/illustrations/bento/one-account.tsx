// One site, one account. A member signs in on the account card and the site in
// the browser window knows them; then the forum and the shop are added, the
// page moves to each as it arrives, and the same session carries over. Logging
// out starts the next round.
import type { LucideIcon } from 'lucide-react'

import { LogoVitNode } from '@vitnode/core/components/logo-vitnode'
import { cn } from 'cn'
import {
  Bell,
  BookOpen,
  Check,
  CreditCard,
  Folder,
  Lock,
  LogOut,
  MessageSquare,
  MessagesSquare,
  Reply,
  Settings,
  ShoppingBag,
  User,
} from 'lucide-react'
import { useState } from 'react'
import { useFormatter, useTranslations } from 'use-intl'

import {
  Bar,
  EASE,
  Points,
  SceneAvatar,
  SURFACE,
  Variant,
} from '@/site/home/illustrations/bento/scene'
import { useLoopStep } from '@/site/home/illustrations/bento/use-loop-step'

const MESSAGES = 'site.home.bento.account'
const EMAIL_ADDRESS = 'marta@nowak.dev'
const PRICE_CENTS = 500
const PASSWORD_DOTS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const

// Log out pressed, the empty form, the email typed, the password typed, Login
// pressed, signed in, the forum added, the shop added (and held).
const DURATIONS = [500, 800, 800, 700, 350, 1500, 2200, 3600] as const
const LEAVING = 0
const GUEST = 1
const EMAIL = 2
const PASSWORD = 3
const PRESSED = 4
const MEMBER = 5

// The step each plugin joins the site at. The blog is there from the start.
const PLUGINS = [
  {
    added: GUEST,
    Icon: BookOpen,
    key: 'blog',
    tone: 'bg-primary/10 text-primary',
  },
  {
    added: 6,
    Icon: MessagesSquare,
    key: 'forum',
    tone: 'bg-sky-500/15 text-sky-600 dark:text-sky-400',
  },
  {
    added: 7,
    Icon: ShoppingBag,
    key: 'shop',
    tone: 'bg-success/10 text-success',
  },
] as const

const CARD = 'bg-card dark:bg-muted rounded-xl border shadow-xs'
const BUTTON =
  'bg-primary text-primary-foreground flex h-8 w-fit max-w-full shrink-0 items-center gap-2 rounded-md px-3 text-sm font-medium'
const TONE = 'transition-colors duration-200 motion-reduce:transition-none'
// Arriving takes its time; leaving is quicker and quieter.
const POP = 'transition-[opacity,scale] motion-reduce:transition-none'
const POP_IN = cn('scale-100 opacity-100 duration-300', EASE)
const POP_OUT = 'scale-90 opacity-0 duration-150 ease-out'

/** The card under a page's real one: it runs off the foot of the window. */
const Rest = () => (
  <span className={cn('flex h-40 shrink-0 flex-col gap-2.5 p-4', CARD)}>
    <Bar className="bg-foreground/15 h-2 w-1/2" />
    <Bar className="w-11/12" />
    <Bar className="w-3/5" />
    <Bar className="w-4/5" />
  </span>
)

const Field = ({
  children,
  focused,
  label,
  typed,
}: {
  children: React.ReactNode
  focused: boolean
  label: string
  typed: boolean
}) => (
  <span className="flex min-w-0 flex-col gap-1">
    <span className="text-xs font-medium">{label}</span>
    <span
      className={cn(
        'flex h-8 items-center gap-0.5 rounded-md border px-2.5 text-sm',
        TONE,
        focused && 'border-primary',
      )}
    >
      {/* Typing: the text is uncovered at a steady pace and the caret rides its end. */}
      <span
        className={cn(
          'min-w-0 overflow-hidden whitespace-nowrap transition-[max-width] ease-linear motion-reduce:transition-none',
          typed ? 'max-w-40 duration-700' : 'max-w-0 duration-0',
        )}
      >
        {children}
      </span>
      <span
        className={cn(
          'bg-primary h-4 w-0.5 shrink-0',
          focused ? 'opacity-100' : 'opacity-0',
        )}
      />
    </span>
  </span>
)

const MenuRow = ({
  className,
  Icon,
  label,
}: {
  className?: string
  Icon: LucideIcon
  label: string
}) => (
  <span
    className={cn(
      'flex h-7 min-w-0 shrink-0 items-center gap-2 rounded-md px-2 text-sm',
      className,
    )}
  >
    <Icon aria-hidden className="size-4 shrink-0" />
    <span className="truncate">{label}</span>
  </span>
)

/** The sign-in form, which settles into the user menu once it succeeds. */
const Account = ({ signed, step }: { signed: boolean; step: number }) => {
  const t = useTranslations(MESSAGES)
  const name = t('members.marta')

  return (
    <span className={cn('grid overflow-hidden shadow-xl', SURFACE)}>
      <Variant className="flex flex-col gap-3 p-4" shown={!signed}>
        <Field
          focused={step === GUEST || step === EMAIL}
          label={t('email')}
          typed={step >= EMAIL}
        >
          {EMAIL_ADDRESS}
        </Field>
        <Field
          focused={step === PASSWORD}
          label={t('password')}
          typed={step >= PASSWORD}
        >
          <span className="flex h-5 items-center gap-1">
            {PASSWORD_DOTS.map((dot) => (
              <span
                className="bg-foreground size-1.5 shrink-0 rounded-full"
                key={dot}
              />
            ))}
          </span>
        </Field>
        <span
          className={cn(
            'bg-primary text-primary-foreground flex h-8 items-center justify-center rounded-md text-sm font-medium transition-transform duration-150 ease-out motion-reduce:transition-none',
            step === PRESSED ? 'scale-97' : 'scale-100',
          )}
        >
          {t('login')}
        </span>
      </Variant>

      <Variant className="flex flex-col justify-between p-2" shown={signed}>
        <span className="flex items-center gap-2.5 p-2">
          <SceneAvatar
            className="bg-primary text-primary-foreground size-8 text-sm"
            initial={name.charAt(0)}
          />
          <span className="flex min-w-0 flex-col">
            <span className="text-muted-foreground truncate text-xs">
              {t('signed_in_as')}
            </span>
            <span className="truncate text-sm font-semibold">{name}</span>
          </span>
        </span>
        <span className="text-muted-foreground flex flex-col border-t pt-1">
          <MenuRow Icon={User} label={t('menu.profile')} />
          <MenuRow Icon={Folder} label={t('menu.files')} />
          <MenuRow Icon={Settings} label={t('menu.settings')} />
          <MenuRow
            className={cn(
              'text-destructive',
              TONE,
              step === LEAVING && 'bg-destructive/10',
            )}
            Icon={LogOut}
            label={t('menu.logout')}
          />
        </span>
      </Variant>
    </span>
  )
}

/** The site in the browser: its bar, an article with its comment box, and the plugins it runs. */
const Site = ({
  onPickView,
  pickedView,
  signed,
  step,
}: {
  onPickView: (view: number) => void
  pickedView: null | number
  signed: boolean
  step: number
}) => {
  const t = useTranslations(MESSAGES)
  const name = t('members.marta')
  const format = useFormatter()
  // Once the visitor clicks a plugin, all three stay unlocked so they can switch freely.
  const has = (added: number) =>
    pickedView !== null || step === LEAVING || step >= added
  // The page on screen: the blog, then each plugin as it is added, or the visitor's pick.
  const view =
    pickedView ?? PLUGINS.filter(({ added }) => has(added)).length - 1

  return (
    <span className="bg-background flex h-full flex-col overflow-hidden rounded-2xl border shadow-lg">
      <span className="bg-card dark:bg-muted flex h-9.5 shrink-0 items-center gap-3 border-b px-3.5">
        <span className="flex shrink-0 gap-1.5">
          <span className="bg-foreground/15 size-2.5 rounded-full" />
          <span className="bg-foreground/15 size-2.5 rounded-full" />
          <span className="bg-foreground/15 size-2.5 rounded-full" />
        </span>
        <span className="bg-foreground/5 text-muted-foreground flex h-6 min-w-0 flex-1 items-center rounded-full px-3 text-xs">
          <span className="truncate">community.vitnode.dev</span>
        </span>
      </span>

      <span className="bg-card dark:bg-muted flex h-11.5 shrink-0 items-center gap-2 border-b px-3.5 @xl:gap-3 @xl:pr-4 @xl:pl-15">
        <span className="flex shrink-0 items-center gap-2 text-sm font-bold tracking-tight">
          <LogoVitNode
            className="size-4 shrink-0"
            idPrefix="bento-account-logo"
            small
          />
          <span className="hidden @xl:block">VitNode</span>
        </span>
        <span className="flex min-w-0 items-center">
          {PLUGINS.map(({ added, key }, index) => (
            <span
              className={cn(
                'overflow-hidden transition-[max-width,opacity] duration-500 motion-reduce:transition-none',
                EASE,
                has(added) ? 'max-w-24 opacity-100' : 'max-w-0 opacity-0',
              )}
              key={key}
            >
              <button
                aria-pressed={index === view}
                className={cn(
                  'mr-1 flex h-6.5 cursor-pointer items-center rounded-md px-2 text-xs font-medium whitespace-nowrap',
                  TONE,
                  index === view
                    ? 'bg-primary/10 text-primary'
                    : 'text-muted-foreground hover:text-foreground',
                )}
                onClick={() => {
                  onPickView(index)
                }}
                type="button"
              >
                {t(`pages.${key}`)}
              </button>
            </span>
          ))}
        </span>
        {/* Guests get a Login button; members get the bell and their own pill. */}
        <span className="ml-auto grid shrink-0 items-center justify-items-end">
          <Variant shown={!signed}>
            <span className="bg-primary text-primary-foreground flex h-7 items-center rounded-md px-2.5 text-xs font-medium">
              {t('login')}
            </span>
          </Variant>
          <Variant className="flex items-center gap-2" shown={signed}>
            <span className="text-muted-foreground relative flex size-6.5 items-center justify-center">
              <Bell aria-hidden className="size-3.5" />
              <span className="bg-primary ring-card dark:ring-muted absolute top-1 right-1 size-1.5 rounded-full ring-2" />
            </span>
            <span className="bg-muted dark:bg-background flex h-7 items-center gap-1.5 rounded-full border p-1 text-xs font-medium @xl:pr-2.5">
              <SceneAvatar
                className="bg-primary text-primary-foreground size-5 text-xs"
                initial={name.charAt(0)}
              />
              <span className="hidden @xl:block">{name}</span>
            </span>
          </Variant>
        </span>
      </span>

      <span className="flex min-h-0 flex-1 gap-3 px-3.5 pt-3.5 @xl:pt-4 @xl:pr-4 @xl:pl-15">
        {/* The page follows the plugin that was just added. */}
        <span className="grid min-w-0 flex-1">
          <Variant className="flex min-w-0 flex-col gap-3" shown={view === 0}>
            <span className={cn('flex shrink-0 flex-col gap-2.5 p-4', CARD)}>
              <span className="flex items-center justify-between gap-2">
                <span className="truncate font-semibold tracking-tight">
                  {t('article_title')}
                </span>
                <span className="bg-primary/10 text-primary flex h-5 shrink-0 items-center rounded-full px-2 text-xs font-medium">
                  {t('pages.blog')}
                </span>
              </span>
              <Bar className="w-11/12" />
              <Bar className="w-2/3" />
            </span>
            <span
              className={cn(
                'flex h-11 shrink-0 items-center gap-2.5 px-3 text-sm transition-[border-color,opacity] duration-200 ease-out motion-reduce:transition-none',
                CARD,
                signed ? 'border-primary/50 opacity-100' : 'opacity-70',
              )}
            >
              <span className="grid shrink-0 items-center justify-items-center">
                <Variant
                  className="flex size-5.5 items-center justify-center"
                  shown={!signed}
                >
                  <Lock
                    aria-hidden
                    className="text-muted-foreground size-3.5"
                  />
                </Variant>
                <Variant shown={signed}>
                  <SceneAvatar
                    className="bg-primary text-primary-foreground size-5.5 text-xs"
                    initial={name.charAt(0)}
                  />
                </Variant>
              </span>
              <span className="text-muted-foreground grid min-w-0 flex-1">
                <Variant className="truncate" shown={!signed}>
                  {t('guest_comment')}
                </Variant>
                <Variant className="truncate" shown={signed}>
                  {t('comment')}
                </Variant>
              </span>
            </span>
            <Rest />
          </Variant>

          <Variant className="flex min-w-0 flex-col gap-3" shown={view === 1}>
            <span className={cn('flex shrink-0 flex-col', CARD)}>
              <span className="flex flex-col gap-2.5 p-4">
                <span className="flex items-center gap-2">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-amber-100 text-sm dark:bg-amber-400/20">
                    ☕
                  </span>
                  <Bar className="w-1/5" />
                  <span className="bg-foreground/10 size-4 shrink-0 rounded-full" />
                  <Bar className="w-1/6" />
                </span>
                <span className="truncate font-semibold tracking-tight">
                  {t('topic_title')}
                </span>
                <Bar className="w-4/5" />
              </span>
              <span className="flex h-10 shrink-0 items-center justify-between gap-2 border-t px-4">
                <Points label={t('points')} value={4} />
                <span className="text-muted-foreground flex shrink-0 items-center gap-1 text-xs tabular-nums">
                  <MessageSquare aria-hidden className="size-3.5" />7
                </span>
              </span>
            </span>
            <span className={BUTTON}>
              <Reply aria-hidden className="size-4 shrink-0" />
              <span className="truncate">{t('reply')}</span>
            </span>
            <Rest />
          </Variant>

          <Variant className="flex min-w-0 flex-col gap-3" shown={view === 2}>
            <span
              className={cn('flex shrink-0 flex-col overflow-hidden', CARD)}
            >
              <span className="flex flex-col gap-2.5 p-4">
                <span className="truncate font-semibold tracking-tight">
                  {t('product_title')}
                </span>
                <Bar className="w-3/4" />
                <span className="text-2xl font-semibold tracking-tight tabular-nums">
                  {format.number(PRICE_CENTS / 100, {
                    currency: 'USD',
                    style: 'currency',
                  })}
                </span>
              </span>
              <span className="bg-muted/50 dark:bg-foreground/5 flex h-12 shrink-0 items-center border-t px-4">
                <span className={BUTTON}>
                  <CreditCard aria-hidden className="size-4 shrink-0" />
                  <span className="truncate">{t('buy')}</span>
                </span>
              </span>
            </span>
            <Rest />
          </Variant>
        </span>

        <span className="hidden w-36 shrink-0 flex-col gap-2.5 @xl:flex">
          <span className="text-muted-foreground flex h-4 items-center text-xs font-medium">
            {t('plugins')}
          </span>
          {PLUGINS.map(({ added, Icon, key, tone }, index) => {
            const on = has(added)

            return (
              <button
                aria-pressed={index === view}
                className={cn(
                  'flex h-10 shrink-0 cursor-pointer items-center gap-2 px-2.5 text-start text-xs font-medium transition-[border-color,opacity] duration-300 ease-out motion-reduce:transition-none',
                  CARD,
                  on ? 'opacity-100' : 'border-dashed opacity-60',
                  (index === view || (step === added && step > GUEST)) &&
                    'border-primary/50',
                )}
                key={key}
                onClick={() => {
                  onPickView(index)
                }}
                type="button"
              >
                <span
                  className={cn(
                    'flex size-6 shrink-0 items-center justify-center rounded-md',
                    TONE,
                    on ? tone : 'bg-foreground/5 text-muted-foreground',
                  )}
                >
                  <Icon aria-hidden className="size-3.5" />
                </span>
                <span className="min-w-0 flex-1 truncate">
                  {t(`pages.${key}`)}
                </span>
                <span
                  className={cn(
                    'bg-success/10 text-success flex size-4.5 shrink-0 items-center justify-center rounded-full',
                    POP,
                    on ? POP_IN : POP_OUT,
                  )}
                >
                  <Check aria-hidden className="size-3" strokeWidth={2.75} />
                </span>
              </button>
            )
          })}
          <span className={cn('flex flex-1 flex-col gap-2 p-3', CARD)}>
            <Bar className="w-2/3" />
            <Bar className="w-5/6" />
          </span>
        </span>
      </span>
    </span>
  )
}

export const OneAccountScene = () => {
  const [pickedView, setPickedView] = useState<null | number>(null)
  const { cycle, ref, step } = useLoopStep(DURATIONS, pickedView !== null)
  const signed = pickedView !== null || step >= MEMBER || step === LEAVING
  // Each round is a fresh visit: the site is drawn anew when the form empties,
  // so the plugins added last round never visibly rewind.
  const visit = pickedView !== null ? 0 : step === LEAVING ? cycle - 1 : cycle

  return (
    <div className="absolute inset-0" ref={ref}>
      <span
        className={cn(
          'absolute top-1 right-6 -bottom-11 left-6 sm:right-8 sm:left-8 @xl:left-48',
          visit > 0 && 'mk-scene-in',
        )}
        key={visit}
      >
        <Site
          onPickView={setPickedView}
          pickedView={pickedView}
          signed={signed}
          step={step}
        />
      </span>
      <span className="absolute top-13 left-6 hidden w-52 sm:left-8 @xl:block">
        <Account signed={signed} step={step} />
      </span>
    </div>
  )
}
