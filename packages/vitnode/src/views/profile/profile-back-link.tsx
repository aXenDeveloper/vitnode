import { ArrowLeftIcon } from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { useTranslations } from "use-intl";

import { buttonVariants } from "@/components/ui/button";

/** The public profile has no member directory, so its parent is the site home. */
export const ProfileBackLink = () => {
  const t = useTranslations("core.global");

  return (
    <div className="absolute start-3 top-3">
      <Link
        className={buttonVariants({ size: "sm", variant: "secondary" })}
        data-page-transition="back"
        to="/"
      >
        <ArrowLeftIcon aria-hidden className="size-4 rtl:rotate-180" />
        {t("back_home")}
      </Link>
    </div>
  );
};
