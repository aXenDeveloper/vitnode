import { ArrowsClockwiseIcon, FileXIcon } from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

/** Shown in place of a version's text when it fails to load; retries in place. */
export const LegalLoadError = ({
  className,
  isLoading,
  onRetry,
}: {
  className?: string;
  isLoading: boolean;
  onRetry: () => void;
}) => {
  const t = useTranslations("admin.system.legal.load_error");

  return (
    <Empty className={className} role="alert">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <FileXIcon aria-hidden="true" weight="duotone" />
        </EmptyMedia>
        <EmptyTitle>{t("title")}</EmptyTitle>
        <EmptyDescription>{t("desc")}</EmptyDescription>
      </EmptyHeader>
      <Button
        isLoading={isLoading}
        onClick={onRetry}
        size="sm"
        variant="outline"
      >
        <ArrowsClockwiseIcon aria-hidden="true" />
        {t("retry")}
      </Button>
    </Empty>
  );
};
