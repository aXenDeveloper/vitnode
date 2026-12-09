import { defineNavItem } from "@vitnode/core/lib/plugin";
import { ListIcon, NewspaperIcon } from "lucide-react";

export const homeNavItem = defineNavItem({
  description: "newsroom.nav.home_desc",
  href: "/newsroom",
  icon: NewspaperIcon,
  id: "home",
  title: "newsroom.nav.home",
});

export const newsNavItem = defineNavItem({
  description: "newsroom.nav.news_desc",
  href: "/news",
  icon: ListIcon,
  id: "news",
  title: "newsroom.nav.news",
});
