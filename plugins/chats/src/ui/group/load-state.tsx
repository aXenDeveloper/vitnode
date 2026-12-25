import { ArrowClockwiseIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { useTranslations } from "use-intl";

/** One line about a part that did not load, with a way to try again. */
export const PartError = ({
  isRetrying,
  onRetry,
  text,
}: {
  isRetrying: boolean;
  onRetry: () => void;
  text: string;
}) => {
  const t = useTranslations("@vitnode/chats.group.details");

  return (
    <div className="flex flex-col items-start gap-2 py-2" role="alert">
      <p className="text-sm leading-relaxed text-pretty">{text}</p>
      <Button
        isLoading={isRetrying}
        onClick={onRetry}
        size="sm"
        variant="outline"
      >
        <ArrowClockwiseIcon aria-hidden="true" />
        {t("retry")}
      </Button>
    </div>
  );
};

export const PartEmpty = ({
  description,
  title,
}: {
  description: string;
  title: string;
}) => (
  <div className="flex flex-col gap-1 py-6 text-center">
    <p className="text-sm font-medium">{title}</p>
    <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
      {description}
    </p>
  </div>
);

export const PeopleSkeleton = ({ rows = 4 }: { rows?: number }) => (
  <div aria-hidden="true" className="flex flex-col gap-1">
    {Array.from({ length: rows }, (_, index) => (
      <div className="flex items-center gap-3 py-2" key={index}>
        <Skeleton className="size-9 rounded-full" />
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-3 w-20" />
        </div>
      </div>
    ))}
  </div>
);

/** The button under a paged list, while there is more of it. */
export const LoadMore = ({
  query,
}: {
  query: {
    fetchNextPage: () => Promise<unknown>;
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
  };
}) => {
  const t = useTranslations("@vitnode/chats.group.details");
  if (!query.hasNextPage) return null;

  return (
    <Button
      className="self-center"
      isLoading={query.isFetchingNextPage}
      onClick={() => void query.fetchNextPage()}
      size="sm"
      variant="ghost"
    >
      {t("load_more")}
    </Button>
  );
};
