import { useTranslations } from "use-intl";

import { Skeleton } from "./ui/skeleton";

/** The user preview card's loading state, shaped like the loaded card. */
export const UserPreviewSkeleton = () => {
  const t = useTranslations("core.global");

  return (
    <div aria-busy="true" className="flex flex-col">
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
        <Skeleton className="h-5 w-4/5" />
        <Skeleton className="h-9" />
      </div>
    </div>
  );
};
