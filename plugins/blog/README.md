# (VitNode) Blog

A blog for VitNode apps: articles, categories and editorial screens in the AdminCP, and a public `/blog`, built on the Content Engine.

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

## What you get

- Articles and categories, managed in **AdminCP → Blog**.
- Drafts, revisions, previews and a check before you publish.
- Articles in several languages, with translation and AI writing helpers.
- Writing together on the same article.
- `/blog` and article pages with comments, included in site search.

## Install

Add the plugin to an existing VitNode app:

```bash
bun add @vitnode/blog@canary
# pnpm add @vitnode/blog@canary
# npm install @vitnode/blog@canary
```

Enable the API half in `vitnode.api.config.ts`:

```ts
import { blogApiPlugin } from "@vitnode/blog/config.api";

export const vitNodeApiConfig = buildApiConfig({
  plugins: [blogApiPlugin()],
});
```

Enable the web half in `vitnode.config.ts`. It brings the pages, the AdminCP screens and the translations:

```ts
import { blogPlugin } from "@vitnode/blog/config";

export const vitNodeConfig = buildConfig({
  plugins: [blogPlugin()],
});
```

Run the migrations and start the app:

```bash
bun run db:migrate
bun dev
```

Then create a category in **AdminCP → Blog → Categories**, publish an article in **Blog → Articles**, and open `/blog`.

## Documentation

[Install the blog plugin](https://vitnode.com/docs/dev/plugins/blog)
