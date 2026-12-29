import type { AdminNavPluginSource } from "@vitnode/core/lib/plugin";

import { ListBulletsIcon, NotePencilIcon } from "@phosphor-icons/react/ssr";

import { blogReport } from "@/analytics";
import { blogCategoryContentType } from "@/content/category";
import { blogCommentContentType } from "@/content/comment";
import { blogPostContentType } from "@/content/post";
import { manifest } from "@/manifest.gen";

/** The post content type, as the sidebar reads it. */
export const blogPostNav = {
  definition: blogPostContentType,
  icon: <NotePencilIcon aria-hidden weight="duotone" />,
};

/** The category content type, likewise. */
export const blogCategoryNav = {
  definition: blogCategoryContentType,
  icon: <ListBulletsIcon aria-hidden />,
};

const analyticsContent = [blogPostContentType, blogCommentContentType];

/**
 * The blog's AdminCP sidebar entries, loaded from `@vitnode/blog/admin/nav`
 * into the app's generated `src/generated/admin-nav.gen.ts`.
 */
export const adminNav = {
  pluginId: manifest.id,
  analytics: {
    contentTypes: analyticsContent,
    reports: [
      { ...blogReport, contentTypes: analyticsContent, icon: blogPostNav.icon },
    ],
  },
  contentTypes: [blogPostNav, blogCategoryNav],
} satisfies AdminNavPluginSource;
