import { ActionSwapIcon } from '@vitnode/core/components/ui/action-swap'
import {
  BookOpen,
  Check,
  Coffee,
  Crown,
  Headphones,
  Heart,
  LockKeyhole,
  MessagesSquare,
  Newspaper,
  RotateCcw,
  UserRound,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslations } from 'use-intl'

import './memberships.css'

const perks = [
  { id: 'articles', Icon: Newspaper },
  { id: 'discussions', Icon: MessagesSquare },
  { id: 'guides', Icon: BookOpen },
  { id: 'workshops', Icon: Headphones },
] as const

const roles = [
  { id: 'free', Icon: UserRound, access: [true, false, false, false] },
  { id: 'supporter', Icon: Heart, access: [true, true, true, false] },
  { id: 'insider', Icon: Crown, access: [true, true, true, true] },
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
              <RotateCcw aria-hidden />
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
              <Coffee aria-hidden />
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
                    <Check aria-hidden />
                  ) : (
                    <LockKeyhole aria-hidden />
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
