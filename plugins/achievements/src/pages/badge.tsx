import {
  ChartBarIcon,
  CrownIcon,
  DiamondIcon,
  HeartIcon,
  MedalIcon,
  RocketIcon,
  StarIcon,
  TrophyIcon,
} from "@phosphor-icons/react/ssr";

import type { BadgeIcon } from "@/contract";

const icons = {
  medal: MedalIcon,
  heart: HeartIcon,
  diamond: DiamondIcon,
  star: StarIcon,
  crown: CrownIcon,
  chart: ChartBarIcon,
  trophy: TrophyIcon,
  rocket: RocketIcon,
};

export const BadgeArtwork = ({
  name,
  size = 24,
}: {
  name: BadgeIcon;
  size?: number;
}) => {
  const Icon = icons[name];
  return <Icon aria-hidden size={size} weight="duotone" />;
};

export const label = (values: Record<string, string>, locale: string) =>
  values[locale] ?? values[locale.split("-")[0] ?? "en"] ?? values.en ?? "";
