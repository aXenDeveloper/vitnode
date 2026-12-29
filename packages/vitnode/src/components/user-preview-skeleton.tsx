import { cn } from "cn";
import { useTranslations } from "use-intl";

import { useSessionQuery } from "@/tanstack/auth/session-query";

import { Skeleton } from "./ui/skeleton";

/**
 * The user preview card's loading state, row for row the height of the loaded
 * card: the hover card picks its side while this is showing, so a shorter
 * skeleton would leave the loaded card without enough room.
 */
export const UserPreviewSkeleton = ({ compact }: { compact: boolean }) => {
  const t = useTranslations("core.global");
  const { data: session } = useSessionQuery();

  return (
    <div aria-busy="true" className="flex flex-col">
      <span className="sr-only" role="status">
        {t("loading")}
      </span>
      <Skeleton className={cn("rounded-none", compact ? "h-16" : "h-28")} />
      <div
        className={cn(
          "flex flex-col",
          compact ? "gap-2 px-3 pb-3" : "gap-3 px-4 pb-4",
        )}
      >
        <div
          className={cn(
            "flex items-start justify-between gap-3",
            compact ? "-mt-7" : "-mt-9",
          )}
        >
          <Skeleton
            className={cn(
              "ring-popover rounded-full",
              compact ? "size-14 ring-3" : "size-18 ring-4",
            )}
          />
          <Skeleton
            className={cn("w-28", compact ? "mt-9 h-8" : "mt-12 h-10")}
          />
        </div>
        <div className={cn("flex flex-col", compact ? "gap-0.5" : "gap-2")}>
          <Skeleton className="h-6 w-3/5" />
          <Skeleton className="h-4 w-2/3" />
          {compact ? null : <Skeleton className="h-4 w-1/3" />}
        </div>
        <Skeleton className="h-5.75 w-3/5" />
        <div
          aria-hidden
          className={cn("flex gap-1 border-t", compact ? "pt-1" : "pt-2")}
        >
          {["content", "followers", "following", "reputation"].map(key => (
            <div
              className={cn(
                "flex min-w-0 flex-1 flex-col items-center",
                compact ? "gap-1.5 py-1" : "gap-2 py-2",
              )}
              key={key}
            >
              <Skeleton className={compact ? "size-5" : "size-6"} />
              <Skeleton className="h-5 w-7" />
              <Skeleton className="h-3 w-12" />
            </div>
          ))}
        </div>
        {session?.user?.isModerator ? (
          <Skeleton className={cn("rounded-lg", compact ? "h-9" : "h-15")} />
        ) : null}
        <Skeleton className={compact ? "h-8" : "h-10"} />
      </div>
    </div>
  );
};
