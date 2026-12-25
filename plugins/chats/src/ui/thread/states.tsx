import {
  ArrowClockwiseIcon,
  ChatCircleSlashIcon,
  CloudSlashIcon,
} from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@vitnode/core/components/ui/empty";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { cn } from "cn";
import { useTranslations } from "use-intl";

const SKELETON_ROWS = [
  "w-2/5",
  "w-3/5",
  "ms-auto w-1/2",
  "w-1/3",
  "ms-auto w-2/5",
];

/** Bubbles in the shape of a conversation, at the end where messages appear. */
export const ThreadSkeleton = ({ label }: { label?: string }) => (
  <div
    aria-busy
    className="flex min-h-0 flex-1 flex-col justify-end gap-3 overflow-hidden p-4"
    role="status"
  >
    {label && <span className="sr-only">{label}</span>}
    {SKELETON_ROWS.map(width => (
      <Skeleton className={cn("h-9 shrink-0 rounded-2xl", width)} key={width} />
    ))}
  </div>
);

export const ThreadLoadError = ({
  isRetrying,
  onRetry,
}: {
  isRetrying: boolean;
  onRetry: () => void;
}) => {
  const t = useTranslations("@vitnode/chats.thread.load_error");

  return (
    <Empty className="min-h-0" role="alert">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <CloudSlashIcon aria-hidden weight="duotone" />
        </EmptyMedia>
        <EmptyTitle>{t("title")}</EmptyTitle>
        <EmptyDescription>{t("desc")}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button
          isLoading={isRetrying}
          onClick={onRetry}
          size="sm"
          variant="outline"
        >
          <ArrowClockwiseIcon aria-hidden />
          {t("retry")}
        </Button>
      </EmptyContent>
    </Empty>
  );
};

/** The same words whether it was closed, deleted or the viewer was removed. */
export const ThreadGone = () => {
  const t = useTranslations("@vitnode/chats.thread.gone");

  return (
    <Empty className="min-h-0" role="status">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <ChatCircleSlashIcon aria-hidden weight="duotone" />
        </EmptyMedia>
        <EmptyTitle>{t("title")}</EmptyTitle>
        <EmptyDescription>{t("desc")}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
};
