import type { SiteNavigationIconId } from "@vitnode/api/lib/site-navigation";

import {
  BellIcon,
  BookmarkIcon,
  BookOpenIcon,
  BriefcaseIcon,
  CalendarIcon,
  CameraIcon,
  ChatCircleIcon,
  ChatsIcon,
  CodeIcon,
  CompassIcon,
  CreditCardIcon,
  EnvelopeIcon,
  FileTextIcon,
  FlameIcon,
  FolderIcon,
  GameControllerIcon,
  GearSixIcon,
  GiftIcon,
  GlobeIcon,
  GraduationCapIcon,
  HeartIcon,
  HouseIcon,
  ImageIcon,
  InfoIcon,
  LifebuoyIcon,
  LightbulbIcon,
  LightningIcon,
  LinkIcon,
  ListIcon,
  MagnifyingGlassIcon,
  MapPinIcon,
  MegaphoneIcon,
  MusicNotesIcon,
  NewspaperIcon,
  PaletteIcon,
  PuzzlePieceIcon,
  QuestionIcon,
  RocketIcon,
  RssIcon,
  ShieldIcon,
  ShoppingBagIcon,
  SparkleIcon,
  SquaresFourIcon,
  StarIcon,
  StorefrontIcon,
  TagIcon,
  TrophyIcon,
  UserIcon,
  UsersIcon,
  VideoIcon,
} from "@phosphor-icons/react/ssr";
import { isSiteNavigationIconId } from "@vitnode/api/lib/site-navigation-display";

import { lineIcon } from "@/lib/line-icon";

import type { NavigationIcon } from "./navigation";

/**
 * The Phosphor component of every catalog icon id a saved menu can reference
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
  "circle-help": QuestionIcon,
  code: lineIcon(CodeIcon),
  compass: CompassIcon,
  "credit-card": CreditCardIcon,
  "file-text": FileTextIcon,
  flame: FlameIcon,
  folder: FolderIcon,
  gamepad: GameControllerIcon,
  gift: GiftIcon,
  globe: GlobeIcon,
  "graduation-cap": GraduationCapIcon,
  heart: HeartIcon,
  home: HouseIcon,
  image: ImageIcon,
  info: InfoIcon,
  "layout-grid": SquaresFourIcon,
  "life-buoy": LifebuoyIcon,
  lightbulb: LightbulbIcon,
  link: lineIcon(LinkIcon),
  list: lineIcon(ListIcon),
  mail: EnvelopeIcon,
  "map-pin": MapPinIcon,
  megaphone: MegaphoneIcon,
  "message-circle": ChatCircleIcon,
  "messages-square": ChatsIcon,
  music: MusicNotesIcon,
  newspaper: NewspaperIcon,
  palette: PaletteIcon,
  puzzle: PuzzlePieceIcon,
  rocket: RocketIcon,
  rss: lineIcon(RssIcon),
  search: MagnifyingGlassIcon,
  settings: GearSixIcon,
  shield: ShieldIcon,
  "shopping-bag": ShoppingBagIcon,
  sparkles: SparkleIcon,
  star: StarIcon,
  store: StorefrontIcon,
  tag: TagIcon,
  trophy: TrophyIcon,
  user: UserIcon,
  users: UsersIcon,
  video: VideoIcon,
  zap: LightningIcon,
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
