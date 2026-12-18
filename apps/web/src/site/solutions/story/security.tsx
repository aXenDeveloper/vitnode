import type { Icon as PhosphorIcon } from '@phosphor-icons/react'

import {
  ChatIcon,
  CheckCircleIcon,
  FingerprintIcon,
  FlagIcon,
  GlobeIcon,
  KeyIcon,
  LockKeyIcon,
  NotePencilIcon,
  ShieldIcon,
  UserIcon,
} from '@phosphor-icons/react/ssr'
import { Pet, type PetState } from '@vitnode/core/components/pet/pet'
import { useState } from 'react'
import { useTranslations } from 'use-intl'

import './security.css'

const roles = [
  {
    id: 'guest',
    icon: GlobeIcon,
    pet: 'hello',
  },
  {
    id: 'member',
    icon: UserIcon,
    pet: 'coffee',
  },
  {
    id: 'editor',
    icon: NotePencilIcon,
    pet: 'coding',
  },
  {
    id: 'moderator',
    icon: ShieldIcon,
    pet: 'searching',
  },
  {
    id: 'admin',
    icon: KeyIcon,
    pet: 'building',
  },
] as const

type RoleId = (typeof roles)[number]['id']

const permissions = [
  {
    id: 'read',
    icon: GlobeIcon,
    allow: ['guest', 'member', 'editor', 'moderator', 'admin'],
  },
  {
    id: 'reply',
    icon: ChatIcon,
    allow: ['member', 'editor', 'moderator', 'admin'],
  },
  {
    id: 'edit',
    icon: NotePencilIcon,
    allow: ['editor', 'admin'],
  },
  { id: 'reports', icon: FlagIcon, allow: ['moderator', 'admin'] },
  { id: 'admincp', icon: KeyIcon, allow: ['admin'] },
] as const satisfies readonly {
  allow: readonly RoleId[]
  icon: PhosphorIcon
  id: string
}[]

const Badge = ({
  role,
  pet,
  secret,
  onPress,
}: {
  onPress: () => void
  pet: PetState
  role: string
  secret: boolean
}) => {
  const t = useTranslations('site.solutions.demos.security')
  return (
    <button
      aria-label={t('pet')}
      aria-pressed={secret}
      className="trust-pass"
      onClick={onPress}
      type="button"
    >
      <svg
        aria-hidden
        className="trust-lines"
        fill="none"
        viewBox="0 0 360 200"
      >
        {Array.from({ length: 23 }, (_, index) => (
          <path
            d={`M-12 ${40 + index * 6} C100 ${-100 + index * 16} 240 ${400 - index * 9} 372 ${62 - index * 5}`}
            key={index}
            stroke="currentColor"
          />
        ))}
      </svg>
      <span className="relative flex items-center justify-between gap-2 text-sm font-medium">
        <span className="flex items-center gap-2">
          <FingerprintIcon aria-hidden className="size-5" weight="duotone" />
          {t('pass')}
        </span>
        <span aria-hidden className="trust-code" />
      </span>
      <span
        className="relative flex items-center justify-between gap-2"
        key={role}
      >
        <span className="grid gap-1">
          <span className="text-sm font-medium">Kiti</span>
          <strong>{role}</strong>
        </span>
        <Pet className="w-1/4" state={secret ? 'love' : pet} />
      </span>
    </button>
  )
}

export const SecurityDemo = () => {
  const t = useTranslations('site.solutions.demos.security')
  const [picked, setPicked] = useState<(typeof roles)[number]>(roles[3])
  const [secret, setSecret] = useState(false)
  const role = t(`roles.${picked.id}.title`)
  return (
    <div className="trust-demo">
      <div aria-label={t('label')} className="trust-picker" role="group">
        {roles.map((role) => (
          <button
            aria-pressed={picked === role}
            key={role.id}
            onClick={() => {
              setPicked(role)
              setSecret(false)
            }}
            type="button"
          >
            <role.icon aria-hidden className="size-4" weight="duotone" />
            {t(`roles.${role.id}.title`)}
          </button>
        ))}
      </div>
      <div className="trust-content">
        <div className="grid justify-items-center gap-5">
          <Badge
            onPress={() => setSecret(!secret)}
            pet={picked.pet}
            role={role}
            secret={secret}
          />
          <div className="trust-note" role="status">
            {secret
              ? t(picked.id === 'admin' ? 'secret_admin' : 'secret')
              : t(`roles.${picked.id}.note`)}
          </div>
        </div>
        <div className="trust-list">
          <div className="flex items-center justify-between gap-2">
            <strong>{t('permissions_title')}</strong>
            <span className="text-muted-foreground text-sm">{role}</span>
          </div>
          <ul aria-label={t('permissions_label', { role })}>
            {permissions.map(({ id, icon: Icon, allow }) => {
              const granted = allow.some((allowed) => allowed === picked.id)
              return (
                <li key={id}>
                  <Icon
                    aria-hidden
                    className="text-muted-foreground size-4"
                    weight="duotone"
                  />
                  {t(`permissions.${id}`)}
                  <span
                    className={
                      granted ? 'text-success' : 'text-muted-foreground'
                    }
                    key={String(granted)}
                  >
                    {granted ? (
                      <CheckCircleIcon
                        aria-hidden
                        className="size-4"
                        weight="duotone"
                      />
                    ) : (
                      <LockKeyIcon
                        aria-hidden
                        className="size-4"
                        weight="duotone"
                      />
                    )}
                    <span>{t(granted ? 'allowed' : 'locked')}</span>
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      </div>
    </div>
  )
}
