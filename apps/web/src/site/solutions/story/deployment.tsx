import { ArrowUpRightIcon } from '@vitnode/core/icons/arrow-up-right'
import { CloudIcon } from '@vitnode/core/icons/cloud'
import { HardDrivesIcon } from '@vitnode/core/icons/hard-drives'
import { ShippingContainerIcon } from '@vitnode/core/icons/shipping-container'
import { TerminalIcon } from '@vitnode/core/icons/terminal'
import { TriangleIcon } from '@vitnode/core/icons/triangle'
import { useState } from 'react'
import { useTranslations } from 'use-intl'

import './deployment.css'

const targets = [
  {
    id: 'docker',
    name: 'Docker',
    Icon: ShippingContainerIcon,
    app: 'Compose',
    path: 'docker',
  },
  {
    id: 'node',
    name: 'Node.js',
    Icon: HardDrivesIcon,
    app: 'Node.js',
    path: 'self-hosted',
  },
  {
    id: 'bun',
    name: 'Bun',
    Icon: TerminalIcon,
    app: 'Bun',
    path: 'bun',
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare',
    Icon: CloudIcon,
    app: 'Worker',
    path: 'cloud/cloudflare',
  },
  {
    id: 'vercel',
    name: 'Vercel',
    Icon: TriangleIcon,
    app: 'Function',
    path: 'cloud/vercel',
  },
]

const Stack = ({ layers }: { layers: number }) => (
  <g transform="translate(300 136)">
    {Array.from({ length: layers }, (_, i) => (
      <g key={i} transform={`translate(0 ${-i * 22})`}>
        <path d="M-70 0V15L0 47L70 15V0Z" fill="#3657af" />
        <path d="M0 47V29L70 0V15Z" fill="#213779" />
        <path
          d="M-70 0L0 -32L70 0L0 32Z"
          fill={i === layers - 1 ? '#d2e6ff' : '#829fee'}
        />
        <path
          d="M-70 0L0 32L70 0"
          fill="none"
          stroke="#f1fbff"
          strokeOpacity=".78"
          strokeWidth="2"
        />
        <path
          d="M-59 13L-31 26"
          stroke="#20387c"
          strokeLinecap="round"
          strokeWidth="3"
        />
        <circle cx="-16" cy="33" fill="#6fffd9" r="2.75" />
      </g>
    ))}
    <image
      height="56"
      href="/logo_vitnode_icon.svg"
      transform={`translate(-28 ${-22 * (layers - 1) - 18}) scale(1 .65)`}
      width="56"
    />
  </g>
)

const Network = ({ target }: { target: (typeof targets)[number] }) => {
  const t = useTranslations('site.solutions.demos.deployment')
  return (
    <div className="sd-network">
      <svg aria-hidden className="sd-map" fill="none" viewBox="0 0 600 200">
        <g opacity=".12" stroke="#bee6ff">
          {Array.from({ length: 24 }, (_, i) => (
            <path
              d={`M${i * 48 - 540} 0l460 210M${i * 48 - 60} 0l-460 210`}
              key={i}
            />
          ))}
        </g>
        <g strokeLinecap="round">
          {['M88 138l68 -31 71 32', 'M372 138l68 -31 70 32'].map((d) => (
            <g key={d}>
              <path d={d} stroke="#8ab7fe" strokeOpacity=".6" strokeWidth="3" />
              <path
                className="sd-pulse"
                d={d}
                pathLength={1}
                stroke="#96ffe4"
                strokeWidth="5"
              />
            </g>
          ))}
        </g>
        <g transform="translate(88 121)">
          <path d="M-54 15l53 -24 54 24v9L0 49l-54 -25Z" fill="#3c62bb" />
          <path d="M-54 15l53 -24 54 24L0 40Z" fill="#bddaff" />
          <path d="M-15 17l16 -7 16 7 -16 7z" fill="#7092da" />
          <path d="M-5 -3H6V16L0 20L-5 17Z" fill="#5277ca" />
          <path d="M-44 -95L-37 -98L44 -60V4L38 8L-44 -30Z" fill="#e1efff" />
          <path d="M-44 -95L38 -57V8L-44 -30Z" fill="#7397e4" />
          <path d="M-38 -86L32 -53V-3L-38 -36Z" fill="#122d65" />
          <path
            d="M-29 -70l34 16M-29 -60l52 24M-29 -50l38 18"
            stroke="#8fc9ff"
            strokeLinecap="round"
            strokeWidth="4"
          />
          <path
            d="M-29 -50l16 8"
            stroke="#6fffd9"
            strokeLinecap="round"
            strokeWidth="4"
          />
        </g>
        <Stack
          layers={
            target.app === 'Compose'
              ? 4
              : target.app === 'Worker' || target.app === 'Function'
                ? 1
                : 3
          }
        />
        <g transform="translate(510 135)">
          {[0, -28, -56].map((y) => (
            <g key={y} transform={`translate(0 ${y})`}>
              <path d="M-47 -27V0a47 19 0 0 0 94 0v-27Z" fill="#347f95" />
              <path d="M-47 -27V0Q-47 13 -15 18V-14Z" fill="#48b3b0" />
              <path d="M18 -12V17Q47 11 47 0V-27Z" fill="#235c80" />
              <ellipse
                cy="-27"
                fill="#99f4e3"
                rx="47"
                ry="19"
                stroke="#c6fff5"
                strokeWidth="2"
              />
              <ellipse cy="-27" fill="#50bcb9" rx="32" ry="12" />
              <circle cx="7" cy="5" fill="#bafff5" r="3" />
            </g>
          ))}
        </g>
      </svg>
      <div className="sd-captions">
        <span>{t('browser')}</span>
        <span>{target.app}</span>
        <span>Postgres</span>
      </div>
    </div>
  )
}

export const DeploymentDemo = () => {
  const t = useTranslations('site.solutions.demos.deployment')
  const [picked, setPicked] = useState(0)
  const target = targets[picked]

  return (
    <div className="sd-demo">
      <div className="sd-layout">
        <div aria-label={t('label')} className="sd-options" role="group">
          {targets.map(({ name, Icon }, index) => (
            <button
              aria-pressed={picked === index}
              key={name}
              onClick={() => setPicked(index)}
              type="button"
            >
              <Icon aria-hidden className="size-4 shrink-0" />
              {name}
            </button>
          ))}
        </div>
        <Network key={target.name} target={target} />
        <div className="sd-info">
          <div aria-live="polite" className="sd-descriptions">
            {targets.map(({ id, name }, index) => (
              <div aria-hidden={picked !== index} key={name}>
                <strong>{t(`targets.${id}.title`)}</strong>
                <span>{t(`targets.${id}.detail`)}</span>
              </div>
            ))}
          </div>
          <a
            className="underline-offset-4 hover:underline"
            href={`/docs/dev/deployments/${target.path}`}
          >
            <ArrowUpRightIcon aria-hidden className="size-4" />
            {t('guide', { name: target.name })}
          </a>
        </div>
      </div>
    </div>
  )
}
