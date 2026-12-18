import type { SiteNavigationIconId } from "@vitnode/api/lib/site-navigation";

import { isSiteNavigationIconId } from "@vitnode/api/lib/site-navigation-display";
import {
  BellIcon,
  BookmarkIcon,
  BookOpenIcon,
  BriefcaseIcon,
  CalendarIcon,
  CameraIcon,
  CircleHelpIcon,
  CodeIcon,
  CompassIcon,
  CreditCardIcon,
  FileTextIcon,
  FlameIcon,
  FolderIcon,
  Gamepad2Icon,
  GiftIcon,
  GlobeIcon,
  GraduationCapIcon,
  HeartIcon,
  HouseIcon,
  ImageIcon,
  InfoIcon,
  LayoutGridIcon,
  LifeBuoyIcon,
  LightbulbIcon,
  LinkIcon,
  ListIcon,
  MailIcon,
  MapPinIcon,
  MegaphoneIcon,
  MessageCircleIcon,
  MessagesSquareIcon,
  MusicIcon,
  NewspaperIcon,
  PaletteIcon,
  PuzzleIcon,
  RocketIcon,
  RssIcon,
  SearchIcon,
  SettingsIcon,
  ShieldIcon,
  ShoppingBagIcon,
  SparklesIcon,
  StarIcon,
  StoreIcon,
  TagIcon,
  TrophyIcon,
  UserIcon,
  UsersIcon,
  VideoIcon,
  ZapIcon,
} from "lucide-react";

import type { NavigationIcon } from "./navigation";

/**
 * The Lucide component of every catalog icon id a saved menu can reference
 * (`SITE_NAVIGATION_ICON_IDS` in `@vitnode/api/lib/site-navigation`). Named
 * imports, so the bundle carries these icons and no others. Universal.
 */
export const NAVIGATION_ICONS: Readonly<
  Record<SiteNavigationIconId, NavigationIcon>
> = {
  bell: BellIcon,
  bookmark: BookmarkIcon,
  "book-open": BookOpenIcon,
  briefcase: BriefcaseIcon,
  calendar: CalendarIcon,
  camera: CameraIcon,
  "circle-help": CircleHelpIcon,
  code: CodeIcon,
  compass: CompassIcon,
  "credit-card": CreditCardIcon,
  "file-text": FileTextIcon,
  flame: FlameIcon,
  folder: FolderIcon,
  gamepad: Gamepad2Icon,
  gift: GiftIcon,
  globe: GlobeIcon,
  "graduation-cap": GraduationCapIcon,
  heart: HeartIcon,
  home: HouseIcon,
  image: ImageIcon,
  info: InfoIcon,
  "layout-grid": LayoutGridIcon,
  "life-buoy": LifeBuoyIcon,
  lightbulb: LightbulbIcon,
  link: LinkIcon,
  list: ListIcon,
  mail: MailIcon,
  "map-pin": MapPinIcon,
  megaphone: MegaphoneIcon,
  "message-circle": MessageCircleIcon,
  "messages-square": MessagesSquareIcon,
  music: MusicIcon,
  newspaper: NewspaperIcon,
  palette: PaletteIcon,
  puzzle: PuzzleIcon,
  rocket: RocketIcon,
  rss: RssIcon,
  search: SearchIcon,
  settings: SettingsIcon,
  shield: ShieldIcon,
  "shopping-bag": ShoppingBagIcon,
  sparkles: SparklesIcon,
  star: StarIcon,
  store: StoreIcon,
  tag: TagIcon,
  trophy: TrophyIcon,
  user: UserIcon,
  users: UsersIcon,
  video: VideoIcon,
  zap: ZapIcon,
};

/** The component of a catalog id; `undefined` (no icon) for a missing or unknown one. */
export const navigationIconOf = (
  id: null | string | undefined,
): NavigationIcon | undefined =>
  isSiteNavigationIconId(id) ? NAVIGATION_ICONS[id] : undefined;

/**
 * The catalog id of a configured icon component, or `null` when it is not
 * one of the catalog's - a custom icon the AdminCP asks to replace when a
 * copy of the configured menu is edited.
 */
export const navigationIconIdOf = (
  icon: NavigationIcon | undefined,
): null | SiteNavigationIconId => {
  if (!icon) return null;
  for (const [id, component] of Object.entries(NAVIGATION_ICONS)) {
    if (component === icon) return id as SiteNavigationIconId;
  }

  return null;
};
