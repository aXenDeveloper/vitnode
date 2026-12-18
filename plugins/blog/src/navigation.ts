import { NewspaperIcon } from "@vitnode/core/icons/newspaper";
import { defineNavItem } from "@vitnode/core/lib/plugin";

export const articlesNavItem = defineNavItem({
  description: "@vitnode/blog.nav.articles_desc",
  href: "/blog",
  icon: NewspaperIcon,
  id: "articles",
  title: "@vitnode/blog.nav.articles",
});
