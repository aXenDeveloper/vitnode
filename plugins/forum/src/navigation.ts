import { defineNavItem } from "@vitnode/core/lib/plugin";
import { MessagesSquareIcon } from "lucide-react";

export const forumsNavItem = defineNavItem({
  description: "@vitnode/forum.nav.forums_desc",
  href: "/forum",
  icon: MessagesSquareIcon,
  id: "forums",
  title: "@vitnode/forum.nav.forums",
});
