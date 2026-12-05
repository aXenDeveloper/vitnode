// A member signs in once, and the blog, the forum and the shop of the same site
// all show them signed in. They log out from the user menu, and the next member
// signs in.
import type { LucideIcon } from 'lucide-react'

import { cn } from 'cn'
import {
  Bell,
  CreditCard,
  Folder,
  Lock,
  LogOut,
  MessageSquare,
  Reply,
  Settings,
  User,
} from 'lucide-react'
import { useFormatter, useTranslations } from 'use-intl'

import {
  Bar,
  EASE,
  GUTTER,
  pick,
  Points,
  SceneAvatar,
  SURFACE,
  Variant,
} from '@/site/home/illustrations/bento/scene'
import { useLoopStep } from '@/site/home/illustrations/bento/use-loop-step'

// Log out pressed, empty form, the email typed in three strokes, the password
// in two, Login pressed, signed in everywhere.
const DURATIONS = [700, 900, 240, 240, 400, 240, 500, 450, 4300] as const
const LEAVING = 0
const GUEST = 1
const PASSWORD = 5
const PRESSED = 7
const MEMBER = 8
const EMAIL_TYPED = [0, 0, 5, 10, 32, 32, 32, 32, 32] as const
const PASSWORD_TYPED = [0, 0, 0, 0, 0, 4, 9, 9, 9] as const
const DOTS = [0, 1, 2, 3, 4, 5, 6, 7, 8] as const

const PRICE_CENTS = 500

const MEMBERS = [
  { email: 'marta@nowak.dev', key: 'marta', tone: 'bg-emerald-600' },
  { email: 'jonas@berg.dev', key: 'jonas', tone: 'bg-orange-500' },
] as const

const MESSAGES = 'site.home.bento.account'

type Member = (typeof MEMBERS)[number]

// The three pages pick the session up one after another.
const ARRIVE = ['delay-300', 'delay-500', 'delay-700'] as const
const LEAVE = ['delay-150', 'delay-300', 'delay-500'] as const

const PANEL = 'bg-card dark:bg-background rounded-xl border'
const TONE = 'transition-colors duration-200 motion-reduce:transition-none'
const ENABLE = 'transition-opacity duration-500 motion-reduce:transition-none'
const BUTTON =
  'bg-primary text-primary-foreground flex h-8 w-fit max-w-full shrink-0 items-center gap-2 rounded-md px-2.5 text-sm font-medium'

interface Session {
  index: number
  member: Member
  signed: boolean
}

const Title = ({ className }: { className: string }) => (
  <Bar className={cn('bg-foreground/20 h-2', className)} />
)

/** What a guest sees and what a member sees, in one slot. */
const Swap = ({
  className,
  guest,
  index,
  member,
  signed,
}: {
  className?: string
  guest: React.ReactNode
  index: number
  member: React.ReactNode
  signed: boolean
}) => (
  <span className={cn('grid min-w-0 items-center', className)}>
    <Variant className={cn('min-w-0', signed && LEAVE[index])} shown={!signed}>
      {guest}
    </Variant>
    <Variant className={cn('min-w-0', signed && ARRIVE[index])} shown={signed}>
      {member}
    </Variant>
  </span>
)

const Field = ({
  children,
  focused,
  label,
}: {
  children: React.ReactNode
  focused: boolean
  label: string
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
      {children}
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
      'flex h-7 shrink-0 items-center gap-2 rounded-md px-2 text-sm',
      className,
    )}
  >
    <Icon aria-hidden className="size-4 shrink-0" />
    {label}
  </span>
)

