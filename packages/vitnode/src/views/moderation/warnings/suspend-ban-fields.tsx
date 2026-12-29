import {
  ArrowClockwiseIcon,
  CaretDownIcon,
  ShieldSlashIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import React from "react";
import { useFormatter, useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Skeleton } from "@/components/ui/skeleton";
import { userProfileHref } from "@/components/user-format";

import type { MemberBanCandidates } from "./warnings-api";

import { memberBanCandidatesQueryOptions } from "./warnings-api";

const CandidateRow = ({
  checked,
  children,
  description,
  onCheckedChange,
}: {
  checked: boolean;
  children: React.ReactNode;
  description?: React.ReactNode;
  onCheckedChange: (checked: boolean) => void;
}) => {
  const id = React.useId();

  return (
    <div className="flex items-start gap-3 py-2.5">
      <Checkbox
        checked={checked}
        className="mt-0.5"
        id={id}
        onCheckedChange={value => {
          onCheckedChange(value);
        }}
      />
      <div className="flex min-w-0 flex-col gap-0.5">
        <label
          className="text-foreground text-sm font-medium break-all"
          htmlFor={id}
        >
          {children}
        </label>
        {description ? (
          <div className="text-muted-foreground text-xs leading-relaxed">
            {description}
          </div>
        ) : null}
      </div>
    </div>
  );
};

const IpDescription = ({ ip }: { ip: MemberBanCandidates["ips"][number] }) => {
  const t = useTranslations("core.moderation.suspend.ban");
  const format = useFormatter();
  const parts: { key: string; text: string }[] = [];
  if (ip.registration)
    parts.push({ key: "registration", text: t("registration") });
  if (ip.lastSeen) {
    parts.push({
      key: "last_seen",
      text: t("last_seen", {
        date: format.dateTime(new Date(ip.lastSeen), { dateStyle: "medium" }),
      }),
    });
  }
  parts.push({
    key: "others",
    text: t("other_accounts", { count: ip.otherAccounts }),
  });

  return (
    <span className="flex flex-wrap items-center gap-x-1">
      {parts.map((part, index) => (
        <React.Fragment key={part.key}>
          {index > 0 ? <span aria-hidden="true">·</span> : null}
          <span>{part.text}</span>
        </React.Fragment>
      ))}
      {ip.others.map(person => (
        <a
          className="text-foreground underline-offset-4 hover:underline"
          href={userProfileHref(person.nameCode)}
          key={person.id}
          rel="noreferrer"
          target="_blank"
        >
          {person.name}
        </a>
      ))}
    </span>
  );
};

const CandidatesSkeleton = () => {
  const t = useTranslations("core.moderation.suspend.ban");

  return (
    <div aria-busy="true" className="flex flex-col gap-3 py-2" role="status">
      <span className="sr-only">{t("loading")}</span>
      {[0, 1, 2].map(row => (
        <div className="flex items-start gap-3" key={row}>
          <Skeleton className="size-4 rounded" />
          <div className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3 w-56" />
          </div>
        </div>
      ))}
    </div>
  );
};

/** What "Also ban" adds to the ban list with the suspension. */
export interface SuspendBanSelection {
  email: boolean;
  ips: string[];
}

/**
 * The "Also ban" choices: the member's email and the IPs they were last seen
 * on, each with how many other accounts used it. Loads them only once the
 * section is opened.
 */
export const SuspendBanField = ({
  onChange,
  scopeField,
  userId,
  value,
}: {
  onChange: (value: SuspendBanSelection) => void;
  scopeField: React.ReactNode;
  userId: number;
  value: SuspendBanSelection;
}) => {
  const t = useTranslations("core.moderation.suspend.ban");
  const [open, setOpen] = React.useState(false);
  const candidates = useQuery({
    ...memberBanCandidatesQueryOptions(userId),
    enabled: open,
  });
  const selected = (value.email ? 1 : 0) + value.ips.length;
  const selectedIps = new Set(value.ips);

  return (
    <Collapsible
      className="rounded-lg border"
      onOpenChange={setOpen}
      open={open}
    >
      <CollapsibleTrigger className="group/trigger hover:bg-muted/50 flex w-full items-center gap-3 rounded-lg px-4 py-3 text-start">
        <ShieldSlashIcon
          aria-hidden="true"
          className="text-muted-foreground size-4 shrink-0"
        />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-foreground text-sm font-medium">
            {t("title")}
            {selected > 0 ? (
              <span className="text-muted-foreground font-normal tabular-nums">
                {" · "}
                {t("selected", { count: selected })}
              </span>
            ) : null}
          </span>
          <span className="text-muted-foreground text-xs leading-relaxed text-pretty">
            {t("desc")}
          </span>
        </span>
        <CaretDownIcon
          aria-hidden="true"
          className="text-muted-foreground size-4 shrink-0 transition-transform duration-200 ease-out group-data-panel-open/trigger:rotate-180 motion-reduce:transition-none"
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-4 border-t px-4 pt-2 pb-4">
        {candidates.isPending ? (
          <CandidatesSkeleton />
        ) : candidates.isError ? (
          <div
            className="flex flex-wrap items-center justify-between gap-3 py-2"
            role="alert"
          >
            <p className="text-muted-foreground text-sm leading-relaxed">
              {t("load_error")}
            </p>
            <Button
              isLoading={candidates.isFetching}
              onClick={() => void candidates.refetch()}
              size="sm"
              type="button"
              variant="outline"
            >
              <ArrowClockwiseIcon aria-hidden="true" />
              {t("retry")}
            </Button>
          </div>
        ) : (
          <>
            <div className="flex flex-col divide-y">
              <CandidateRow
                checked={value.email}
                description={t("email")}
                onCheckedChange={checked => {
                  onChange({ ...value, email: checked });
                }}
              >
                {candidates.data.email}
              </CandidateRow>
              {candidates.data.ips.map(ip => (
                <CandidateRow
                  checked={selectedIps.has(ip.ipAddress)}
                  description={<IpDescription ip={ip} />}
                  key={ip.ipAddress}
                  onCheckedChange={checked => {
                    onChange({
                      ...value,
                      ips: checked
                        ? [...value.ips, ip.ipAddress]
                        : value.ips.filter(item => item !== ip.ipAddress),
                    });
                  }}
                >
                  {ip.ipAddress}
                </CandidateRow>
              ))}
              {candidates.data.ips.length === 0 ? (
                <p className="text-muted-foreground py-2.5 text-sm leading-relaxed">
                  {t("ips_empty")}
                </p>
              ) : null}
            </div>
            {scopeField}
          </>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
};
