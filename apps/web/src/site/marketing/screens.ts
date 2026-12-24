import adminArticlesDarkSmall from '@/site/home/assets/admin-articles-dark-800.webp'
import adminArticlesDark from '@/site/home/assets/admin-articles-dark.webp'
import adminArticlesLightSmall from '@/site/home/assets/admin-articles-light-800.webp'
import adminContentCreateDarkSmall from '@/site/home/assets/admin-content-create-dark-800.webp'
import adminContentCreateDark from '@/site/home/assets/admin-content-create-dark.webp'
import adminContentCreateLightSmall from '@/site/home/assets/admin-content-create-light-800.webp'
import adminContentCreateLight from '@/site/home/assets/admin-content-create-light.webp'
import adminDashboardDarkSmall from '@/site/home/assets/admin-dashboard-dark-800.webp'
import adminDashboardDark from '@/site/home/assets/admin-dashboard-dark.webp'
import adminDashboardLightSmall from '@/site/home/assets/admin-dashboard-light-800.webp'
import adminDashboardLight from '@/site/home/assets/admin-dashboard-light.webp'
import adminForumsDarkSmall from '@/site/home/assets/admin-forums-dark-800.webp'
import adminForumsDark from '@/site/home/assets/admin-forums-dark.webp'
import adminForumsLightSmall from '@/site/home/assets/admin-forums-light-800.webp'
import adminForumsLight from '@/site/home/assets/admin-forums-light.webp'
import adminIntegrationsDarkSmall from '@/site/home/assets/admin-integrations-dark-800.webp'
import adminIntegrationsDark from '@/site/home/assets/admin-integrations-dark.webp'
import adminIntegrationsLightSmall from '@/site/home/assets/admin-integrations-light-800.webp'
import adminIntegrationsLight from '@/site/home/assets/admin-integrations-light.webp'
import adminRolesDarkSmall from '@/site/home/assets/admin-roles-dark-800.webp'
import adminRolesDark from '@/site/home/assets/admin-roles-dark.webp'
import adminRolesLightSmall from '@/site/home/assets/admin-roles-light-800.webp'
import adminRolesLight from '@/site/home/assets/admin-roles-light.webp'
import aiUsageSmall from '@/site/home/assets/ai-window-more-800.webp'
import aiUsage from '@/site/home/assets/ai-window-more.webp'
import aiReviewSmall from '@/site/home/assets/ai-window-review-800.webp'
import aiReview from '@/site/home/assets/ai-window-review.webp'
import aiTranslationSmall from '@/site/home/assets/ai-window-translate-800.webp'
import aiTranslation from '@/site/home/assets/ai-window-translate.webp'
import publicBlogIndexDarkSmall from '@/site/home/assets/public-blog-index-dark-800.webp'
import publicBlogIndexDark from '@/site/home/assets/public-blog-index-dark.webp'
import publicBlogIndexLightSmall from '@/site/home/assets/public-blog-index-light-800.webp'
import publicBlogPostDarkSmall from '@/site/home/assets/public-blog-post-dark-800.webp'
import publicBlogPostDark from '@/site/home/assets/public-blog-post-dark.webp'
import publicBlogPostLightSmall from '@/site/home/assets/public-blog-post-light-800.webp'
import publicBlogPostLight from '@/site/home/assets/public-blog-post-light.webp'
import publicForumFeedDarkSmall from '@/site/home/assets/public-forum-feed-dark-800.webp'
import publicForumFeedDark from '@/site/home/assets/public-forum-feed-dark.webp'
import publicForumFeedLightSmall from '@/site/home/assets/public-forum-feed-light-800.webp'
import publicForumPageDarkSmall from '@/site/home/assets/public-forum-page-dark-800.webp'
import publicForumPageDark from '@/site/home/assets/public-forum-page-dark.webp'
import publicForumPageLightSmall from '@/site/home/assets/public-forum-page-light-800.webp'
import publicForumPageLight from '@/site/home/assets/public-forum-page-light.webp'
import publicForumTopicDarkSmall from '@/site/home/assets/public-forum-topic-dark-800.webp'
import publicForumTopicDark from '@/site/home/assets/public-forum-topic-dark.webp'
import publicForumTopicLightSmall from '@/site/home/assets/public-forum-topic-light-800.webp'
import publicForumTopicLight from '@/site/home/assets/public-forum-topic-light.webp'
import publicLoginDarkSmall from '@/site/home/assets/public-login-dark-800.webp'
import publicLoginDark from '@/site/home/assets/public-login-dark.webp'
import publicLoginLightSmall from '@/site/home/assets/public-login-light-800.webp'
import publicLoginLight from '@/site/home/assets/public-login-light.webp'
import publicProfileDarkSmall from '@/site/home/assets/public-profile-dark-800.webp'
import publicProfileDark from '@/site/home/assets/public-profile-dark.webp'
import publicProfileLightSmall from '@/site/home/assets/public-profile-light-800.webp'
import publicProfileLight from '@/site/home/assets/public-profile-light.webp'
import publicShopDarkSmall from '@/site/home/assets/public-shop-dark-800.webp'
import publicShopDark from '@/site/home/assets/public-shop-dark.webp'
import publicShopLightSmall from '@/site/home/assets/public-shop-light-800.webp'
import publicShopLight from '@/site/home/assets/public-shop-light.webp'

