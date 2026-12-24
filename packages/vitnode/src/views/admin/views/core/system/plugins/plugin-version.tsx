import { cn } from "cn";
import { useTranslations } from "use-intl";

import { UnstableChannelTag } from "@/views/admin/views/core/shared/unstable-channel-tag";

export const PluginVersion = ({
  className,
  version,
}: {
  className?: string;
  version: null | string;
}) => {
  const t = useTranslations("admin.system.plugins");

  if (version === null) {
    return (
      <span className={cn("text-muted-foreground", className)}>
        {t("version_unknown")}
      </span>
    );
  }

  return (
    <span
      className={cn("inline-flex flex-wrap items-center gap-1.5", className)}
    >
      <span className="font-mono whitespace-nowrap tabular-nums">
        {version}
      </span>
      <UnstableChannelTag version={version} />
    </span>
  );
};
