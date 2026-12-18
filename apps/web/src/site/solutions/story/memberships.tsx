import { ActionSwapIcon } from '@vitnode/core/components/ui/action-swap'
import { ArrowCounterClockwiseIcon } from '@vitnode/core/icons/arrow-counter-clockwise'
import { BookOpenIcon } from '@vitnode/core/icons/book-open'
import { ChatsIcon } from '@vitnode/core/icons/chats'
import { CheckIcon } from '@vitnode/core/icons/check'
import { CoffeeIcon } from '@vitnode/core/icons/coffee'
import { CrownIcon } from '@vitnode/core/icons/crown'
import { HeadphonesIcon } from '@vitnode/core/icons/headphones'
import { HeartIcon } from '@vitnode/core/icons/heart'
import { LockKeyIcon } from '@vitnode/core/icons/lock-key'
import { NewspaperIcon } from '@vitnode/core/icons/newspaper'
import { UserIcon } from '@vitnode/core/icons/user'
import { useState } from 'react'
import { useTranslations } from 'use-intl'

import './memberships.css'

const perks = [
  { id: 'articles', Icon: NewspaperIcon },
  { id: 'discussions', Icon: ChatsIcon },
  { id: 'guides', Icon: BookOpenIcon },
  { id: 'workshops', Icon: HeadphonesIcon },
] as const

const roles = [
  { id: 'free', Icon: UserIcon, access: [true, false, false, false] },
  { id: 'supporter', Icon: HeartIcon, access: [true, true, true, false] },
  { id: 'insider', Icon: CrownIcon, access: [true, true, true, true] },
]

const initial = roles.map((role) => role.access)

const Waves = () => (
  <svg
    aria-hidden
    className="sm-club-waves"
    preserveAspectRatio="xMaxYMid slice"
    viewBox="0 0 400 170"
  >
    {Array.from({ length: 46 }, (_, i) => (
      <path
        d={`M-12 ${188 - i} Q90 ${94 + i * 4} 187 ${136 - i / 2} T420 ${52 - i * 2}`}
        fill="none"
        key={i}
        stroke="currentColor"
        strokeWidth="0.8"
      />
    ))}
  </svg>
)

export const MembershipsDemo = () => {
  const t = useTranslations('site.solutions.demos.memberships')
  const [selected, setSelected] = useState(1)
  const [permissions, setPermissions] = useState(initial)
  const current = roles[selected]
  const access = permissions[selected]
  const role = t(`roles.${current.id}`)
  const update = (values: boolean[]) =>
    setPermissions(permissions.map((row, i) => (i === selected ? values : row)))
  const changed = access.some((allow, i) => allow !== current.access[i])
  return (
    <div className="sm-club">
      <div className="sm-club-stage">
        <div className="sm-club-editor">
          <div className="sm-club-heading">
            <strong>{t('edit')}</strong>
            <button
              aria-label={t('reset_label', { role })}
              disabled={!changed}
              onClick={() => update(current.access)}
              type="button"
            >
              <ArrowCounterClockwiseIcon aria-hidden />
              {t('reset')}
            </button>
          </div>
          <div aria-label={t('tier')} className="sm-club-roles" role="group">
            {roles.map(({ Icon, id }, i) => (
              <button
                aria-pressed={i === selected}
                key={id}
                onClick={() => setSelected(i)}
                type="button"
              >
                <Icon aria-hidden />
                {t(`roles.${id}`)}
              </button>
            ))}
          </div>
          <div
            aria-label={t('access', { role })}
            className="sm-club-perks"
            role="group"
          >
            {perks.map(({ Icon, id }, i) => (
              <button
                aria-checked={access[i]}
                key={id}
                onClick={() =>
                  update(access.map((allow, j) => (i === j ? !allow : allow)))
                }
                role="switch"
                type="button"
              >
                <Icon aria-hidden />
                {t(`perks.${id}`)}
                <span aria-hidden className="sm-club-switch" />
              </button>
            ))}
          </div>
        </div>
        <div
          aria-atomic="true"
          aria-live="polite"
          className="sm-club-pass"
          data-tier={current.id}
        >
          <div className="sm-club-stub" key={current.id}>
            <Waves />
            <span>
              <CoffeeIcon aria-hidden />
              Coffee Club
            </span>
            <strong>{role}</strong>
            <span>{t('since')}</span>
          </div>
          <ul aria-label={t('preview')}>
            {perks.map(({ id }, i) => (
              <li data-access={access[i]} key={id}>
                <ActionSwapIcon value={String(access[i])}>
                  {access[i] ? (
                    <CheckIcon aria-hidden />
                  ) : (
                    <LockKeyIcon aria-hidden />
                  )}
                </ActionSwapIcon>
                <span className="sr-only">
                  {t(access[i] ? 'included' : 'locked')}
                </span>
                {t(`perks.${id}`)}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}
