import { DesktopIcon, MinusCircleIcon } from "@phosphor-icons/react/ssr";
import { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button } from "@vitnode/core/components/ui/button";
import { SlidingNumber } from "@vitnode/core/components/ui/sliding-number";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { lazy } from "react";
import { useFormatter, useNow } from "use-intl";

import type { Grant } from "../schemas";

import { Editor } from "./editor";
import { plugin, useSave, useText } from "./shared";

const ActivationForm = lazy(async () => import("./activation-form"));

export const LicenseBadge = ({ grant }: { grant: Grant }) => {
  const t = useText();
  const format = useFormatter();
  const now = useNow();
  if (
    !grant.revoked &&
    !grant.refundPending &&
    !grant.active &&
    new Date(grant.useFrom) > now
  )
    return (
      <Badge variant="info">
        {t("scheduled", {
          date: format.dateTime(new Date(grant.useFrom), {
            dateStyle: "medium",
          }),
        })}
      </Badge>
    );
  return (
    <Badge variant={grant.active ? "success" : "secondary"}>
      {t(
        grant.revoked
          ? "revoked"
          : grant.refundPending
            ? "refund_pending"
            : grant.active
              ? "active"
              : "expired",
      )}
    </Badge>
  );
};

export const License = ({ grant }: { grant: Grant }) => {
  const t = useText();
  const save = useSave();
  const format = useFormatter();
  const term = (end: string | null) =>
    end
      ? format.dateTime(new Date(end), { dateStyle: "medium" })
      : t("unlimited");
  const title = t("license", { id: grant.id });
  return (
    <div className="flex min-w-0 flex-col gap-4 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-medium text-balance">{title}</h3>
        <LicenseBadge grant={grant} />
      </div>
      {!grant.revoked && (
        <>
          <dl className="grid gap-3 text-sm leading-relaxed sm:grid-cols-3">
            <div>
              <dt className="text-muted-foreground">{t("use")}</dt>
              <dd>{term(grant.useUntil)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{t("updates")}</dt>
              <dd>{term(grant.updatesUntil)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{t("downloads")}</dt>
              <dd>{term(grant.downloadUntil)}</dd>
            </div>
          </dl>
          {grant.activationLimit > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm font-medium">
                {t("activations")} ·{" "}
                <SlidingNumber value={grant.activations.length} /> /{" "}
                {grant.activationLimit}
              </p>
              {grant.active &&
                grant.activations.length < grant.activationLimit && (
                  <Editor
                    icon={<DesktopIcon aria-hidden weight="duotone" />}
                    subtitle={title}
                    title={t("activate")}
                  >
                    {close => (
                      <ActivationForm close={close} grantId={grant.id} />
                    )}
                  </Editor>
                )}
            </div>
          )}
          {grant.activations.map(installation => (
            <div
              className="flex flex-wrap items-center justify-between gap-3 text-sm"
              key={installation.id}
            >
              <span className="wrap-anywhere">{installation.label}</span>
              <ConfirmActionAlertDialog
                description={t("deactivate_desc")}
                onSubmit={async ({ onClose }) =>
                  await save(
                    fetcher({
                      plugin,
                      module: "catalog",
                      method: "post",
                      path: "/deactivate",
                      args: { body: { activationId: installation.id } },
                    }),
                    t("deactivated"),
                    installation.label,
                    onClose,
                  )
                }
                textSubmit={t("deactivate")}
                title={t("deactivate_title", { name: installation.label })}
              >
                <Button
                  className="h-auto min-h-10 max-w-full whitespace-normal"
                  variant="ghost"
                >
                  <MinusCircleIcon aria-hidden weight="duotone" />
                  {t("deactivate")}
                </Button>
              </ConfirmActionAlertDialog>
            </div>
          ))}
        </>
      )}
    </div>
  );
};