import { SOCIAL_IMAGES } from './social-images'

export { SCREEN_SIZE } from './social-images'

export interface ScreenImage {
  large: string
  small: string
}

/** A capture of the app. Its description is the message `site.screens.<key>`. */
export interface Screen {
  dark: ScreenImage
  light: ScreenImage
  url: string
}

export const SCREEN_SMALL_WIDTH = 800

// The AI walkthrough was captured in the dark theme only.
const darkOnly = (image: ScreenImage, url: string): Screen => ({
  dark: image,
  light: image,
  url,
})

export const SCREENS = {
  aiReview: darkOnly(
    { large: aiReview, small: aiReviewSmall },
    'yourcommunity.com/admin/blog/articles/19/edit',
  ),
  aiTranslation: darkOnly(
    { large: aiTranslation, small: aiTranslationSmall },
    'yourcommunity.com/pl/forum/topics/iced-filter-coffee',
  ),
  aiUsage: darkOnly(
    { large: aiUsage, small: aiUsageSmall },
    'yourcommunity.com/admin/core/ai',
  ),
  adminArticles: {
    dark: { large: adminArticlesDark, small: adminArticlesDarkSmall },
    light: {
      large: SOCIAL_IMAGES.adminArticles,
      small: adminArticlesLightSmall,
    },
    url: 'yourcommunity.com/admin/blog/articles',
  },
  adminForums: {
    dark: { large: adminForumsDark, small: adminForumsDarkSmall },
    light: { large: adminForumsLight, small: adminForumsLightSmall },
    url: 'yourcommunity.com/admin/forum/forums',
  },
  blogIndex: {
    dark: { large: publicBlogIndexDark, small: publicBlogIndexDarkSmall },
    light: { large: SOCIAL_IMAGES.blogIndex, small: publicBlogIndexLightSmall },
    url: 'yourcommunity.com/blog',
  },
  blogPost: {
    dark: { large: publicBlogPostDark, small: publicBlogPostDarkSmall },
    light: { large: publicBlogPostLight, small: publicBlogPostLightSmall },
    url: 'yourcommunity.com/blog/article/cold-brew-season',
  },
  contentEditor: {
    dark: { large: adminContentCreateDark, small: adminContentCreateDarkSmall },
    light: {
      large: adminContentCreateLight,
      small: adminContentCreateLightSmall,
    },
    url: 'yourcommunity.com/admin/blog/articles/create',
  },
  dashboard: {
    dark: { large: adminDashboardDark, small: adminDashboardDarkSmall },
    light: { large: adminDashboardLight, small: adminDashboardLightSmall },
    url: 'yourcommunity.com/admin',
  },
  forumFeed: {
    dark: { large: publicForumFeedDark, small: publicForumFeedDarkSmall },
    light: { large: SOCIAL_IMAGES.forumFeed, small: publicForumFeedLightSmall },
    url: 'yourcommunity.com/forum',
  },
  forumPage: {
    dark: { large: publicForumPageDark, small: publicForumPageDarkSmall },
    light: { large: publicForumPageLight, small: publicForumPageLightSmall },
    url: 'yourcommunity.com/forum/espresso',
  },
  forumTopic: {
    dark: { large: publicForumTopicDark, small: publicForumTopicDarkSmall },
    light: { large: publicForumTopicLight, small: publicForumTopicLightSmall },
    url: 'yourcommunity.com/forum/topics/iced-filter-coffee',
  },
  integrations: {
    dark: { large: adminIntegrationsDark, small: adminIntegrationsDarkSmall },
    light: {
      large: adminIntegrationsLight,
      small: adminIntegrationsLightSmall,
    },
    url: 'yourcommunity.com/admin/core/system/integrations',
  },
  login: {
    dark: { large: publicLoginDark, small: publicLoginDarkSmall },
    light: { large: publicLoginLight, small: publicLoginLightSmall },
    url: 'yourcommunity.com/login',
  },
  profile: {
    dark: { large: publicProfileDark, small: publicProfileDarkSmall },
    light: { large: publicProfileLight, small: publicProfileLightSmall },
    url: 'yourcommunity.com/users/jonas-berg',
  },
  roles: {
    dark: { large: adminRolesDark, small: adminRolesDarkSmall },
    light: { large: adminRolesLight, small: adminRolesLightSmall },
    url: 'yourcommunity.com/admin/core/users/roles',
  },
  shop: {
    dark: { large: publicShopDark, small: publicShopDarkSmall },
    light: { large: publicShopLight, small: publicShopLightSmall },
    url: 'yourcommunity.com/shop',
  },
} satisfies Record<string, Screen>

export type ScreenKey = keyof typeof SCREENS
