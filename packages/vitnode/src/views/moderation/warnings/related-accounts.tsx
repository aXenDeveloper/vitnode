import { UsersThreeIcon } from "@phosphor-icons/react/ssr";
import { manifest } from "@vitnode/api/manifest";
import React from "react";
import { useFormatter, useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { fetcherClient } from "@/lib/fetcher-client";
import { ModerationDialogCard } from "@/views/moderation/moderation-dialog-card";

import type { ModcpMemberStanding } from "./warnings-api";

interface Decision {
  otherId: number;
  last: string;
  explained: boolean;
}

const review = async (id: number, decision: Decision | null) => {
  const response = await fetcherClient({
    plugin: manifest.id,
    method: "post",
    module: "moderation",
    path: "/members/{id}/related-accounts",
    args: { params: { id }, body: { decision } },
    options: { credentials: "include" },
  });
  if (response.status !== 200) throw new Error("Account review failed");

  return (await response.json()).accounts;
};

export const RelatedAccounts = ({
  standing,
}: {
  standing: ModcpMemberStanding;
}) => {
  const t = useTranslations("core.moderation.related_accounts");
  const format = useFormatter();
  const request = React.useRef(0);
  const [open, setOpen] = React.useState(false);
  const [showReviewed, setShowReviewed] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const [rows, setRows] = React.useState<Awaited<ReturnType<typeof review>>>(
    [],
  );
  const count = rows.filter(row => row.reviewed).length;
  const refresh = async (decision: Decision | null) => {
    const current = ++request.current;
    setPending(true);
    setFailed(false);
    try {
      const result = await review(standing.user.id, decision);
      if (current === request.current) setRows(result);
    } catch {
      if (current === request.current) {
        setRows([]);
        setFailed(true);
      }
    } finally {
      if (current === request.current) setPending(false);
    }
  };

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          setOpen(true);
          void refresh(null);
        }}
      >
        <UsersThreeIcon aria-hidden="true" />
        {t("button")}
      </Button>
      <Dialog
        open={open}
        onOpenChange={next => {
          setOpen(next);
          if (!next) {
            request.current++;
            setRows([]);
            setShowReviewed(false);
          }
        }}
      >
        <DialogContent framed>
          <ModerationDialogCard
            icon={UsersThreeIcon}
            title={t("title", { name: standing.user.name })}
            description={t("hint")}
          >
            <div
              className="flex max-h-[55dvh] flex-col gap-3 overflow-y-auto text-sm"
              aria-busy={pending}
            >
              {failed ? <p role="alert">{t("error")}</p> : null}
              {pending ? <p role="status">{t("loading")}</p> : null}
              {!failed && !pending && rows.length === 0 ? (
                <p>{t("empty")}</p>
              ) : null}
              {count ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setShowReviewed(value => !value)}
                >
                  {showReviewed ? t("hide") : t("show", { count })}
                </Button>
              ) : null}
              {rows.length ? (
                <div>
                  <strong>{standing.user.name}</strong>
                  <ul
                    aria-label={t("signals", { name: standing.user.name })}
                    className="ms-2 border-s ps-4"
                  >
                    {rows
                      .filter(row => showReviewed || !row.reviewed)
                      .map(row => (
                        <li
                          key={row.id}
                          className="relative my-2 space-y-1 rounded-lg border p-3 before:absolute before:-start-4 before:top-5 before:w-4 before:border-t"
                        >
                          <p className="font-medium">
                            {row.name} (#{row.id})
                          </p>
                          {row.browsers > 0 ? (
                            <p>{t("shared", { count: row.browsers })}</p>
                          ) : null}
                          {row.registration ? <p>{t("ip")}</p> : null}
                          <p className="text-muted-foreground">
                            {t("latest")} ·{" "}
                            <time dateTime={row.last}>
                              {format.dateTime(new Date(row.last), {
                                dateStyle: "medium",
                                timeStyle: "short",
                              })}
                            </time>
                          </p>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={pending}
                            onClick={() =>
                              void refresh({
                                otherId: row.id,
                                explained: !row.reviewed,
                                last: row.last,
                              })
                            }
                          >
                            {row.reviewed ? t("restore") : t("dismiss")}
                          </Button>
                        </li>
                      ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </ModerationDialogCard>
        </DialogContent>
      </Dialog>
    </>
  );
};
