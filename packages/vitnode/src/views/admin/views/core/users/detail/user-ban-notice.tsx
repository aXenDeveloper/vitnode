import { ShieldSlashIcon } from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { useTranslations } from "use-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

import type { AdminUserDetail } from "./user-query";

/**
 * A banner when the member's email or registration IP matches an active ban
 * entry, so an admin sees why they cannot sign up again or sign in.
 */
export const UserBanNotice = ({
  bans,
}: {
  bans: NonNullable<AdminUserDetail["bans"]>;
}) => {
  const t = useTranslations("admin.user.show.ban_notice");

  return (
    <Alert icon={<ShieldSlashIcon />} variant="warning">
      <AlertTitle>{t("title", { count: bans.length })}</AlertTitle>
      <AlertDescription className="flex flex-col gap-2 leading-relaxed text-pretty">
        <ul className="flex flex-col gap-1">
          {bans.map(ban => (
            <li className="break-all" key={ban.id}>
              <span className="text-foreground font-medium">{ban.value}</span>
              {" · "}
              {t(`scopes.${ban.scope}`)}
            </li>
          ))}
        </ul>
        <Link
          className="text-foreground w-fit font-medium underline-offset-4 hover:underline"
          to="/admin/core/users/bans"
        >
          {t("manage")}
        </Link>
      </AlertDescription>
    </Alert>
  );
};
