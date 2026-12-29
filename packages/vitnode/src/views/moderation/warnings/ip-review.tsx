import { GlobeIcon } from "@phosphor-icons/react/ssr";
import { manifest } from "@vitnode/api/manifest";
import React from "react";
import { useFormatter, useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { fetcherClient } from "@/lib/fetcher-client";
import { ModerationDialogCard } from "@/views/moderation/moderation-dialog-card";

import type { ModcpMemberStanding } from "./warnings-api";

const loadIps = async (id: number, reveal: boolean) => {
  const response = await fetcherClient({
    plugin: manifest.id,
    method: "post",
    module: "moderation",
    path: "/members/{id}/ip-review",
    args: { params: { id }, body: { reveal } },
    options: { credentials: "include" },
  });
  if (response.status !== 200) throw new Error("IP review failed");

  return (await response.json()).entries;
};

export const IpReview = ({ standing }: { standing: ModcpMemberStanding }) => {
  const t = useTranslations("core.moderation.ip_review");
  const format = useFormatter();
  const request = React.useRef(0);
  const [open, setOpen] = React.useState(false);
  const [reveal, setReveal] = React.useState(false);
  const [filter, setFilter] = React.useState("");
  const [failed, setFailed] = React.useState(false);
  const [entries, setEntries] = React.useState<Awaited<
    ReturnType<typeof loadIps>
  > | null>(null);
  const read = async (full: boolean) => {
    const current = ++request.current;
    setReveal(full);
    setFilter("");
    setFailed(false);
    setEntries(null);
    try {
      const rows = await loadIps(standing.user.id, full);
      if (current === request.current) setEntries(rows);
    } catch {
      if (current === request.current) setFailed(true);
    }
  };

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          setOpen(true);
          void read(false);
        }}
      >
        <GlobeIcon aria-hidden="true" />
        {t("button")}
      </Button>
      <Dialog
        open={open}
        onOpenChange={next => {
          setOpen(next);
          if (!next) {
            request.current++;
            setEntries(null);
            setFilter("");
            setReveal(false);
          }
        }}
      >
        <DialogContent framed>
          <ModerationDialogCard
            icon={GlobeIcon}
            title={t("title", { name: standing.user.name })}
            description={t("hint")}
          >
            <div className="flex max-h-[55dvh] flex-col gap-3 overflow-y-auto text-sm">
              {failed ? (
                <p role="alert">{t("error")}</p>
              ) : entries === null ? (
                <p role="status">{t("loading")}</p>
              ) : entries.length === 0 ? (
                <p>{t("empty")}</p>
              ) : (
                <>
                  {standing.permissions.revealIps ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void read(!reveal)}
                    >
                      {reveal ? t("mask") : t("reveal")}
                    </Button>
                  ) : null}
                  <Input
                    aria-label={t("filter")}
                    placeholder={t("filter")}
                    value={filter}
                    onChange={event => setFilter(event.target.value)}
                  />
                  {entries
                    .filter(row =>
                      row.address.includes(filter.trim().toLowerCase()),
                    )
                    .map((row, index) => (
                      <section
                        className="rounded-lg border p-3"
                        key={row.at + String(index)}
                      >
                        <div className="text-muted-foreground flex flex-wrap justify-between gap-1">
                          <span>
                            {row.registration ? t("signup") : t("session")}
                          </span>
                          <time dateTime={row.at}>
                            {format.dateTime(new Date(row.at), {
                              dateStyle: "medium",
                              timeStyle: "short",
                            })}
                          </time>
                        </div>
                        <p className="my-1 font-mono break-all">
                          {row.address}
                        </p>
                        {row.network ? <p>{row.network}</p> : null}
                        <p className="text-muted-foreground">
                          {row.members.length ? t("other") : t("none")}
                        </p>
                        <ul>
                          {row.members.map(member => (
                            <li key={member.id}>
                              {member.name} (#{member.id})
                            </li>
                          ))}
                        </ul>
                      </section>
                    ))}
                </>
              )}
            </div>
          </ModerationDialogCard>
        </DialogContent>
      </Dialog>
    </>
  );
};
