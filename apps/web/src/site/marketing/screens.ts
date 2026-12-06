import adminArticlesDarkSmall from '@/site/home/assets/admin-articles-dark-800.webp'
import adminArticlesDark from '@/site/home/assets/admin-articles-dark.webp'
import adminArticlesLightSmall from '@/site/home/assets/admin-articles-light-800.webp'
import adminArticlesLight from '@/site/home/assets/admin-articles-light.webp'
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
import publicBlogIndexDarkSmall from '@/site/home/assets/public-blog-index-dark-800.webp'
import publicBlogIndexDark from '@/site/home/assets/public-blog-index-dark.webp'
import publicBlogIndexLightSmall from '@/site/home/assets/public-blog-index-light-800.webp'
import publicBlogIndexLight from '@/site/home/assets/public-blog-index-light.webp'
import publicBlogPostDarkSmall from '@/site/home/assets/public-blog-post-dark-800.webp'
import publicBlogPostDark from '@/site/home/assets/public-blog-post-dark.webp'
import publicBlogPostLightSmall from '@/site/home/assets/public-blog-post-light-800.webp'
import publicBlogPostLight from '@/site/home/assets/public-blog-post-light.webp'
import publicForumFeedDarkSmall from '@/site/home/assets/public-forum-feed-dark-800.webp'
import publicForumFeedDark from '@/site/home/assets/public-forum-feed-dark.webp'
import publicForumFeedLightSmall from '@/site/home/assets/public-forum-feed-light-800.webp'
import publicForumFeedLight from '@/site/home/assets/public-forum-feed-light.webp'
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

export interface ScreenImage {
  large: string
  small: string
}

export interface Screen {
  alt: string
  dark: ScreenImage
  light: ScreenImage
  title: string
  url: string
}

export const SCREEN_SIZE = { height: 866, width: 1600 }
export const SCREEN_SMALL_WIDTH = 800

export const SCREENS = {
  adminArticles: {
    alt: 'The AdminCP article list for the blog plugin, with a search field, status and visibility filters, and rows showing authors, draft or published status and dates.',
    dark: { large: adminArticlesDark, small: adminArticlesDarkSmall },
    light: { large: adminArticlesLight, small: adminArticlesLightSmall },
    title: 'Articles',
    url: 'yourcommunity.com/admin/blog/articles',
  },
  adminForums: {
    alt: 'The AdminCP Forums screen: a tree of forums and subforums such as Community, Brewing and Gear, each with a drag handle and its address, and a Create Forum button.',
    dark: { large: adminForumsDark, small: adminForumsDarkSmall },
    light: { large: adminForumsLight, small: adminForumsLightSmall },
    title: 'Forums',
    url: 'yourcommunity.com/admin/forum/forums',
  },
  blogIndex: {
    alt: 'The blog index with a large featured article about cold brew, two smaller article cards and category labels on each cover photo.',
    dark: { large: publicBlogIndexDark, small: publicBlogIndexDarkSmall },
    light: { large: publicBlogIndexLight, small: publicBlogIndexLightSmall },
    title: 'Blog',
    url: 'yourcommunity.com/blog',
  },
  blogPost: {
    alt: 'A blog article titled Cold brew season is coming, with two category labels, the author, the date, a one minute reading time, a cover photo and a table of contents.',
    dark: { large: publicBlogPostDark, small: publicBlogPostDarkSmall },
    light: { large: publicBlogPostLight, small: publicBlogPostLightSmall },
    title: 'Article',
    url: 'yourcommunity.com/blog/article/cold-brew-season',
  },
  contentEditor: {
    alt: 'The Create Article screen generated by the Content Engine, with title, friendly URL and rich text fields that each have a language selector, plus cover image and settings panels.',
    dark: { large: adminContentCreateDark, small: adminContentCreateDarkSmall },
    light: {
      large: adminContentCreateLight,
      small: adminContentCreateLightSmall,
    },
    title: 'Content editor',
    url: 'yourcommunity.com/admin/blog/articles/create',
  },
  dashboard: {
    alt: 'The AdminCP dashboard with a sidebar listing Core, Blog and Example plugin sections, a private notes widget and a send-notification widget.',
    dark: { large: adminDashboardDark, small: adminDashboardDarkSmall },
    light: { large: adminDashboardLight, small: adminDashboardLightSmall },
    title: 'Dashboard',
    url: 'yourcommunity.com/admin',
  },
  forumFeed: {
    alt: 'The forum topic feed sorted by top of the week, with a roasting topic that has photos and 10 points, next to the tree of forums and subforums.',
    dark: { large: publicForumFeedDark, small: publicForumFeedDarkSmall },
    light: { large: publicForumFeedLight, small: publicForumFeedLightSmall },
    title: 'Forum',
    url: 'yourcommunity.com/forum',
  },
  forumPage: {
    alt: 'The Espresso forum with a cover photo, its description, 5 topics and 31 comments, Follow and New topic buttons, and the topic list sorted by hot.',
    dark: { large: publicForumPageDark, small: publicForumPageDarkSmall },
    light: { large: publicForumPageLight, small: publicForumPageLightSmall },
    title: 'Espresso',
    url: 'yourcommunity.com/forum/espresso',
  },
  forumTopic: {
    alt: 'A forum topic page with its title, 8 points, the author, a reply count, a follow button and the first lines of the post.',
    dark: { large: publicForumTopicDark, small: publicForumTopicDarkSmall },
    light: { large: publicForumTopicLight, small: publicForumTopicLightSmall },
    title: 'Topic',
    url: 'yourcommunity.com/forum/topics/iced-filter-coffee',
  },
  integrations: {
    alt: 'The Integrations screen showing status cards for AI, WebSocket, Redis, email, storage, cron jobs, content preview and queue tasks.',
    dark: { large: adminIntegrationsDark, small: adminIntegrationsDarkSmall },
    light: {
      large: adminIntegrationsLight,
      small: adminIntegrationsLightSmall,
    },
    title: 'Integrations',
    url: 'yourcommunity.com/admin/core/system/integrations',
  },
  login: {
    alt: 'The public sign-in page with email and password fields and Discord, Google and Facebook buttons.',
    dark: { large: publicLoginDark, small: publicLoginDarkSmall },
    light: { large: publicLoginLight, small: publicLoginLightSmall },
    title: 'Sign-in page',
    url: 'yourcommunity.com/login',
  },
  profile: {
    alt: 'A member profile with a cover photo, avatar, role, join date and reputation, next to a timeline of recent reactions and comments.',
    dark: { large: publicProfileDark, small: publicProfileDarkSmall },
    light: { large: publicProfileLight, small: publicProfileLightSmall },
    title: 'Member profile',
    url: 'yourcommunity.com/users/jonas-berg',
  },
  roles: {
    alt: 'The Roles screen listing Moderator, Administrator, Member and Guest roles with member counts and update dates.',
    dark: { large: adminRolesDark, small: adminRolesDarkSmall },
    light: { large: adminRolesLight, small: adminRolesLightSmall },
    title: 'Roles',
    url: 'yourcommunity.com/admin/core/users/roles',
  },
  shop: {
    alt: 'The payments demo page with one fixed-price item, a sticker pack for 5 dollars, and a Buy now button that opens the hosted checkout.',
    dark: { large: publicShopDark, small: publicShopDarkSmall },
    light: { large: publicShopLight, small: publicShopLightSmall },
    title: 'Shop',
    url: 'yourcommunity.com/payments-demo',
  },
} satisfies Record<string, Screen>

export type ScreenKey = keyof typeof SCREENS
