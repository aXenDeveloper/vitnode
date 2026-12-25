# (VitNode) Chats

Private and group messaging for VitNode apps, plus one optional site-wide chat.

## What you get

- One-to-one conversations and private groups, in a dock that stays open while members browse.
- Message requests, invitations and a "Who can message me" setting for every member.
- One optional global chat, off until an admin turns it on.
- Translation and unread summaries through the site's own AI models, off by default.
- Limits per role in **AdminCP → Core → Members → Roles → Chats**, site settings in **AdminCP → Chats**.

Conversations are private to their members, but they are not end-to-end encrypted: they are stored in the site's database.

## Install

```bash
bun add @vitnode/chats
```

Register both halves, then build and migrate:

```ts
// vitnode.config.ts
import { chatsPlugin } from "@vitnode/chats/config";

// vitnode.api.config.ts
import { chatsApiPlugin } from "@vitnode/chats/config.api";
```

Documentation: https://vitnode.com/docs/dev/plugins/chats
