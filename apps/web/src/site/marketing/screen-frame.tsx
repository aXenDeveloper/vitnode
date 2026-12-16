import { LightboxImage } from '@vitnode/core/components/ui/lightbox'
import { cn } from 'cn'

import type { Screen, ScreenImage } from './screens'

import { SCREEN_SIZE, SCREEN_SMALL_WIDTH } from './screens'

const SIZES = '(min-width: 1024px) 1024px, 100vw'

const ScreenImg = ({
  alt,
  className,
  image,
  priority,
  zoom,
}: {
  alt: string
  className: string
  image: ScreenImage
  priority: boolean
  zoom: boolean
}) => {
  const source = {
    alt,
    height: SCREEN_SIZE.height,
    sizes: SIZES,
    src: image.large,
    srcSet: `${image.small} ${SCREEN_SMALL_WIDTH}w, ${image.large} ${SCREEN_SIZE.width}w`,
    width: SCREEN_SIZE.width,
  }
  return zoom ? (
    <LightboxImage
      {...source}
      className={cn('size-full rounded-[inherit]', className)}
      draggable={false}
      imageClassName="size-full rounded-[inherit] object-cover object-top"
      priority={priority}
    />
  ) : (
    <img
      {...source}
      className={cn('size-full object-cover object-top', className)}
      decoding="async"
      fetchPriority={priority ? 'high' : undefined}
      loading={priority ? 'eager' : 'lazy'}
    />
  )
}

/** The three muted dots at the start of a browser window's top bar. */
export const WindowDots = ({ className }: { className?: string }) => (
  <span aria-hidden className={cn('flex shrink-0 gap-1.5', className)}>
    <span className="bg-foreground/15 size-2.5 rounded-full" />
    <span className="bg-foreground/15 size-2.5 rounded-full" />
    <span className="bg-foreground/15 size-2.5 rounded-full" />
  </span>
)

export const ScreenShot = ({
  alt,
  priority = false,
  screen,
  zoom = false,
}: {
  /** The message `site.screens.<key>`, or `""` for a decorative copy. */
  alt: string
  priority?: boolean
  screen: Screen
  zoom?: boolean
}) => (
  <div
    className="w-full"
    style={{ aspectRatio: `${SCREEN_SIZE.width} / ${SCREEN_SIZE.height}` }}
  >
    <ScreenImg
      alt={alt}
      className="block dark:hidden"
      image={screen.light}
      priority={priority}
      zoom={zoom}
    />
    <ScreenImg
      alt={alt}
      className="hidden dark:block"
      image={screen.dark}
      priority={priority}
      zoom={zoom}
    />
  </div>
)
