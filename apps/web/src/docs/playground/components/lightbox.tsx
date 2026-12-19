import { Label } from '@vitnode/core/components/ui/label'
import {
  LightboxGroup,
  LightboxImage,
} from '@vitnode/core/components/ui/lightbox'
import { Switch } from '@vitnode/core/components/ui/switch'
import { cn } from 'cn'

import contentCreateDark from '@/site/home/assets/admin-content-create-dark-800.webp'
import contentCreateDarkFull from '@/site/home/assets/admin-content-create-dark.webp'
import contentCreateLight from '@/site/home/assets/admin-content-create-light-800.webp'
import contentCreateLightFull from '@/site/home/assets/admin-content-create-light.webp'
import dashboardDark from '@/site/home/assets/admin-dashboard-dark-800.webp'
import dashboardDarkFull from '@/site/home/assets/admin-dashboard-dark.webp'
import dashboardLight from '@/site/home/assets/admin-dashboard-light-800.webp'
import dashboardLightFull from '@/site/home/assets/admin-dashboard-light.webp'
import integrationsDark from '@/site/home/assets/admin-integrations-dark-800.webp'
import integrationsDarkFull from '@/site/home/assets/admin-integrations-dark.webp'
import integrationsLight from '@/site/home/assets/admin-integrations-light-800.webp'
import integrationsLightFull from '@/site/home/assets/admin-integrations-light.webp'
import rolesDark from '@/site/home/assets/admin-roles-dark-800.webp'
import rolesDarkFull from '@/site/home/assets/admin-roles-dark.webp'
import rolesLight from '@/site/home/assets/admin-roles-light-800.webp'
import rolesLightFull from '@/site/home/assets/admin-roles-light.webp'

import { definePlayground, PlaygroundSelect, unlessDefault } from '../shell'

const SCREENSHOTS = [
  {
    alt: 'The AdminCP dashboard',
    dark: [dashboardDark, dashboardDarkFull],
    light: [dashboardLight, dashboardLightFull],
    name: 'dashboard',
  },
  {
    alt: 'Creating content in the AdminCP',
    dark: [contentCreateDark, contentCreateDarkFull],
    light: [contentCreateLight, contentCreateLightFull],
    name: 'contentCreate',
  },
  {
    alt: 'Roles in the AdminCP',
    dark: [rolesDark, rolesDarkFull],
    light: [rolesLight, rolesLightFull],
    name: 'roles',
  },
  {
    alt: 'Integrations in the AdminCP',
    dark: [integrationsDark, integrationsDarkFull],
    light: [integrationsLight, integrationsLightFull],
    name: 'integrations',
  },
] as const

const COUNTS = ['1', '2', '3', '4'] as const

interface Values extends Record<string, unknown> {
  count: (typeof COUNTS)[number]
  footer: boolean
  label: string
}

const DEFAULT_LABEL = 'Image viewer'

const Footer = ({ alt }: { alt: string }) => (
  <p className="text-sm leading-relaxed text-white">{alt}</p>
)

// One gallery per theme: a hidden picture still joins its group, so mixing
// both themes in one group would show every screenshot twice.
const Gallery = ({
  className,
  theme,
  values,
}: {
  className: string
  theme: 'dark' | 'light'
  values: Values
}) => {
  const screenshots = SCREENSHOTS.slice(0, Number(values.count))

  return (
    <div
      className={cn(
        'w-full gap-2',
        screenshots.length > 1 ? 'grid-cols-2' : 'grid-cols-1',
        className,
      )}
    >
      <LightboxGroup
        footer={values.footer ? (item) => <Footer alt={item.alt} /> : undefined}
        label={values.label || undefined}
      >
        {screenshots.map((screenshot) => {
          const [src, zoomSrc] = screenshot[theme]

          return (
            <LightboxImage
              alt={screenshot.alt}
              height={433}
              imageClassName="aspect-video w-full rounded-md border object-cover object-top"
              key={screenshot.alt}
              loading="lazy"
              src={src}
              width={800}
              zoomSrc={zoomSrc}
            />
          )
        })}
      </LightboxGroup>
    </div>
  )
}

export default definePlayground<Values>({
  initial: { count: '4', footer: false, label: 'AdminCP screenshots' },
  controls: {
    children: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <div className="flex items-center gap-2">
          <div className="w-24">
            <PlaygroundSelect
              id={id}
              onChange={(count) => set({ count: count as Values['count'] })}
              options={COUNTS}
              value={values.count}
            />
          </div>
          <span className="text-muted-foreground text-sm">images</span>
        </div>
      ),
    },
    footer: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <div className="flex items-center gap-2">
          <Switch
            checked={values.footer}
            id={id}
            onCheckedChange={(footer) => set({ footer })}
          />
          <Label htmlFor={id}>Show each image&apos;s alt text</Label>
        </div>
      ),
    },
    label: { kind: 'text', placeholder: DEFAULT_LABEL },
  },
  render: (values) => (
    <figure className="flex w-full max-w-xl flex-col gap-2">
      <Gallery className="grid dark:hidden" theme="light" values={values} />
      <Gallery className="hidden dark:grid" theme="dark" values={values} />
      <figcaption className="text-muted-foreground text-center text-sm leading-relaxed">
        Open any screenshot, then swipe or use the arrows to see the rest.
      </figcaption>
    </figure>
  ),
  code: (values) => ({
    name: 'LightboxGroup',
    props: {
      footer: values.footer
        ? { expression: '(item) => <p>{item.alt}</p>' }
        : undefined,
      label: unlessDefault(values.label || DEFAULT_LABEL, DEFAULT_LABEL),
    },
    children: SCREENSHOTS.slice(0, Number(values.count)).map((screenshot) => ({
      name: 'LightboxImage',
      props: {
        alt: screenshot.alt,
        src: { expression: screenshot.name },
        zoomSrc: { expression: `${screenshot.name}Full` },
      },
    })),
  }),
})
