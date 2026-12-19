import { FlaskIcon } from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import { Badge } from "@/components/ui/badge";

import { unstableChannelLabel, unstableChannelOf } from "./unstable-channel";

/**
 * A flask badge naming the pre-release channel of `version` (`Canary`, `Beta`,
 * `RC`, …); renders nothing for a stable version. Release candidates get a
 * neutral outline, every other channel the warning tone. Reads
 * `admin.global.unstable`: a route's `RouteMessages` replaces the shell's
 * messages, so every route rendering it must list that namespace.
 */
export const UnstableChannelTag = ({ version }: { version: string }) => {
  const t = useTranslations("admin.global.unstable");
  const channel = unstableChannelOf(version);
  if (channel === null) return null;

  const label = unstableChannelLabel(channel);

  return (
    <Badge
      title={t("hint", { channel: label })}
      variant={channel === "rc" ? "outline" : "warning"}
    >
      <FlaskIcon aria-hidden data-icon="inline-start" weight="duotone" />
      {label}
      <span className="sr-only">{t("sr")}</span>
    </Badge>
  );
};
