import {
  Carousel,
  type CarouselApi,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from '@vitnode/core/components/ui/carousel'
import { Switch } from '@vitnode/core/components/ui/switch'
import { cn } from 'cn'
import React from 'react'

import adminContentCreateDark from '@/site/home/assets/admin-content-create-dark-800.webp'
import adminContentCreateLight from '@/site/home/assets/admin-content-create-light-800.webp'
import adminDashboardDark from '@/site/home/assets/admin-dashboard-dark-800.webp'
import adminDashboardLight from '@/site/home/assets/admin-dashboard-light-800.webp'
import adminIntegrationsDark from '@/site/home/assets/admin-integrations-dark-800.webp'
import adminIntegrationsLight from '@/site/home/assets/admin-integrations-light-800.webp'
import adminRolesDark from '@/site/home/assets/admin-roles-dark-800.webp'
import adminRolesLight from '@/site/home/assets/admin-roles-light-800.webp'
import publicLoginDark from '@/site/home/assets/public-login-dark-800.webp'
import publicLoginLight from '@/site/home/assets/public-login-light-800.webp'

import type { JsxNode } from '../jsx-code'

import { definePlayground, PlaygroundSelect, unlessDefault } from '../shell'

interface Values extends Record<string, unknown> {
  align: 'center' | 'end' | 'start'
  dragFree: boolean
  loop: boolean
  orientation: 'horizontal' | 'vertical'
}

const SLIDES = [
  {
    title: 'Dashboard',
    src: 'dashboard',
    light: adminDashboardLight,
    dark: adminDashboardDark,
  },
  {
    title: 'Content editor',
    src: 'contentEditor',
    light: adminContentCreateLight,
    dark: adminContentCreateDark,
  },
  {
    title: 'Integrations',
    src: 'integrations',
    light: adminIntegrationsLight,
    dark: adminIntegrationsDark,
  },
  {
    title: 'Roles',
    src: 'roles',
    light: adminRolesLight,
    dark: adminRolesDark,
  },
  {
    title: 'Sign in',
    src: 'signIn',
    light: publicLoginLight,
    dark: publicLoginDark,
  },
]

const optsExpression = (values: Values) => {
  const entries = [
    unlessDefault(values.align, 'center') && `align: '${values.align}'`,
    values.loop && 'loop: true',
    values.dragFree && 'dragFree: true',
  ].filter(Boolean)

  return entries.length ? { expression: `{ ${entries.join(', ')} }` } : null
}

const CarouselStage = ({ values }: { values: Values }) => {
  const [api, setApi] = React.useState<CarouselApi>()
  const [current, setCurrent] = React.useState(0)
  const vertical = values.orientation === 'vertical'

  React.useEffect(() => {
    if (!api) return

    const onSelect = () => {
      setCurrent(api.selectedScrollSnap())
    }

    onSelect()
    api.on('select', onSelect)
    api.on('reInit', onSelect)

    return () => {
      api.off('select', onSelect)
      api.off('reInit', onSelect)
    }
  }, [api])

  return (
    <Carousel
      aria-label="VitNode screenshots"
      className="flex w-full max-w-md flex-col gap-4"
      opts={{
        align: values.align,
        dragFree: values.dragFree,
        loop: values.loop,
      }}
      orientation={values.orientation}
      setApi={setApi}
    >
      <CarouselContent className={vertical ? 'aspect-video' : undefined}>
        {SLIDES.map(({ dark, light, title }, index) => (
          <CarouselItem
            aria-label={`${index + 1} of ${SLIDES.length}`}
            key={title}
          >
            <div
              className={cn(
                'bg-muted overflow-hidden rounded-lg border',
                vertical ? 'h-full' : 'aspect-video',
              )}
            >
              <img
                alt={`VitNode ${title} screen`}
                className="size-full object-cover object-top dark:hidden"
                decoding="async"
                loading="lazy"
                src={light}
              />
              <img
                alt={`VitNode ${title} screen`}
                className="hidden size-full object-cover object-top dark:block"
                decoding="async"
                loading="lazy"
                src={dark}
              />
            </div>
          </CarouselItem>
        ))}
      </CarouselContent>

      <div className="flex items-center justify-between gap-4">
        <CarouselPrevious className="static" />
        <div className="flex flex-col items-center gap-1">
          <div className="flex items-center gap-1">
            {SLIDES.map(({ title }, index) => (
              <button
                aria-current={index === current}
                aria-label={`Go to slide ${index + 1}: ${title}`}
                className="focus-visible:ring-ring/50 flex size-6 items-center justify-center rounded-full outline-none focus-visible:ring-3"
                key={title}
                onClick={() => api?.scrollTo(index)}
                type="button"
              >
                <span
                  className={cn(
                    'h-2 rounded-full transition-[width,background-color] motion-reduce:transition-none',
                    index === current
                      ? 'bg-primary w-4'
                      : 'bg-muted-foreground/40 w-2',
                  )}
                />
              </button>
            ))}
          </div>
          <span className="text-muted-foreground text-sm leading-relaxed">
            {SLIDES[current]?.title}
          </span>
        </div>
        <CarouselNext className="static" />
      </div>
    </Carousel>
  )
}

export default definePlayground<Values>({
  initial: {
    align: 'center',
    dragFree: false,
    loop: true,
    orientation: 'horizontal',
  },
  controls: {
    opts: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          {(['loop', 'dragFree'] as const).map((key) => (
            <div className="flex items-center gap-2" key={key}>
              <Switch
                checked={values[key]}
                id={`${id}-${key}`}
                onCheckedChange={(checked) => set({ [key]: checked })}
              />
              <label className="font-mono text-sm" htmlFor={`${id}-${key}`}>
                {key}
              </label>
            </div>
          ))}
          <div className="flex items-center gap-2">
            <label className="font-mono text-sm" htmlFor={`${id}-align`}>
              align
            </label>
            <div className="w-32">
              <PlaygroundSelect
                id={`${id}-align`}
                onChange={(align) => set({ align: align as Values['align'] })}
                options={['start', 'center', 'end']}
                value={values.align}
              />
            </div>
          </div>
        </div>
      ),
    },
    orientation: { kind: 'select' },
  },
  // Embla reads the axis once, so a new orientation starts a fresh carousel.
  render: (values) => (
    <CarouselStage key={values.orientation} values={values} />
  ),
  code: (values) => {
    const vertical = values.orientation === 'vertical'
    const items: JsxNode[] = SLIDES.map(({ src, title }) => ({
      name: 'CarouselItem',
      children: [
        {
          name: 'img',
          props: { alt: title, src: { expression: src } },
        },
      ],
    }))

    return {
      name: 'Carousel',
      props: {
        'aria-label': 'VitNode screenshots',
        orientation: unlessDefault(values.orientation, 'horizontal'),
        opts: optsExpression(values),
      },
      children: [
        {
          name: 'CarouselContent',
          props: { className: vertical ? 'aspect-video' : undefined },
          children: items,
        },
        {
          name: 'div',
          props: { className: 'flex justify-between' },
          children: [
            { name: 'CarouselPrevious', props: { className: 'static' } },
            { name: 'CarouselNext', props: { className: 'static' } },
          ],
        },
      ],
    }
  },
})
