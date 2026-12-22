import { ImageZoom } from '@vitnode/core/components/ui/image-zoom'
import { Switch } from '@vitnode/core/components/ui/switch'

import adminDashboardDark from '@/site/home/assets/admin-dashboard-dark-800.webp'
import adminDashboardDarkFull from '@/site/home/assets/admin-dashboard-dark.webp'
import adminDashboardLight from '@/site/home/assets/admin-dashboard-light-800.webp'
import adminDashboardLightFull from '@/site/home/assets/admin-dashboard-light.webp'
import adminForumsDark from '@/site/home/assets/admin-forums-dark-800.webp'
import adminForumsDarkFull from '@/site/home/assets/admin-forums-dark.webp'
import adminForumsLight from '@/site/home/assets/admin-forums-light-800.webp'
import adminForumsLightFull from '@/site/home/assets/admin-forums-light.webp'
import forumTopicDark from '@/site/home/assets/public-forum-topic-dark-800.webp'
import forumTopicDarkFull from '@/site/home/assets/public-forum-topic-dark.webp'
import forumTopicLight from '@/site/home/assets/public-forum-topic-light-800.webp'
import forumTopicLightFull from '@/site/home/assets/public-forum-topic-light.webp'

import type { JsxNode } from '../jsx-code'

import { definePlayground, PlaygroundSelect } from '../shell'

// Every screenshot is 800×433, with a 1600×866 file for the zoomed view.
const IMAGES = {
  dashboard: {
    alt: 'The VitNode AdminCP dashboard',
    dark: [adminDashboardDark, adminDashboardDarkFull],
    light: [adminDashboardLight, adminDashboardLightFull],
  },
  forumTopic: {
    alt: 'A forum topic with replies',
    dark: [forumTopicDark, forumTopicDarkFull],
    light: [forumTopicLight, forumTopicLightFull],
  },
  forums: {
    alt: 'Forums in the AdminCP',
    dark: [adminForumsDark, adminForumsDarkFull],
    light: [adminForumsLight, adminForumsLightFull],
  },
} as const

type ImageName = keyof typeof IMAGES

const IMAGE_CLASS_NAMES = [
  'w-full rounded-md border',
  'w-full rounded-xl shadow-md',
  'w-full',
] as const

interface Values extends Record<string, unknown> {
  alt: string
  imageClassName: (typeof IMAGE_CLASS_NAMES)[number]
  loading: 'eager' | 'lazy'
  size: boolean
  src: ImageName
  zoomSrc: boolean
}

const THEMES = [
  { className: 'dark:hidden', theme: 'light' },
  { className: 'hidden dark:block', theme: 'dark' },
] as const

export default definePlayground<Values>({
  initial: {
    alt: 'The VitNode AdminCP dashboard',
    imageClassName: 'w-full rounded-md border',
    loading: 'lazy',
    size: true,
    src: 'dashboard',
    zoomSrc: true,
  },
  controls: {
    src: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <PlaygroundSelect
          id={id}
          onChange={(src) => {
            const name = src as ImageName
            set({ alt: IMAGES[name].alt, src: name })
          }}
          options={Object.keys(IMAGES)}
          value={values.src}
        />
      ),
    },
    alt: { kind: 'text' },
    zoomSrc: { kind: 'boolean' },
    imageClassName: { kind: 'select', options: IMAGE_CLASS_NAMES },
    width: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <div className="flex items-center gap-2">
          <Switch
            checked={values.size}
            id={id}
            onCheckedChange={(size) => set({ size })}
          />
          <label className="text-sm" htmlFor={id}>
            Pass the 800 × 433 size
          </label>
        </div>
      ),
    },
    loading: { kind: 'select' },
  },
  stageClassName: '*:w-full *:max-w-xl',
  render: (values) => (
    <figure className="flex flex-col gap-2">
      {THEMES.map(({ className, theme }) => {
        const [src, full] = IMAGES[values.src][theme]
        return (
          <ImageZoom
            alt={values.alt || IMAGES[values.src].alt}
            className={className}
            height={values.size ? 433 : undefined}
            imageClassName={values.imageClassName}
            key={theme}
            loading={values.loading}
            src={src}
            width={values.size ? 800 : undefined}
            zoomSrc={values.zoomSrc ? full : undefined}
          />
        )
      })}
      <figcaption className="text-muted-foreground text-center text-sm leading-relaxed">
        Select the screenshot to take a closer look.
      </figcaption>
    </figure>
  ),
  code: (values) =>
    THEMES.map(({ className, theme }): JsxNode => ({
      name: 'ImageZoom',
      props: {
        alt: values.alt || IMAGES[values.src].alt,
        className,
        height: values.size ? 433 : undefined,
        imageClassName: values.imageClassName,
        loading: values.loading === 'eager' ? undefined : 'lazy',
        src: {
          expression: `${values.src}${theme === 'light' ? 'Light' : 'Dark'}`,
        },
        width: values.size ? 800 : undefined,
        zoomSrc: values.zoomSrc
          ? {
              expression: `${values.src}${theme === 'light' ? 'Light' : 'Dark'}Full`,
            }
          : undefined,
      },
    })),
})
