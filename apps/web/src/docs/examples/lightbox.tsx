import {
  LightboxGroup,
  LightboxImage,
} from '@vitnode/core/components/ui/lightbox'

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

const SCREENSHOTS = [
  {
    alt: 'The AdminCP dashboard',
    dark: [dashboardDark, dashboardDarkFull],
    light: [dashboardLight, dashboardLightFull],
  },
  {
    alt: 'Creating content in the AdminCP',
    dark: [contentCreateDark, contentCreateDarkFull],
    light: [contentCreateLight, contentCreateLightFull],
  },
  {
    alt: 'Roles in the AdminCP',
    dark: [rolesDark, rolesDarkFull],
    light: [rolesLight, rolesLightFull],
  },
  {
    alt: 'Integrations in the AdminCP',
    dark: [integrationsDark, integrationsDarkFull],
    light: [integrationsLight, integrationsLightFull],
  },
] as const

// One gallery per theme: a hidden picture still joins its group, so mixing
// both themes in one group would show every screenshot twice.
const Gallery = ({
  className,
  theme,
}: {
  className: string
  theme: 'dark' | 'light'
}) => (
  <div className={className}>
    <LightboxGroup label="AdminCP screenshots">
      {SCREENSHOTS.map((screenshot) => {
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

export default function LightboxExample() {
  return (
    <figure className="not-prose flex w-full flex-col gap-2">
      <Gallery className="grid grid-cols-2 gap-2 dark:hidden" theme="light" />
      <Gallery className="hidden grid-cols-2 gap-2 dark:grid" theme="dark" />
      <figcaption className="text-muted-foreground text-center text-sm leading-relaxed">
        Open any screenshot, then swipe or use the arrows to see the rest.
      </figcaption>
    </figure>
  )
}
