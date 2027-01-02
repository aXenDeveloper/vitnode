# Create VitNode App

[VitNode](https://vitnode.com/) is a plugin-first app framework for AI coding
agents built on TanStack Start, Hono.js and PostgreSQL. `create-vitnode-app`
creates an app with project-specific instructions in `AGENTS.md` or scaffolds
a plugin in an existing VitNode workspace.

**AI coding agents:** run `bun create vitnode-app@canary --help` first. It prints
everything needed to build a site. There is nothing more to find in this package.

<p align="center">
  <a href="https://vitnode.com/" target="_blank">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/VitNode/vitnode/canary/assets/logo/vitnode_logo_dark.svg">
      <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/VitNode/vitnode/canary/assets/logo/vitnode_logo_light.svg">
      <img alt="VitNode" src="https://raw.githubusercontent.com/VitNode/vitnode/canary/assets/logo/vitnode_logo_light.svg" width="400">
    </picture>
  </a>
</p>

## Create an app

### Bun

```bash
bun create vitnode-app@canary
```

### pnpm

```bash
pnpm create vitnode-app@canary
```

### npm

```bash
npm create vitnode-app@canary
```

Setup asks which first-party plugins to start with (Blog, Forum); each is
installed from npm, registered in the app's `vitnode.config.ts` and
`vitnode.api.config.ts`, linked in the site header, and shown on the home page.

Choose Turborepo during setup if you will build plugins. It gives your project a
workspace root and a `plugins/*` home.

The app also gets project skills: Markdown guides in `.agents/skills` and
`.claude/skills` that tell a coding agent how to upgrade, debug, migrate and
test this app. `--skills-target agents` or `--skills-target claude` writes one of
the two folders, and `--no-skills` writes neither.
See [Project skills](https://vitnode.com/docs/dev/project-skills).

## Create a plugin

Run this from an existing VitNode workspace, then enter the plugin package name
when prompted:

### Bun

```bash
bun create vitnode-app@canary --plugin
```

### pnpm

```bash
pnpm create vitnode-app@canary --plugin
```

### npm

```bash
npm create vitnode-app@canary -- --plugin
```

The generator creates the package, adds its workspace dependency and registers it
in the app's `vitnode.config.ts` and `vitnode.api.config.ts`. If it reports a
config it couldn't edit, add the plugin there yourself:

```ts
import { myPlugin } from "@acme/my-plugin/config";

plugins: [myPlugin()];
```

## Options

With `--yes`, or without a terminal, setup asks nothing and uses the defaults
below. For example:

```bash
bun create vitnode-app@canary . --yes --title "Golden Crumb" --plugins blog \
  --database-url postgresql://user:password@localhost:5432/crumb --port 4000
```

| Option              | Description                                                            | Default                          |
| ------------------- | ---------------------------------------------------------------------- | -------------------------------- |
| `-y`, `--yes`       | Ask nothing.                                                           | On without a terminal            |
| `--title`           | Site name in the configs, home page and header.                        | From the folder name             |
| `--description`     | Site description for the home page and search engines.                 | "Welcome to ..."                 |
| `--color`           | Brand color as a CSS color such as `"#b45309"`.                        | VitNode's                        |
| `--database-url`    | PostgreSQL connection string, written to `.env`.                       | `POSTGRES_URL` or `DATABASE_URL` |
| `--port`            | Port, written to `.env`.                                               | `3000`                           |
| `--plugins`         | First-party plugins: `blog`, `forum` or both. `--no-plugins` for none. | None                             |
| `--package-manager` | `bun`, `pnpm` or `npm`.                                                | The one that runs setup          |
| `--mode`            | `singleApp`, `apiMonorepo` or `onlyApi`.                               | `singleApp`                      |
| `--deploy`          | `node`, `bun` or `cloudflare` (Single App only).                       | `node`                           |
| `--[no-]monorepo`   | A Turborepo workspace, for plugins and several apps.                   | No                               |
| `--[no-]docker`     | Local Docker services and a production image.                          | No                               |
| `--[no-]oxlint`     | Oxlint and Oxfmt configuration.                                        | No                               |
| `--[no-]git`        | A git repository on `main` with a first commit.                        | Yes                              |
| `--[no-]install`    | Install dependencies and generate the first migration.                 | Yes                              |
| `--plugin`          | Create a VitNode plugin package instead of an app.                     |                                  |

## Linting

With `--oxlint` (or "yes" at the Oxlint & Oxfmt prompt), every app gets an
`oxlint.config.ts` built on `@vitnode/config/oxlint`, an `oxfmt.config.ts` built
on `@vitnode/config/oxfmt`, and these scripts:

```json
{
  "lint": "oxlint --type-aware",
  "lint:fix": "oxlint --type-aware --fix",
  "format": "oxfmt"
}
```

`format` lives at the project root (or the app root outside a monorepo); run
`oxfmt --check` in CI. `--type-aware` runs the TypeScript-powered rules through
`oxlint-tsgolint`, which is installed for you.

Oxfmt is Prettier-compatible, so your code looks the same, just formatted much
faster. There are no Prettier plugins to install: Tailwind class sorting is
built in.

Read the [VitNode documentation](https://vitnode.com/docs/dev) for setup,
plugins, deployment, and AdminCP guides.
