import { ArrowLeftIcon, ShieldStarIcon } from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { useTranslations } from "use-intl";

import { StepSwap } from "@/components/step-transition";
import { AuthCard, AuthFrame } from "@/views/auth/auth-card";

export const SignInAdminContent = ({
  form,
  mfa,
  passkey,
}: {
  form: React.ReactNode;
  mfa?: React.ReactNode;
  passkey?: React.ReactNode;
}) => {
  const t = useTranslations("core.auth.sign_in.admin");
  const tGlobal = useTranslations("core.global");

  return (
    <AuthFrame standalone>
      <StepSwap
        direction={mfa ? "forward" : "back"}
        step={mfa ? "mfa" : "sign-in"}
      >
        {mfa ?? (
          <AuthCard
            alternatives={passkey}
            description={t("desc")}
            footer={
              <Link
                className="text-primary inline-flex items-center gap-1.5 font-medium underline-offset-4 hover:underline focus-visible:underline pointer-coarse:min-h-11"
                to="/"
              >
                <ArrowLeftIcon
                  aria-hidden
                  className="size-4 rtl:rotate-180"
                  weight="duotone"
                />
                {tGlobal("back_home")}
              </Link>
            }
            form={form}
            icon={ShieldStarIcon}
            title={t("title")}
          />
        )}
      </StepSwap>
    </AuthFrame>
  );
};
