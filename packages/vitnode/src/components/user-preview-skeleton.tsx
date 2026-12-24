import { useTranslations } from "use-intl";

import { useSessionQuery } from "@/tanstack/auth/session-query";

import { Skeleton } from "./ui/skeleton";

/**
 * The user preview card's loading state, row for row the height of the loaded
 * card: the hover card picks its side while this is showing, so a shorter
 * skeleton would leave the loaded card without enough room.
 */
export const UserPreviewSkeleton = () => {
  const t = useTranslations("core.global");
  const { data: session } = useSessionQuery();

  return (
    <div aria-busy="true" className="@container flex flex-col">
      <span className="sr-only" role="status">
        {t("loading")}
      </span>
      <Skeleton className="h-28 rounded-none" />
      <div className="flex flex-col gap-3 px-4 pb-4">
        <div className="-mt-9 flex items-start justify-between gap-3">
          <Skeleton className="ring-popover size-18 rounded-full ring-4" />
          <Skeleton className="mt-12 h-8 w-28" />
        </div>
        <div className="flex flex-col gap-2">
          <Skeleton className="h-6 w-3/5" />
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-1/3" />
        </div>
        <Skeleton className="h-5.75 w-3/5" />
        {/* The stats wrap onto a second line in a narrow card. */}
        <Skeleton className="h-11.75 w-4/5 @min-[22rem]:h-5.75" />
        {session?.user?.isModerator ? (
          <Skeleton className="h-15 rounded-lg" />
        ) : null}
        <Skeleton className="h-10" />
      </div>
    </div>
  );
};
