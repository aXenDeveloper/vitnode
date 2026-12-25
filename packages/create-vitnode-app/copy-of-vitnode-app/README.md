<p align="center">
  <br>
  <a href="https://vitnode.com/" target="_blank">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/VitNode/vitnode/canary/assets/logo/vitnode_logo_dark.svg">
      <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/VitNode/vitnode/canary/assets/logo/vitnode_logo_light.svg">
      <img alt="VitNode Logo" src="https://raw.githubusercontent.com/VitNode/vitnode/canary/assets/logo/vitnode_logo_light.svg" width="400">
    </picture>
  </a>
  <br>
  <br>
</p>

# VitNode App

This app uses [VitNode](https://vitnode.com/), a plugin-first app framework for AI coding agents built on TanStack Start, Hono.js and PostgreSQL.

Start with [Blog](https://vitnode.com/docs/dev/plugins/blog) or [Forum](https://vitnode.com/docs/dev/plugins/forum), or [build a plugin](https://vitnode.com/docs/dev/plugins/create) in a Turborepo workspace. Your AI coding agent can read `AGENTS.md` for this project's layout and commands.
{{SKILLS}}
## Getting Started

To get started, run the following commands:

```bash
pnpm i
```

Open {{START_URLS}} with your browser to see the result.

## Development

To start the development server, you need to create a `.env` file from the provided `.env.example` file.

In the `development` environment, you can just copy and paste the content of `.env.example` to `.env`.

### Development server

To start the development server, run the following command:

```bash
pnpm dev
```

Plugin packages run the TypeScript type checker in watch mode. To save memory,
start without it with `VITNODE_DEV_TYPECHECK=0 pnpm dev` (one package:
`vitnode dev --no-typecheck`). Your editor and `pnpm build` still report type
errors. See [Run without the type checker](https://vitnode.com/docs/dev/cli/dev#run-without-the-type-checker).

## Configuration

Two files, and the line between them is one question: may a browser hold this?

| File                           | Holds                                                                                                            |
| :----------------------------- | :--------------------------------------------------------------------------------------------------------------- |
| `src/vitnode.config.ts`        | locales, metadata, theme and enabled plugin ids. Plain data, read by the browser, the server and your Vite build |
| `src/vitnode.server.config.ts` | message loaders. Server only                                                                                     |

Add a language to `i18n.locales` in the shared config; register the files that
translate it in `src/locales/packages.ts` (a package's own translations) or
`src/locales/app.ts` (your rewordings). `pnpm vitnode i18n create de Deutsch`
does all three.

`src/start.ts` is one call to `createVitNodeStart`, which installs CSRF
protection for server functions, canonical locale redirects with the
remembered-locale cookie, and the `private, no-store` directive every rendered
document needs. Add your own request middleware with `requestMiddleware` - it
runs after all of it.

See [Configuration](https://vitnode.com/docs/dev/configuration).

## Upgrade VitNode

In the app that holds `src/vitnode.api.config.ts`, check for a new release:

```bash
pnpm vitnode upgrade check
```

`pnpm vitnode upgrade plan` lists every change first, and nothing is deployed or
migrated for you. See [Upgrade VitNode](https://vitnode.com/docs/dev/updates/upgrade).
