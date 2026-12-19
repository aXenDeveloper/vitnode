import { ArrowLeftIcon, HouseIcon } from "@phosphor-icons/react/ssr";
import { Link, useRouter } from "@tanstack/react-router";
import { useTranslations } from "use-intl";

import { Button, buttonVariants } from "@/components/ui/button";

/** "Go back" and "Back to home" buttons for the `actions` slot of the error pages. */
export const ErrorActions = () => {
  const router = useRouter();
  const t = useTranslations("core.global");

  return (
    <>
      <Button
        className="@lg:text-base"
        onClick={() => {
          router.history.back();
        }}
        size="lg"
        variant="link"
      >
        <ArrowLeftIcon
          aria-hidden="true"
          className="rtl:-scale-x-100"
          weight="duotone"
        />
        {t("go_back")}
      </Button>

      <Link
        className={buttonVariants({
          className: "@lg:text-base",
          size: "lg",
          variant: "link",
        })}
        to="/"
      >
        <HouseIcon aria-hidden="true" weight="duotone" />
        {t("back_home")}
      </Link>
    </>
  );
};
