# {{TITLE}}

{{DESCRIPTION}}

This app uses [VitNode](https://vitnode.com/), a plugin-first app framework for AI coding agents built on TanStack Start, Hono.js and PostgreSQL.

Start with [Blog](https://vitnode.com/docs/dev/plugins/blog) or [Forum](https://vitnode.com/docs/dev/plugins/forum), or [build a plugin](https://vitnode.com/docs/dev/plugins/create) in a Turborepo workspace. Your AI coding agent can read `AGENTS.md` for this project's layout and commands.
{{SKILLS}}
## Getting Started

To get started, run the following commands:

```bash
pnpm i
```

## Development

The settings are in `.env`, which git ignores: `POSTGRES_URL` (the database), `PORT`, `VITNODE_WEB_URL` (the site's public address) and `CRON_SECRET`. `.env.example` lists them for other machines.

### Development server

To start the development server, run the following command:

```bash
pnpm dev
```

Open {{START_URLS}} with your browser to see the result.

Plugin packages run the TypeScript type checker in watch mode. To save memory,
start without it with `VITNODE_DEV_TYPECHECK=0 pnpm dev` (one package:
`vitnode dev --no-typecheck`). Your editor and `pnpm build` still report type
errors. See [Run without the type checker](https://vitnode.com/docs/dev/cli/dev#run-without-the-type-checker).

## Configuration

Two files, and the line between them is one question: may a browser hold this?

| File                           | Holds                                                                                                            |
| :----------------------------- | :--------------------------------------------------------------------------------------------------------------- |
| `src/vitnode.config.ts`        | locales, metadata, theme and enabled plugins. Plain data, read by the browser, the server and your Vite build    |
| `src/vitnode.server.config.ts` | message loaders, redirects and SEO policy. Server only                                                           |

Add a language to `i18n.locales` in the shared config and register the files that
translate it in `src/locales/app.ts`. `pnpm vitnode i18n create de Deutsch` does
both. Translations that ship with a plugin load on their own.

`src/start.ts` is one call to `createVitNodeStart`, which installs CSRF
protection for server functions, canonical locale redirects with the
remembered-locale cookie, and the `private, no-store` directive every rendered
document needs. Add your own request middleware with `requestMiddleware` - it
runs after all of it.

See [Configuration](https://vitnode.com/docs/dev/configuration).
