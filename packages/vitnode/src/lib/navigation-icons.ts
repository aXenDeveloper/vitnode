import type { SiteNavigationIconId } from "@vitnode/api/lib/site-navigation";

import { isSiteNavigationIconId } from "@vitnode/api/lib/site-navigation-display";

import { BellIcon } from "@/icons/bell";
import { BookOpenIcon } from "@/icons/book-open";
import { BookmarkIcon } from "@/icons/bookmark";
import { BriefcaseIcon } from "@/icons/briefcase";
import { CalendarIcon } from "@/icons/calendar";
import { CameraIcon } from "@/icons/camera";
import { ChatCircleIcon } from "@/icons/chat-circle";
import { ChatsIcon } from "@/icons/chats";
import { CodeIcon } from "@/icons/code";
import { CompassIcon } from "@/icons/compass";
import { CreditCardIcon } from "@/icons/credit-card";
import { EnvelopeIcon } from "@/icons/envelope";
import { FileTextIcon } from "@/icons/file-text";
import { FlameIcon } from "@/icons/flame";
import { FolderIcon } from "@/icons/folder";
import { GameControllerIcon } from "@/icons/game-controller";
import { GearSixIcon } from "@/icons/gear-six";
import { GiftIcon } from "@/icons/gift";
import { GlobeIcon } from "@/icons/globe";
import { GraduationCapIcon } from "@/icons/graduation-cap";
import { HeartIcon } from "@/icons/heart";
import { HouseIcon } from "@/icons/house";
import { ImageIcon } from "@/icons/image";
import { InfoIcon } from "@/icons/info";
import { LifebuoyIcon } from "@/icons/lifebuoy";
import { LightbulbIcon } from "@/icons/lightbulb";
import { LightningIcon } from "@/icons/lightning";
import { LinkIcon } from "@/icons/link";
import { ListIcon } from "@/icons/list";
import { MagnifyingGlassIcon } from "@/icons/magnifying-glass";
import { MapPinIcon } from "@/icons/map-pin";
import { MegaphoneIcon } from "@/icons/megaphone";
import { MusicNotesIcon } from "@/icons/music-notes";
import { NewspaperIcon } from "@/icons/newspaper";
import { PaletteIcon } from "@/icons/palette";
import { PuzzlePieceIcon } from "@/icons/puzzle-piece";
import { QuestionIcon } from "@/icons/question";
import { RocketIcon } from "@/icons/rocket";
import { RssIcon } from "@/icons/rss";
import { ShieldIcon } from "@/icons/shield";
import { ShoppingBagIcon } from "@/icons/shopping-bag";
import { SparkleIcon } from "@/icons/sparkle";
import { SquaresFourIcon } from "@/icons/squares-four";
import { StarIcon } from "@/icons/star";
import { StorefrontIcon } from "@/icons/storefront";
import { TagIcon } from "@/icons/tag";
import { TrophyIcon } from "@/icons/trophy";
import { UserIcon } from "@/icons/user";
import { UsersIcon } from "@/icons/users";
import { VideoIcon } from "@/icons/video";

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
  code: CodeIcon,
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
  link: LinkIcon,
  list: ListIcon,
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
  rss: RssIcon,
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
