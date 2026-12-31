import { cn } from "cn";
import { useTranslations } from "use-intl";

import { Skeleton } from "@/components/ui/skeleton";

import type { AdminDashboardWidgetRows } from "../widgets/types";

const LINE_WIDTHS = ["w-full", "w-11/12", "w-3/4", "w-5/6", "w-2/3"];

export const WidgetContentSkeleton = ({
  rows = 1,
}: {
  rows?: AdminDashboardWidgetRows;
}) => {
  const t = useTranslations("core.global");

  return (
    <div className="flex flex-col gap-3" role="status">
      <span className="sr-only">{t("loading")}</span>

      {Array.from({ length: rows * 2 + 1 }, (_, index) => (
        <Skeleton
          className={cn("h-4", LINE_WIDTHS[index % LINE_WIDTHS.length])}
          // Placeholder lines have no identity or state, only a position.
          // react-doctor-disable-next-line react-doctor/no-array-index-as-key
          key={index}
        />
      ))}
    </div>
  );
};
