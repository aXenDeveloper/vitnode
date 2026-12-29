[![Build the fun part. An open-source app framework for AI agents, with accounts, permissions and an admin panel built in. Kiti launches in a rocket surrounded by eight AI logos.](./apps/demo/public/og-img.png)](https://vitnode.com/)

# VitNode

**Your AI agent has written enough password reset forms.**

VitNode is an open-source, **plugin-first app framework for AI agents**.
Accounts, permissions, search, notifications and an admin panel come built in.
Your first prompt can be “Let students book a guitar lesson.”

You and your agent build the booking system as a plugin. Its pages, API,
database tables and admin screens ship together in one package, built on
**TanStack Start**, **Hono.js** and **PostgreSQL**.

[Quick start](#quick-start) · [See the app](https://vitnode.com/#screens) · [Browse plugins](https://vitnode.com/plugins) · [Read the docs](https://vitnode.com/docs/dev)

## What can I build?

| I want to… | Where to start |
| --- | --- |
| Publish a blog | Install [Blog](https://vitnode.com/docs/dev/plugins/blog) to draft articles, schedule releases and publish in multiple languages. |
| Run a support forum | Install [Forum](https://vitnode.com/docs/dev/plugins/forum) for topics, threaded replies and moderation. Blog and Forum share the same accounts. |
| Let members chat | Install [Chats](https://vitnode.com/docs/dev/plugins/chats) for private messages, groups and one optional site-wide chat. |
| Build a CRM or marketplace | Define contacts or listings in your own plugin. The [Content Engine](https://vitnode.com/docs/content-engine) generates tables, validation, staff APIs and admin forms. |
| Sell a course or download | Connect a payment provider for [one-time checkout](https://vitnode.com/docs/dev/payments/plugin). Your plugin decides what the buyer gets. |
| Add AI to the app | Connect a model for [translations](https://vitnode.com/docs/dev/ai/automatic-translation) or writing tools and [set a spending limit](https://vitnode.com/docs/dev/ai/costs-and-limits). |

## Quick start

Start Docker with Compose installed. You'll need **Node.js** (`^22.22`, `^24.15` or `>=26`).
VitNode 2.0 is in **canary**. Expect changes before the stable release.

Pick one setup below. The commands assume you accept the default project name, `my-vitnode`.
Choose **Single App** and say **yes** to **Turborepo**, **Docker** and installing dependencies.
Blog and Forum are optional.

### Bun

```bash
bun create vitnode-app@canary
```

Choose **Bun** as both the package manager and runtime.

```bash
cd my-vitnode
cp apps/web/.env.example apps/web/.env
bun run docker:dev
bun run dev
```

### npx

```bash
npx create-vitnode-app@canary
```

Choose **npm** as the package manager and **Node.js** as the runtime.

```bash
cd my-vitnode
cp apps/web/.env.example apps/web/.env
npm run docker:dev
npm run dev
```

### pnpm

```bash
pnpm create vitnode-app@canary
```

Choose **pnpm** as the package manager and **Node.js** as the runtime.

```bash
cd my-vitnode
cp apps/web/.env.example apps/web/.env
pnpm run docker:dev
pnpm run dev
```

### Open your app

Docker starts PostgreSQL and Redis. The dev server runs migrations automatically.

1. [Create your first account](http://localhost:3000/register). **The first account becomes the administrator.**
2. [Sign in to AdminCP](http://localhost:3000/admin) with the same credentials. You should see the dashboard.

Already running PostgreSQL? Follow the [manual setup guide](https://vitnode.com/docs/dev/setup).

## Give your agent a guitar lesson

Open your project folder in your editor and paste this prompt into your coding agent.
The generated `AGENTS.md` explains your project’s layout and commands.

```text
Read AGENTS.md and https://vitnode.com/docs/dev/plugins/create.md
Create a plugin named lessons. Let teachers post open time slots in AdminCP.
Show the slots at /lessons and let signed-in students book one.
Reuse VitNode accounts and check permissions on the server.
If two students book the same slot, only one should get it.
Show me how to test that with two accounts.
```

Your agent can find individual guides in [llms.txt](https://vitnode.com/llms.txt).
If you’d rather write the code yourself, [build your first plugin](https://vitnode.com/docs/dev/plugins/create).

## Steal our code

- [Blog’s article definition](./plugins/blog/src/content/post.ts) shows how one file controls drafts, revisions, translations and search.

## Minimum server sizing

For a small, low-traffic site, start with **1 vCPU and 1 GiB RAM** for a
prebuilt single app with external PostgreSQL, or **1 vCPU and 2 GiB** with
PostgreSQL on the same host. Build in CI. A single instance can run without
Redis or Elasticsearch. These estimates assume Bun and light traffic. See [Server sizing](https://vitnode.com/docs/dev/deployments/self-hosted#server-sizing)
for the workload and checks.

[MIT license](./LICENSE.md) · [Self-host VitNode](https://vitnode.com/docs/dev/deployments/self-hosted) · [Contribute](https://vitnode.com/docs/dev/contribution)
