import { Pet, type PetState } from '@vitnode/core/components/pet/pet'
import {
  CheckCircle2,
  FilePenLine,
  Fingerprint,
  Flag,
  Globe,
  KeyRound,
  LockKeyhole,
  type LucideIcon,
  MessageSquare,
  Shield,
  UserRound,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslations } from 'use-intl'

import './security.css'

const roles = [
  {
    id: 'guest',
    icon: Globe,
    pet: 'hello',
  },
  {
    id: 'member',
    icon: UserRound,
    pet: 'coffee',
  },
  {
    id: 'editor',
    icon: FilePenLine,
    pet: 'coding',
  },
  {
    id: 'moderator',
    icon: Shield,
    pet: 'searching',
  },
  {
    id: 'admin',
    icon: KeyRound,
    pet: 'building',
  },
] as const

type RoleId = (typeof roles)[number]['id']

const permissions = [
  {
    id: 'read',
    icon: Globe,
    allow: ['guest', 'member', 'editor', 'moderator', 'admin'],
  },
  {
    id: 'reply',
    icon: MessageSquare,
    allow: ['member', 'editor', 'moderator', 'admin'],
  },
  {
    id: 'edit',
    icon: FilePenLine,
    allow: ['editor', 'admin'],
  },
  { id: 'reports', icon: Flag, allow: ['moderator', 'admin'] },
  { id: 'admincp', icon: KeyRound, allow: ['admin'] },
] as const satisfies readonly {
  allow: readonly RoleId[]
  icon: LucideIcon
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
          <Fingerprint aria-hidden className="size-5" />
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
            <role.icon aria-hidden className="size-4" />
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
                  <Icon aria-hidden className="text-muted-foreground size-4" />
                  {t(`permissions.${id}`)}
                  <span
                    className={
                      granted ? 'text-success' : 'text-muted-foreground'
                    }
                    key={String(granted)}
                  >
                    {granted ? (
                      <CheckCircle2 aria-hidden className="size-4" />
                    ) : (
                      <LockKeyhole aria-hidden className="size-4" />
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
