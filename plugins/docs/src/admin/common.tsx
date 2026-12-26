import {
  ArrowClockwiseIcon,
  GitBranchIcon,
  PencilSimpleIcon,
  StackIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react/ssr";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@vitnode/core/components/ui/empty";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { useTranslations } from "use-intl";
import { docsOptions } from "virtual:vitnode-docs";

import type { TreeRow } from "./tree";

import { DocsFailure } from "./queries";

export const pageUrl = (path: string) =>
  docsOptions.baseUrl + (path ? "/" + path : "");

export const repoUrl = (file: string) => {
  const repo = docsOptions.repository;
  if (!repo || !repo.url.startsWith("https://")) return;
  const path = [repo.branch, repo.path, file]
    .join("/")
    .split("/")
    .filter(Boolean);
  return (
    repo.url.replace(/\/$/, "") +
    "/blob/" +
    path.map(encodeURIComponent).join("/")
  );
};

export const Source = ({ value }: { value: TreeRow["source"] }) => {
  const t = useTranslations("@vitnode/docs.admin");
  const Icon =
    value === "admin"
      ? PencilSimpleIcon
      : value === "mixed"
        ? StackIcon
        : GitBranchIcon;
  return (
    <Badge variant={value === "admin" ? "info" : "secondary"}>
      <Icon aria-hidden weight="duotone" />
      {t(`source.${value}`)}
    </Badge>
  );
};

export const Status = ({ value }: { value: TreeRow["status"] }) => {
  const t = useTranslations("@vitnode/docs.admin");
  return (
    <Badge
      variant={
        value === "published" || value === "deployed" ? "success" : "secondary"
      }
    >
      {t(`status.${value}`)}
    </Badge>
  );
};

export const Loading = () => (
  <div aria-busy="true" className="flex flex-col gap-3">
    <Skeleton className="h-10 w-48" />
    <Skeleton className="h-80 w-full" />
  </div>
);

export const Failed = ({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) => {
  const t = useTranslations("@vitnode/docs.admin");
  const denied = error instanceof DocsFailure && error.message === "denied";
  return (
    <Empty role="alert">
      <EmptyHeader>
        <WarningCircleIcon aria-hidden className="size-8" weight="duotone" />
        <EmptyTitle>{t("load_error.title")}</EmptyTitle>
        <EmptyDescription>
          {t(denied ? "errors.denied" : "load_error.desc")}
        </EmptyDescription>
      </EmptyHeader>
      {denied ? null : (
        <Button onClick={retry}>
          <ArrowClockwiseIcon aria-hidden />
          {t("retry")}
        </Button>
      )}
    </Empty>
  );
};
