import { ArrowClockwiseIcon } from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { ErrorContent } from "@/views/error/error-content";

/** The translated 404 page, e.g. the router's `defaultNotFoundComponent`. Needs `core.global` messages. */
export const NotFound = ({ actions }: { actions?: React.ReactNode }) => {
  const t = useTranslations("core.global");

  return (
    <ErrorContent
      actions={actions}
      code={404}
      description={t("errors.404.desc")}
      title={t("errors.404.title")}
    />
  );
};

/** The translated 500 page with a full-page retry and optional footer actions. Needs `core.global` messages. */
export const Error500Page = ({ actions }: { actions?: React.ReactNode }) => {
  const t = useTranslations("core.global");

  return (
    <ErrorContent
      actions={actions}
      code={500}
      description={t("errors.500.desc")}
      primaryAction={
        <Button
          className="w-full max-w-xs text-base"
          onClick={() => window.location.reload()}
          size="lg"
        >
          <ArrowClockwiseIcon aria-hidden weight="duotone" />
          {t("errors.try_again")}
        </Button>
      }
      title={t("errors.500.title")}
    />
  );
};
