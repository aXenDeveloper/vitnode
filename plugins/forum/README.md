# (VitNode) Forum

A community forum for VitNode apps: nested forums, topics and threaded comments, built on the Content Engine.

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

- Forums nested up to four levels deep, created and reordered in **AdminCP → Forum → Forums**.
- `/forum`: one sortable feed of topics from every forum the visitor can read. `/forum/:slug` shows one forum and its subforums.
- Threaded comments, with points that add up from reactions.
- Pinned and closed topics, and unread markers for signed-in members.
- Feeds that update live while they are open.
- Per-forum publishing rules (approval, edit time limits) and moderator permissions.

## Install

Add the plugin to an existing VitNode app:

```bash
bun add @vitnode/forum@canary
# pnpm add @vitnode/forum@canary
# npm install @vitnode/forum@canary
```

Enable the API half in `vitnode.api.config.ts`:

```ts
import { forumApiPlugin } from "@vitnode/forum/config.api";

export const vitNodeApiConfig = buildApiConfig({
  plugins: [forumApiPlugin()],
});
```

Enable the web half in `vitnode.config.ts`. It brings the pages, the AdminCP screen and the translations:

```ts
import { forumPlugin } from "@vitnode/forum/config";

export const vitNodeConfig = buildConfig({
  plugins: [forumPlugin()],
});
```

Run the migrations and start the app:

```bash
bun run db:migrate
bun dev
```

Then create your first forums in **AdminCP → Forum → Forums** and open `/forum`.

## Documentation

[Run a community forum](https://vitnode.com/docs/dev/plugins/forum)