const Account = ({
  member,
  signed,
  step,
}: {
  member: Member
  signed: boolean
  step: number
}) => {
  const t = useTranslations(MESSAGES)
  const name = t(`members.${member.key}`)

  return (
    <span className={cn('grid shrink-0 overflow-hidden shadow-md', SURFACE)}>
      <Variant className="flex flex-col gap-3 p-4" shown={!signed}>
        <span className="grid grid-cols-2 gap-3 @3xl:grid-cols-1">
          <Field focused={step >= GUEST && step < PASSWORD} label={t('email')}>
            <span className="truncate">
              {member.email.slice(0, EMAIL_TYPED[step])}
            </span>
          </Field>
          <Field
            focused={step >= PASSWORD && step < PRESSED}
            label={t('password')}
          >
            <span className="flex items-center gap-1">
              {DOTS.slice(0, PASSWORD_TYPED[step]).map((dot) => (
                <span
                  className="bg-foreground size-1.5 shrink-0 rounded-full"
                  key={dot}
                />
              ))}
            </span>
          </Field>
        </span>
        <span
          className={cn(
            BUTTON,
            'w-full justify-center transition-transform duration-150 ease-out motion-reduce:transition-none',
            step === PRESSED ? 'scale-97' : 'scale-100',
          )}
        >
          {t('login')}
        </span>
      </Variant>

      <Variant className="flex flex-col justify-between p-2" shown={signed}>
        <span className="flex items-center gap-2.5 p-2">
          <SceneAvatar
            className={cn('size-8 text-sm text-white', member.tone)}
            initial={name.charAt(0)}
          />
          <span className="flex min-w-0 flex-col">
            <span className="text-muted-foreground text-xs">
              {t('signed_in_as')}
            </span>
            <span className="truncate text-sm font-semibold">{name}</span>
          </span>
        </span>
        <span className="text-muted-foreground grid grid-cols-2 border-t pt-1 @3xl:grid-cols-1">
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

/** One page of the site: its floating header, then the plugin's content. */
const Page = ({
  children,
  className,
  index,
  member,
  name,
  signed,
}: Session & {
  children: React.ReactNode
  className?: string
  name: 'blog' | 'forum' | 'shop'
}) => {
  const t = useTranslations(MESSAGES)

  return (
    <span
      className={cn(
        'bg-background dark:bg-muted flex min-w-0 flex-1 flex-col gap-2 overflow-hidden rounded-2xl border p-1.5 shadow-sm',
        className,
      )}
    >
      <span
        className={cn('flex h-9 shrink-0 items-center gap-1.5 px-1.5', PANEL)}
      >
        <span className="bg-muted dark:bg-foreground/10 flex h-6 shrink-0 items-center rounded-md px-2 text-xs font-medium">
          {t(`pages.${name}`)}
        </span>
        <Bell
          aria-hidden
          className={cn(
            'text-muted-foreground ml-auto size-3.5 shrink-0 transition-transform duration-500 motion-reduce:transition-none',
            EASE,
            signed ? cn('translate-x-5', ARRIVE[index]) : 'translate-x-0',
          )}
        />
        <Swap
          className="shrink-0 justify-items-end"
          guest={
            <span className="flex h-6 items-center rounded-md border px-1.5 text-xs font-medium">
              {t('login')}
            </span>
          }
          index={index}
          member={
            <SceneAvatar
              className={cn('size-6 text-xs text-white', member.tone)}
              initial={t(`members.${member.key}`).charAt(0)}
            />
          }
          signed={signed}
        />
      </span>
      {children}
    </span>
  )
}

const Blog = (session: Session) => {
  const t = useTranslations(MESSAGES)

  return (
    <Page {...session} className="hidden @lg:flex" name="blog">
      <span className="flex shrink-0 flex-col gap-2.5 px-1.5">
        <span className="block h-16 shrink-0 rounded-lg bg-linear-to-br from-sky-200 to-emerald-200 dark:from-sky-800 dark:to-emerald-800" />
        <span className="flex flex-col gap-2">
          <Title className="w-11/12" />
          <Title className="w-3/5" />
        </span>
        <Bar className="w-full" />
        <Bar className="w-4/5" />
      </span>
      <span
        className={cn(
          'flex h-9 shrink-0 items-center gap-2 px-2 text-xs',
          PANEL,
          ENABLE,
          session.signed
            ? cn('opacity-100', ARRIVE[session.index])
            : 'opacity-60',
        )}
      >
        <Swap
          className="shrink-0 justify-items-center"
          guest={
            <span className="flex size-5 items-center justify-center">
              <Lock aria-hidden className="text-muted-foreground size-3.5" />
            </span>
          }
          index={session.index}
          member={
            <SceneAvatar
              className={cn('size-5 text-xs text-white', session.member.tone)}
              initial={t(`members.${session.member.key}`).charAt(0)}
            />
          }
          signed={session.signed}
        />
        <Swap
          className="text-muted-foreground flex-1"
          guest={<span className="block truncate">{t('guest_comment')}</span>}
          index={session.index}
          member={<span className="block truncate">{t('comment')}</span>}
          signed={session.signed}
        />
      </span>
      {(['w-3/5', 'w-2/5', 'w-1/2', 'w-1/3'] as const).map((width) => (
        <span className="flex shrink-0 gap-2 px-1.5 py-1" key={width}>
          <span className="bg-foreground/10 size-5 shrink-0 rounded-full" />
          <span className="flex min-w-0 flex-1 flex-col gap-2 py-1">
            <Bar className={width} />
            <Bar className="w-full" />
          </span>
        </span>
      ))}
    </Page>
  )
}

// The card under the real one: it runs off the foot of the page, so the tile
// only ever cuts its empty body.
const REST = cn('flex flex-1 flex-col p-2.5', PANEL)

const Forum = (session: Session) => {
  const t = useTranslations(MESSAGES)

  return (
    <Page {...session} name="forum">
      <span className={cn('flex shrink-0 flex-col', PANEL)}>
        <span className="flex flex-col gap-2.5 p-2.5">
          <span className="flex items-center gap-2">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-amber-100 text-sm dark:bg-amber-400/20">
              ☕
            </span>
            <Bar className="w-1/4" />
            <span className="bg-foreground/10 size-4 shrink-0 rounded-full" />
            <Bar className="w-1/5" />
          </span>
          <span className="flex flex-col gap-2">
            <Title className="w-full" />
            <Title className="w-1/2" />
          </span>
        </span>
        <span className="flex h-9 shrink-0 items-center justify-between gap-2 border-t px-2.5">
          <Points label={t('points')} value={4} />
          <span className="text-muted-foreground flex shrink-0 items-center gap-1 text-xs tabular-nums">
            <MessageSquare aria-hidden className="size-3.5" />7
          </span>
        </span>
      </span>
      <span
        className={cn(
          BUTTON,
          ENABLE,
          session.signed
            ? cn('opacity-100', ARRIVE[session.index])
            : 'opacity-40',
        )}
      >
        <Reply aria-hidden className="size-4 shrink-0" />
        <span className="truncate">{t('reply')}</span>
      </span>
      <span className={cn('gap-2.5', REST)}>
        <span className="flex items-center gap-2">
          <span className="bg-foreground/10 size-7 shrink-0 rounded-md" />
          <Bar className="w-1/5" />
          <span className="bg-foreground/10 size-4 shrink-0 rounded-full" />
          <Bar className="w-1/4" />
        </span>
        <span className="flex flex-col gap-2">
          <Title className="w-4/5" />
          <Title className="w-1/3" />
        </span>
      </span>
    </Page>
  )
}

const Shop = (session: Session) => {
  const t = useTranslations(MESSAGES)
  const format = useFormatter()

  return (
    <Page {...session} name="shop">
      <span className={cn('flex shrink-0 flex-col overflow-hidden', PANEL)}>
        <span className="flex flex-col gap-3 p-2.5">
          <Title className="w-3/5" />
          <Bar className="w-full" />
          <Bar className="w-2/3" />
          <span className="text-2xl font-semibold tracking-tight tabular-nums">
            {format.number(PRICE_CENTS / 100, {
              currency: 'USD',
              style: 'currency',
            })}
          </span>
        </span>
        <span className="bg-muted/50 dark:bg-foreground/5 flex h-12 shrink-0 items-center border-t px-2.5">
          <span
            className={cn(
              BUTTON,
              ENABLE,
              session.signed
                ? cn('opacity-100', ARRIVE[session.index])
                : 'opacity-40',
            )}
          >
            <CreditCard aria-hidden className="size-4 shrink-0" />
            <span className="truncate">{t('buy')}</span>
          </span>
        </span>
      </span>
      <span className={cn('gap-3', REST)}>
        <Title className="w-2/5" />
        <Bar className="w-full" />
        <Bar className="w-1/2" />
        <span className="flex h-10 shrink-0 items-center">
          <Bar className="bg-foreground/20 h-4 w-14 rounded-md" />
        </span>
      </span>
    </Page>
  )
}

export const OneAccountScene = () => {
  const { cycle, ref, step } = useLoopStep(DURATIONS)
  const signed = step === MEMBER || step === LEAVING
  // The member only changes while the form is empty and no avatar is showing.
  const member = pick(MEMBERS, step <= GUEST ? cycle - 1 : cycle)

  return (
    <div
      className={cn(
        'absolute top-0 -bottom-8 flex flex-col gap-3 @3xl:flex-row',
        GUTTER,
      )}
      ref={ref}
    >
      <span className="flex shrink-0 flex-col gap-3 @3xl:w-48">
        <Account member={member} signed={signed} step={step} />
        <span
          className={cn('hidden flex-1 flex-col gap-3 p-4 @3xl:flex', SURFACE)}
        >
          <Bar className="w-2/5" />
          {(['w-3/5', 'w-2/5'] as const).map((width) => (
            <span className="flex shrink-0 items-center gap-2.5" key={width}>
              <span className="bg-foreground/10 size-10 shrink-0 rounded-md" />
              <span className="flex min-w-0 flex-1 flex-col gap-2">
                <Bar className={width} />
                <Bar className="w-4/5" />
              </span>
            </span>
          ))}
        </span>
      </span>
      <span className="flex min-h-0 min-w-0 flex-1 gap-3">
        <Blog index={0} member={member} signed={signed} />
        <Forum index={1} member={member} signed={signed} />
        <Shop index={2} member={member} signed={signed} />
      </span>
    </div>
  )
}
