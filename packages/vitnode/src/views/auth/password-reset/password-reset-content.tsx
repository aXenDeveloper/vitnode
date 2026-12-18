import { Link } from "@tanstack/react-router";
import { useTranslations } from "use-intl";

import { Button, buttonVariants } from "@/components/ui/button";
import { ArrowLeftIcon } from "@/icons/arrow-left";
import { KeyIcon } from "@/icons/key";

import { AuthCard } from "../auth-card";
import { AUTH_HREF } from "../auth-link";

export const PasswordResetContent = ({
  children,
  description,
  onBack,
  title,
}: {
  children: React.ReactNode;
  description?: React.ReactNode;
  /** Inline steps return to the originating form. Emailed links open on their own. */
  onBack?: () => void;
  title?: string;
}) => {
  const t = useTranslations("core.auth.reset_password");
  const back = (
    <>
      <ArrowLeftIcon aria-hidden className="rtl:rotate-180" />
      {t("back")}
    </>
  );

  return (
    <AuthCard
      description={description}
      footer={
        onBack ? (
          <Button
            onClick={onBack}
            onMouseDown={event => {
              event.preventDefault();
            }}
            size="sm"
            type="button"
            variant="link"
          >
            {back}
          </Button>
        ) : (
          <Link
            className={buttonVariants({ size: "sm", variant: "link" })}
            replace
            to={AUTH_HREF.signIn}
          >
            {back}
          </Link>
        )
      }
      form={children}
      icon={KeyIcon}
      title={title}
    />
  );
};
