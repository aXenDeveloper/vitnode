import { TreeStructureIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { Card, CardFooter, CardPanel } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { isAdminRequestError } from "@/views/admin/admin-request";
import { LoadErrorEmpty } from "@/views/error/load-error";

import { contentNounArgs } from "../content/content-labels";

const ContainerListSkeleton = () => (
  <Card aria-hidden>
    <div className="flex items-center gap-3 p-3">
      <Skeleton className="h-9 flex-1" />
      <Skeleton className="h-9 w-28" />
    </div>
    <CardPanel>
      {["w-48", "w-40", "w-56", "w-36"].map((width, index) => (
        <div className="flex h-17 items-center gap-3 px-4" key={width}>
          {index % 2 === 1 ? <span className="w-6 shrink-0" /> : null}
          <Skeleton className="size-9 shrink-0 rounded-md" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className={cn("h-4 max-w-full", width)} />
            <Skeleton className="h-3 w-2/3" />
          </div>
        </div>
      ))}
    </CardPanel>
    <CardFooter>
      <Skeleton className="h-4 w-44" />
    </CardFooter>
  </Card>
);

const ContainerListError = ({
  error,
  onRetry,
  plural,
}: {
  error: unknown;
  onRetry: () => void;
  plural: string;
}) => {
  const t = useTranslations("core.containers.error");
  const forbidden = isAdminRequestError(error) && error.status === 403;

  return (
    <LoadErrorEmpty
      className="border"
      description={t(forbidden ? "forbidden" : "desc")}
      icon={<TreeStructureIcon aria-hidden weight="duotone" />}
      retry={forbidden ? undefined : { label: t("retry"), onClick: onRetry }}
      title={t("title", contentNounArgs(plural))}
    />
  );
};

/** The list, or what stands in for it while it loads, failed or is empty. */
export const ContainerListState = ({
  children,
  createButton,
  error,
  isPending,
  onRetry,
  plural,
  total,
}: {
  children: React.ReactNode;
  createButton: React.ReactNode;
  error: unknown;
  isPending: boolean;
  onRetry: () => void;
  plural: string;
  /** How many containers there are; `undefined` until they are loaded. */
  total: number | undefined;
}) => {
  const t = useTranslations("core.containers");

  if (total === undefined) {
    return isPending ? (
      <ContainerListSkeleton />
    ) : (
      <ContainerListError error={error} onRetry={onRetry} plural={plural} />
    );
  }

  if (total === 0) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon" illustration="files">
            <TreeStructureIcon aria-hidden weight="duotone" />
          </EmptyMedia>
          <EmptyTitle className="text-balance">
            {t("empty.title", contentNounArgs(plural))}
          </EmptyTitle>
          <EmptyDescription className="text-pretty">
            {t("empty.desc")}
          </EmptyDescription>
        </EmptyHeader>
        {createButton ? <EmptyContent>{createButton}</EmptyContent> : null}
      </Empty>
    );
  }

  return <>{children}</>;
};
