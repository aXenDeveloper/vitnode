import { Pet } from '@vitnode/core/components/pet/pet'
import { ActionSwapButton } from '@vitnode/core/components/ui/action-swap'
import { ArrowBendUpLeftIcon } from '@vitnode/core/icons/arrow-bend-up-left'
import { ArrowCounterClockwiseIcon } from '@vitnode/core/icons/arrow-counter-clockwise'
import { BellIcon } from '@vitnode/core/icons/bell'
import { BookOpenIcon } from '@vitnode/core/icons/book-open'
import { ChatCircleIcon } from '@vitnode/core/icons/chat-circle'
import { HeartIcon } from '@vitnode/core/icons/heart'
import { PaperPlaneTiltIcon } from '@vitnode/core/icons/paper-plane-tilt'
import { UserIcon } from '@vitnode/core/icons/user'
import { useState } from 'react'
import { useTranslations } from 'use-intl'

import './members.css'

const moments = [
  {
    id: 'profile',
    Icon: UserIcon,
    pose: 'hello',
    Action: BookOpenIcon,
  },
  {
    id: 'article',
    Icon: BookOpenIcon,
    pose: 'coffee',
    Action: PaperPlaneTiltIcon,
  },
  {
    id: 'inbox',
    Icon: BellIcon,
    pose: 'love',
    Action: ArrowBendUpLeftIcon,
  },
  {
    id: 'reply',
    Icon: ChatCircleIcon,
    pose: 'celebrate',
    Action: ArrowCounterClockwiseIcon,
  },
] as const

const Message = ({ id }: { id: (typeof moments)[number]['id'] }) => {
  const t = useTranslations('site.solutions.demos.members')
  switch (id) {
    case 'article':
      return (
        <>
          <strong>{t('article.title')}</strong>
          <span>{t('article.by')}</span>
          <span className="sm-journey-draft">{t('question')}</span>
        </>
      )
    case 'inbox':
      return (
        <>
          <strong>{t('inbox.title')}</strong>
          <span>
            <HeartIcon aria-hidden className="text-rose-500" />
            {t('inbox.loved')}
          </span>
          <span>
            <ArrowBendUpLeftIcon aria-hidden />
            {t('inbox.replied')}
          </span>
        </>
      )
    case 'profile':
      return (
        <>
          <strong>Kiti</strong>
          <span>{t('profile.joined')}</span>
          <span>{t('profile.bio')}</span>
        </>
      )
    case 'reply':
      return (
        <>
          <strong>{t('reply.title')}</strong>
          <span>{t('reply.quote', { question: t('question') })}</span>
          <span>{t('reply.answer')}</span>
        </>
      )
  }
}

// A matching cover follows Kiti from the profile to the conversation.
const Sunrise = () => (
  <svg
    aria-hidden
    className="sm-journey-sky"
    preserveAspectRatio="xMidYMid slice"
    viewBox="0 0 480 156"
  >
    <path d="M0 0h480v156H0z" fill="oklch(0.9 0.077 69)" />
    <circle cx="334" cy="68" fill="oklch(0.985 0.046 88)" r="44" />
    <path
      d="M0 80 65 45 90 55 130 27 184 65 238 46 307 88 372 77 408 51 480 30V156H0Z"
      fill="oklch(0.79 0.09 44)"
    />
    <path
      d="M0 106 86 82 143 91 218 74 283 102 329 98 403 70 440 72 480 56V156H0Z"
      fill="oklch(0.62 0.088 31)"
    />
    <path
      d="M0 120 90 105 145 121 213 96 251 102 311 116 425 83 480 92V156H0Z"
      fill="oklch(0.42 0.048 249)"
    />
    <g fill="oklch(0.28 0.045 253)">
      <path d="M0 104 82 122 163 147 335 128 422 114 480 95V156H0Z" />
      {Array.from({ length: 32 }, (_, i) => (
        <path
          d="m0 0 7 22-4-1 7 16h-20l7-16-4 1Z"
          key={i}
          transform={`translate(${i * 16} ${94 + 44 * Math.sin((i / 31) * Math.PI) - ((i * 13) % 24)}) scale(1.3)`}
        />
      ))}
    </g>
    <path
      d="M177 38q7 0 10 5 4-6 10-7m4-15q5 1 7 4 3-4 8-4"
      fill="none"
      stroke="oklch(0.39 0.07 30)"
      strokeLinecap="round"
      strokeWidth="2"
    />
  </svg>
)

export const MembersDemo = () => {
  const t = useTranslations('site.solutions.demos.members')
  const [step, setStep] = useState(0)
  const moment = moments[step]
  return (
    <div className="sm-journey">
      <div className="sm-journey-stage">
        <div aria-label={t('label')} className="sm-journey-path" role="group">
          {moments.map(({ id, Icon }, i) => (
            <button
              aria-pressed={i === step}
              key={id}
              onClick={() => setStep(i)}
              type="button"
            >
              <Icon aria-hidden />
              {t(`moments.${id}.title`)}
              <span>{t(`moments.${id}.time`)}</span>
            </button>
          ))}
        </div>
        <div className="sm-journey-screen">
          <div className="sm-journey-cover">
            <Sunrise />
            <Pet
              className="sm-journey-cat"
              key={moment.pose}
              state={moment.pose}
            />
          </div>
          <div className="sm-journey-body">
            <div aria-live="polite" className="grid">
              {moments.map(({ id }, i) => (
                <div
                  aria-hidden={i !== step}
                  className="sm-journey-message"
                  key={id}
                >
                  <Message id={id} />
                </div>
              ))}
            </div>
            <ActionSwapButton
              className="min-h-11 w-full rounded-full"
              items={moments.map(({ id, Action }) => ({
                id,
                icon: <Action aria-hidden />,
                label: t(`moments.${id}.action`),
              }))}
              onValueChange={(id) =>
                setStep(moments.findIndex((m) => m.id === id))
              }
              type="button"
              value={moment.id}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
