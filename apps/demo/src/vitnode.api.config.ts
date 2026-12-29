import { FakePaymentAdapter } from '@vitnode/api/adapters/payments/fake'
import { coreRelations } from '@vitnode/api/database/relations'
import { VITNODE_LOGO_SVG } from '@vitnode/api/lib/og-image/vitnode-logo'
import { postgresDatabase } from '@vitnode/api/lib/postgres-database'
import { buildApiConfig } from '@vitnode/api/vitnode.config'
import { blogApiPlugin } from '@vitnode/blog/config.api'
import { commerceOffers } from '@vitnode/commerce/fulfillment'
import { downloadsCommerceHandler } from '@vitnode/downloads/commerce'
import { downloadsApiPlugin } from '@vitnode/downloads/config.api'
import { commerceApiPlugin } from '@vitnode/commerce/config.api'
import { forumApiPlugin } from '@vitnode/forum/config.api'
import { marketplaceApiPlugin } from '@vitnode/marketplace/config.api'
import { marketplaceDownloads } from '@vitnode/marketplace/downloads'
import { marketplaceCommerce } from '@vitnode/marketplace/commerce'
import { StripePaymentAdapter } from '@vitnode/stripe'
import { SupabaseStorageAdapter } from '@vitnode/supabase-storage'
import { config } from 'dotenv'

import { contentModules, frontendPlugins } from './generated/api-config.gen'
import { appMessages } from './locales/app'
import { vitNodeConfig } from './vitnode.config'

config({ quiet: true })

export const POSTGRES_URL =
  process.env.POSTGRES_URL ?? 'postgresql://root:root@localhost:5432/vitnode'

/**
 * The API this app serves at `/api/*`, identical in shape to the config
 * `apps/api` builds. Nothing here is TanStack-specific: the Hono application is
 * unchanged, only the runtime that hands it requests is.
 *
 * Left out on purpose, because each one is a deployment decision rather than
 * part of the mount: `email`, `ai`, `cron` and the SSO adapters. Add
 * them exactly as `apps/api/src/vitnode.api.config.ts` does when this app needs
 * them - `buildApiConfig` treats all of them as optional.
 */
export const vitNodeApiConfig = buildApiConfig({
  plugins: [
    blogApiPlugin(),
    commerceApiPlugin(
      [
        downloadsCommerceHandler({
          refundDays: 14,
          maxDownloads: 0,
          activationLimit: 1,
        }),
      ],
      marketplaceCommerce,
    ),
    marketplaceApiPlugin({ downloads: marketplaceDownloads }),
    downloadsApiPlugin({
      commerce: async (c, sources) =>
        commerceOffers(c, sources, marketplaceCommerce),
    }),
    forumApiPlugin(),
  ],
  contentModules,
  frontendPlugins,
  storage: {
    image: { quality: 85 },
    adapter: SupabaseStorageAdapter({
      url: process.env.SUPABASE_URL,
      secretKey: process.env.SUPABASE_SECRET_KEY,
      bucket: process.env.SUPABASE_STORAGE_BUCKET,
    }),
  },
  /**
   * The shared locale list, plus this app's own translations - the same files
   * `vitnode.server.config.ts` registers for the frontend. Each one holds a
   * package's web and email strings together, so the two runtimes read one
   * file and the email half cannot drift from the UI half.
   */
  i18n: { ...vitNodeConfig.i18n, messages: appMessages },
  authorization: {
    passkeys: true,
    twoFactor: { requireForAdmins: false },
  },
  captcha: {
    type: 'cloudflare_turnstile',
    siteKey: process.env.CLOUDFLARE_TURNSTILE_SITE_KEY,
    secretKey: process.env.CLOUDFLARE_TURNSTILE_SECRET_KEY,
  },
  payments: {
    providers: [
      ...(process.env.STRIPE_SECRET_KEY
        ? [
            StripePaymentAdapter({
              id: 'stripe-main',
              connect: process.env.STRIPE_CONNECT === 'true',
              secretKey: process.env.STRIPE_SECRET_KEY,
              webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
            }),
          ]
        : []),
      ...(process.env.NODE_ENV !== 'production' &&
      process.env.PAYMENTS_FAKE_WEBHOOK_SECRET
        ? [
            FakePaymentAdapter({
              id: 'fake-test',
              webhookSecret: process.env.PAYMENTS_FAKE_WEBHOOK_SECRET,
            }),
          ]
        : []),
    ],
  },
  dbProvider: postgresDatabase({ url: POSTGRES_URL, relations: coreRelations }),
  redis: process.env.REDIS_URL
    ? { url: process.env.REDIS_URL, password: process.env.REDIS_PASSWORD }
    : undefined,
  metadata: {
    title: 'VitNode',
    shortTitle: 'VitNode',
    description: vitNodeConfig.metadata.description,
  },
  ogImage: {
    logo: { svg: VITNODE_LOGO_SVG, wordmark: true },
  },
})
