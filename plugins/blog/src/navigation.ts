import { defineNavItem } from "@vitnode/core/lib/plugin";
import { NewspaperIcon } from "lucide-react";

export const articlesNavItem = defineNavItem({
  description: "@vitnode/blog.nav.articles_desc",
  href: "/blog",
  icon: NewspaperIcon,
  id: "articles",
  title: "@vitnode/blog.nav.articles",
});
