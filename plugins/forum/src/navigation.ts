import { ChatsIcon } from "@vitnode/core/icons/chats";
import { defineNavItem } from "@vitnode/core/lib/plugin";

export const forumsNavItem = defineNavItem({
  description: "@vitnode/forum.nav.forums_desc",
  href: "/forum",
  icon: ChatsIcon,
  id: "forums",
  title: "@vitnode/forum.nav.forums",
});
