import { ArrowLeftIcon, WarningCircleIcon } from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { useTranslations } from "use-intl";

import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

import type { SSOProvider } from "../providers";

import { AuthCard, AuthCardHeading } from "../../auth-card";
import { AUTH_HREF } from "../../auth-link";
import { SsoProviderMark } from "../../settings/sso/sso-provider-badge";

export const SsoPending = ({ provider }: { provider: SSOProvider }) => {
  const t = useTranslations("core.auth.sso.connection");

  return (
    <AuthCard
      form={
        <div
          className="flex flex-col items-center gap-3 text-center"
          role="status"
        >
          <SsoProviderMark heading provider={provider} />
          <h1 className="text-lg font-semibold text-balance wrap-anywhere">
            {t("pending", { provider: provider.name })}
          </h1>
          <Skeleton className="h-1 w-32" />
        </div>
      }
    />
  );
};

export const SsoNotice = ({
  actions,
  description,
  signInHref = AUTH_HREF.signIn,
  title,
}: {
  actions?: React.ReactNode;
  description: React.ReactNode;
  signInHref?: string;
  title: React.ReactNode;
}) => {
  const t = useTranslations("core.auth.sso.email_completion");

  return (
    <AuthCard
      footer={
        actions ? (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {actions}
          </div>
        ) : (
          <Link
            className={buttonVariants({ size: "sm", variant: "link" })}
            replace
            to={signInHref}
          >
            <ArrowLeftIcon
              aria-hidden
              className="rtl:rotate-180"
              weight="duotone"
            />
            {t("start_again")}
          </Link>
        )
      }
      form={
        <div className="flex flex-col items-center gap-3" role="alert">
          <AuthCardHeading
            description={description}
            icon={WarningCircleIcon}
            title={title}
          />
        </div>
      }
    />
  );
};
