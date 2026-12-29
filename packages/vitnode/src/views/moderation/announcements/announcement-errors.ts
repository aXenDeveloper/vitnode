import { useTranslations } from "use-intl";

const KNOWN = new Set([
  "announcement_archived",
  "announcement_conflict",
  "announcement_expired_needs_end",
  "announcement_not_dismissible",
  "announcement_publish_required",
  "announcement_scope_denied",
  "announcement_unknown_target",
  "invalid_roles",
  "not_found",
]);

/** The translated explanation of an API error code; unknown codes get the generic one. */
export const useAnnouncementErrorMessage = () => {
  const t = useTranslations("core.moderation.announcements.errors");

  return (code: string): string =>
    KNOWN.has(code)
      ? t(
          code as
            | "announcement_archived"
            | "announcement_conflict"
            | "announcement_expired_needs_end"
            | "announcement_not_dismissible"
            | "announcement_publish_required"
            | "announcement_scope_denied"
            | "announcement_unknown_target"
            | "invalid_roles"
            | "not_found",
        )
      : t("unknown");
};
