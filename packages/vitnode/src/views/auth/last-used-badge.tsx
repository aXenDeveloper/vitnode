import { useTranslations } from "use-intl";

import { Badge } from "@/components/ui/badge";

/**
 * Marks the sign-in method used last time. Pinned to the top corner of its
 * button like a notification counter, so it takes no room from the label; the
 * ring keeps it apart from a brand-colored button. Render it beside the button,
 * inside a `relative` wrapper: `Button` positions its own content.
 */
export const LastUsedBadge = ({ id }: { id: string }) => {
  const t = useTranslations("core.auth.sign_in");

  return (
    <Badge
      className="ring-card pointer-events-none absolute -end-2 -top-3 ring-2 transition-[opacity,scale] duration-200 ease-out motion-reduce:transition-none starting:scale-95 starting:opacity-0"
      id={id}
    >
      {t("last_used")}
    </Badge>
  );
};
