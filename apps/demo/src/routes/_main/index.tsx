import type { Messages } from 'use-intl'

import { createFileRoute } from '@tanstack/react-router'
import { intlQueryOptions } from '@vitnode/core/tanstack/i18n'
import { pageHead } from '@vitnode/core/tanstack/metadata'
import { createTranslator } from 'use-intl'

import { demoMessages } from '@/home/config'
import { DemoHome } from '@/home/home'
import { vitNodeConfig } from '@/vitnode.config'

const { locales } = vitNodeConfig.i18n

export const Route = createFileRoute('/_main/')({
  loader: async ({ context: { locale, queryClient } }) => {
    const { messages } = await queryClient.query({
      ...intlQueryOptions({ locale, namespaces: demoMessages }),
      staleTime: 'static',
    })
    const t = createTranslator({
      locale,
      messages: messages as Messages,
      namespace: 'site.demo.meta',
    })

    return {
      description: t('description'),
      imageAlt: t('image_alt'),
      locale,
      socialTitle: t('social_title'),
      title: t('title'),
    }
  },
  head: ({ loaderData }) =>
    pageHead({
      alternates: Object.fromEntries(locales.map(({ code }) => [code, '/'])),
      description: loaderData?.description,
      home: true,
      locale: loaderData?.locale,
      openGraph: {
        image: {
          alt: loaderData?.imageAlt,
          height: 630,
          type: 'image/jpeg',
          url: loaderData?.locale === 'pl' ? '/og-img-pl.jpg' : '/og-img.jpg',
          width: 1200,
        },
        title: loaderData?.socialTitle,
      },
      title: loaderData?.title,
    }),
  component: DemoHome,
})
