import { google } from "@ai-sdk/google";
import { DiscordSSOApiPlugin } from "@vitnode/api/adapters/sso/discord";
import { FacebookSSOApiPlugin } from "@vitnode/api/adapters/sso/facebook";
import { GoogleSSOApiPlugin } from "@vitnode/api/adapters/sso/google";
import { LocalStorageAdapter } from "@vitnode/api/adapters/storage/local";
import { coreRelations } from "@vitnode/api/database/relations";
import { VITNODE_LOGO_SVG } from "@vitnode/api/lib/og-image/vitnode-logo";
import { postgresDatabase } from "@vitnode/api/lib/postgres-database";
import { buildApiConfig } from "@vitnode/api/vitnode.config";
import { blogApiPlugin } from "@vitnode/blog/config.api";
import { commerceApiPlugin } from "@vitnode/commerce/config.api";
import { commerceOffers } from "@vitnode/commerce/fulfillment";
import { downloadsCommerceHandler } from "@vitnode/downloads/commerce";
import { downloadsApiPlugin } from "@vitnode/downloads/config.api";
import { ElasticsearchSearchAdapter } from "@vitnode/elasticsearch";
import { forumApiPlugin } from "@vitnode/forum/config.api";
import { marketplaceCommerce } from "@vitnode/marketplace/commerce";
// import { S3StorageAdapter } from "@vitnode/s3";
import { marketplaceApiPlugin } from "@vitnode/marketplace/config.api";
import { marketplaceDownloads } from "@vitnode/marketplace/downloads";
import { NodeCronAdapter } from "@vitnode/node-cron";
import { NodemailerEmailAdapter } from "@vitnode/nodemailer";
import { StripePaymentAdapter } from "@vitnode/stripe";
// import { SupabaseStorageAdapter } from "@vitnode/supabase-storage";
import { config } from "dotenv";

import { i18n } from "./i18n.js";

config({
  quiet: true,
});

