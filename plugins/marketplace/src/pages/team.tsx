import {
  UserMinusIcon,
  UserPlusIcon,
  PencilSimpleIcon,
} from "@phosphor-icons/react/ssr";
import { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button } from "@vitnode/core/components/ui/button";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { lazy } from "react";

import type { DashboardData, Seller } from "./workspace";

import { Editor } from "./editor";
import { actions, panel, plugin, row, small, useSave, useText } from "./shared";
const TeamForm = lazy(async () => ({
  default: (await import("./seller-forms")).TeamForm,
}));
const Team = ({
  seller,
  members,
}: {
  seller: Seller;
  members: DashboardData["members"];
}) => {
  const t = useText(),
    save = useSave();
  const canEdit = seller.role === "owner" && seller.status === "verified";
  return (
    <section className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{t("team")}</h2>
        {canEdit && (
          <Editor
            icon={<UserPlusIcon aria-hidden weight="duotone" />}
            title={t("add_member")}
            primary
            subtitle={seller.name}
          >
            {close => <TeamForm close={close} seller={seller} />}
          </Editor>
        )}
      </div>
      <ul className={panel}>
        <li className={row}>
          <span>
            {t("member_id")} #{seller.ownerId}
          </span>
          <Badge variant="info">{t("owner")}</Badge>
        </li>
        {members.map(m => (
          <li key={m.userId} className={row}>
            <div className={actions}>
              <strong className="font-semibold wrap-anywhere">{m.name}</strong>
              <span className={small}>#{m.userId}</span>
              <Badge variant="secondary">{t(m.role)}</Badge>
            </div>
            <div className={actions}>
              {canEdit && (
                <Editor
                  title={t("change_role")}
                  icon={<PencilSimpleIcon aria-hidden weight="duotone" />}
                  subtitle={m.name}
                >
                  {close => (
                    <TeamForm close={close} member={m} seller={seller} />
                  )}
                </Editor>
              )}
              <ConfirmActionAlertDialog
                title={t("remove_title", { name: m.name })}
                description={t("remove_desc", { name: seller.name })}
                textSubmit={t("remove")}
                onSubmit={async ({ onClose }) =>
                  await save(
                    fetcher({
                      plugin,
                      module: "market",
                      method: "post",
                      path: "/member",
                      args: {
                        body: {
                          sellerId: seller.id,
                          userId: m.userId,
                          role: "remove",
                        },
                      },
                    }),
                    t("removed"),
                    m.name,
                    onClose,
                  )
                }
              >
                <Button variant="outline">
                  <UserMinusIcon aria-hidden weight="duotone" />
                  {t("remove")}
                </Button>
              </ConfirmActionAlertDialog>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
};
export default Team;
