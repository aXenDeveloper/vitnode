import type { ContentPublicAttribution } from "@vitnode/api/content/public-attribution";

import { cn } from "cn";
import { useTranslations } from "use-intl";

/**
 * Returns a function that names the author of a record without an account, as
 * plain text for labels and sentences: "Kasia (guest)", "Anonymous author".
 * `null` for a record nobody described, so the caller keeps its own fallback.
 */
export const useAuthorAttributionName = () => {
  const t = useTranslations("core.global.author");

  return (attribution: ContentPublicAttribution | null): null | string => {
    if (!attribution) return null;

    return attribution.type === "guest"
      ? t("guest_name", { name: attribution.name })
      : t(attribution.type);
  };
};

/**
 * Who wrote a record that has no account, where a member's name would be. A
 * guest's name is plain text marked as a guest's: no profile link, no preview,
 * no role color. The mark stays visible when a long name is cut. A record
 * without an attribution reads "Deleted user".
 *
 * @example
 * ```tsx
 * post.author ? (
 *   <UserFormat format link user={post.author} />
 * ) : (
 *   <AuthorAttribution attribution={post.authorAttribution} />
 * );
 * ```
 */
export const AuthorAttribution = ({
  attribution,
  className,
}: {
  attribution: ContentPublicAttribution | null;
  className?: string;
}) => {
  const t = useTranslations("core.global.author");

  if (attribution?.type !== "guest") {
    return (
      <span className={cn("text-muted-foreground font-medium", className)}>
        {t(attribution?.type ?? "deleted")}
      </span>
    );
  }

  return (
    <span
      className={cn(
        "inline-flex max-w-full min-w-0 items-baseline gap-1 font-medium",
        className,
      )}
    >
      <bdi className="min-w-0 truncate" title={attribution.name}>
        {attribution.name}
      </bdi>
      <span className="text-muted-foreground shrink-0 font-normal">
        {t("guest_mark")}
      </span>
    </span>
  );
};