export const POSTGRES_URL =
  process.env.POSTGRES_URL ?? "postgresql://root:root@localhost:5432/vitnode";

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
  ai: {
    models: [
      {
        id: "fast",
        name: "Google Gemini 3.5 Flash Lite",
        model: google("gemini-3.5-flash-lite"),
        capabilities: ["text", "image-input", "structured-output", "streaming"],
        pricing: {
          rates: { inputPerMillion: "0.1", outputPerMillion: "0.4" },
        },
      },
      {
        id: "default",
        name: "Claude Sonnet 5",
        model: "anthropic/claude-sonnet-5",
        capabilities: ["text", "image-input", "structured-output", "streaming"],
        pricing: {
          rates: {
            inputPerMillion: "3",
            outputPerMillion: "15",
            cacheReadPerMillion: "0.3",
            cacheWritePerMillion: "3.75",
          },
        },
      },
    ],
    embeddingModels: [
      {
        id: "default",
        name: "OpenAI text-embedding-3-small",
        model: "openai/text-embedding-3-small",
      },
    ],
  },

  i18n,
  // Bun's native Bun.SQL when the API runs on Bun, postgres.js on Node.
  dbProvider: postgresDatabase({
    url: POSTGRES_URL,
    relations: coreRelations,
  }),
  cron: NodeCronAdapter(),
  redis: process.env.REDIS_URL
    ? { url: process.env.REDIS_URL, password: process.env.REDIS_PASSWORD }
    : undefined,
  // Without ELASTICSEARCH_NODE, search runs on Postgres. After switching, the
  // new index is filled by a queued rebuild once cron runs.
  search: process.env.ELASTICSEARCH_NODE
    ? {
        adapter: ElasticsearchSearchAdapter({
          node: process.env.ELASTICSEARCH_NODE,
        }),
      }
    : undefined,
  notifications: {
    push: { enabled: true, subject: "mailto:you@example.com" },
  },
  email: {
    adapter: NodemailerEmailAdapter({
      from: process.env.NODE_MAILER_FROM,
      host: process.env.NODE_MAILER_HOST,
      password: process.env.NODE_MAILER_PASSWORD,
      user: process.env.NODE_MAILER_USER,
    }),
    logo: {
      text: "VitNode Email Test",
      // Served by the web app, not by this one. Stage 17 moved the file from
      // `apps/docs/public` (which answered on 3000) to `apps/web/public`, and
      // `vite dev --port 3000` is where that is reachable.
      src: "http://localhost:3000/logo_vitnode_dark.png",
    },
  },
  storage: {
    // Zero-config: writes to `public/uploads` and serves via Hono static files.
    adapter: LocalStorageAdapter(),
    // Re-encode uploaded images with sharp to shrink them before storing.
    image: {
      quality: 85,
    },
    // adapter: S3StorageAdapter({
    //   bucket: process.env.S3_BUCKET,
    //   region: process.env.S3_REGION,
    //   accessKeyId: process.env.S3_ACCESS_KEY_ID,
    //   secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
    //   endpoint: process.env.S3_ENDPOINT, // Cloudflare R2 endpoint
    //   publicUrl: process.env.S3_PUBLIC_URL,
    // }),
    // adapter: SupabaseStorageAdapter({
    //   url: process.env.SUPABASE_URL,
    //   secretKey: process.env.SUPABASE_SECRET_KEY,
    //   bucket: process.env.SUPABASE_STORAGE_BUCKET,
    // }),
  },

  payments: {
    providers: process.env.STRIPE_SECRET_KEY
      ? [
          StripePaymentAdapter({
            id: "stripe-main",
            connect: process.env.STRIPE_CONNECT === "true",
            secretKey: process.env.STRIPE_SECRET_KEY,
            webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
          }),
        ]
      : [],
  },
  authorization: {
    passkeys: true,
    twoFactor: { requireForAdmins: false },
    ssoAdapters: [
      DiscordSSOApiPlugin({
        clientId: process.env.DISCORD_CLIENT_ID,
        clientSecret: process.env.DISCORD_CLIENT_SECRET,
      }),
      GoogleSSOApiPlugin({
        clientId: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      }),
      FacebookSSOApiPlugin({
        clientId: process.env.FACEBOOK_CLIENT_ID,
        clientSecret: process.env.FACEBOOK_CLIENT_SECRET,
      }),
      // More built-in providers, opt-in: import the factory from
      // `@vitnode/api/adapters/sso/{providerId}`, uncomment its line and
      // set its variables in `.env`. A button without credentials still shows
      // up and fails on click, so only add the ones you configure. Apple,
      // PayPal and TikTok need a public HTTPS `VITNODE_WEB_URL`.
      // See https://vitnode.com/docs/dev/sso
      //
      // AppleSSOApiPlugin({ clientId: process.env.APPLE_CLIENT_ID, teamId: process.env.APPLE_TEAM_ID, keyId: process.env.APPLE_KEY_ID, privateKey: process.env.APPLE_PRIVATE_KEY }),
      // AtlassianSSOApiPlugin({ clientId: process.env.ATLASSIAN_CLIENT_ID, clientSecret: process.env.ATLASSIAN_CLIENT_SECRET }),
      // GitLabSSOApiPlugin({ clientId: process.env.GITLAB_CLIENT_ID, clientSecret: process.env.GITLAB_CLIENT_SECRET }),
      // KickSSOApiPlugin({ clientId: process.env.KICK_CLIENT_ID, clientSecret: process.env.KICK_CLIENT_SECRET }),
      // LinkedInSSOApiPlugin({ clientId: process.env.LINKEDIN_CLIENT_ID, clientSecret: process.env.LINKEDIN_CLIENT_SECRET }),
      // MicrosoftSSOApiPlugin({ clientId: process.env.MICROSOFT_CLIENT_ID, clientSecret: process.env.MICROSOFT_CLIENT_SECRET, tenant: "common" }),
      // PayPalSSOApiPlugin({ clientId: process.env.PAYPAL_CLIENT_ID, clientSecret: process.env.PAYPAL_CLIENT_SECRET, environment: "sandbox" }),
      // RedditSSOApiPlugin({ clientId: process.env.REDDIT_CLIENT_ID, clientSecret: process.env.REDDIT_CLIENT_SECRET, userAgent: process.env.REDDIT_USER_AGENT }),
      // SlackSSOApiPlugin({ clientId: process.env.SLACK_CLIENT_ID, clientSecret: process.env.SLACK_CLIENT_SECRET, teamId: process.env.SLACK_TEAM_ID }),
      // SteamSSOApiPlugin(),
      // TikTokSSOApiPlugin({ clientKey: process.env.TIKTOK_CLIENT_KEY, clientSecret: process.env.TIKTOK_CLIENT_SECRET }),
      // TwitchSSOApiPlugin({ clientId: process.env.TWITCH_CLIENT_ID, clientSecret: process.env.TWITCH_CLIENT_SECRET }),
      // TwitterSSOApiPlugin({ clientId: process.env.TWITTER_CLIENT_ID, clientSecret: process.env.TWITTER_CLIENT_SECRET }),
    ],
  },
  // Bot protection on the routes that declare `withCaptcha` - register, log in,
  // reset password. Also carried over from `apps/docs`, and left commented for a
  // reason worth knowing before uncommenting: unlike the SSO adapters above,
  // this one is *not* inert without its keys. Present-but-unconfigured means
  // every one of those routes posts `secret: undefined` to Cloudflare, gets
  // `success: false` back, and rejects the request - so switching it on without
  // setting both keys locks people out of registration rather than degrading.
  //
  // captcha: {
  //   type: "cloudflare_turnstile",
  //   siteKey: process.env.CLOUDFLARE_TURNSTILE_SITE_KEY,
  //   secretKey: process.env.CLOUDFLARE_TURNSTILE_SECRET_KEY,
  // },
  //
  // And the rate limit `apps/docs` ran with. Sensible in production, and left
  // off here because 20 requests a minute is easy to hit by hand while
  // developing against this API.
  //
  // rateLimiter: {
  //   points: 20, // 20 requests
  //   duration: 60, // per 60 seconds
  // },
  metadata: {
    title: "VitNode API",
    shortTitle: "VitNode",
  },
  ogImage: {
    logo: { svg: VITNODE_LOGO_SVG, wordmark: true },
  },
});
