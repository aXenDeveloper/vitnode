import {
  CaretDownIcon,
  PackageIcon,
  WarningIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { DateFormat } from "@/components/date-format";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardDescription,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

import type { PluginRow } from "./plugin-rows";
import type { PluginTone } from "./plugin-tone";

import { PluginIcon } from "./plugin-icon";
import { PLUGIN_TONE_STYLE } from "./plugin-tone";
import {
  ExternalLink,
  PluginUpdateStatus,
  safeHttpsHref,
  SecurityUpdates,
  type VersionSides,
} from "./plugin-update-status";
import { PluginVersion } from "./plugin-version";

const StatusBadge = ({ tone }: { tone: PluginTone }) => {
  const t = useTranslations("admin.system.plugins.badge");
  const { className, icon: Icon } = PLUGIN_TONE_STYLE[tone];

  return (
    <Badge className={cn("gap-1", className)} variant="secondary">
      <Icon aria-hidden data-icon="inline-start" weight="duotone" />
      {t(tone)}
    </Badge>
  );
};

const RowIcon = ({ row }: { row: PluginRow }) =>
  row.kind === "core" ? (
    <span
      aria-hidden="true"
      className="bg-muted text-muted-foreground flex size-10 shrink-0 items-center justify-center rounded-lg"
    >
      <PackageIcon aria-hidden className="size-5" weight="duotone" />
    </span>
  ) : (
    <PluginIcon icon={row.icon} />
  );

const versionSidesOf = (row: PluginRow): VersionSides => {
  if (!row.versionMismatch || row.registrations === null) return {};

  const sides: VersionSides = {};
  const { api, frontend } = row.registrations;
  if (api?.version) sides[api.version] = [...(sides[api.version] ?? []), "api"];
  if (frontend?.version) {
    sides[frontend.version] = [...(sides[frontend.version] ?? []), "frontend"];
  }

  return sides;
};

const hostOf = (url: string): string => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

const Muted = ({ children }: { children: React.ReactNode }) => (
  <span className="text-muted-foreground">{children}</span>
);

const Facts = ({ className, row }: { className?: string; row: PluginRow }) => {
  const t = useTranslations("admin.system.plugins");
  const update = row.update;
  const website = safeHttpsHref(row.author?.url ?? null);
  const facts: { label: string; value: React.ReactNode }[] = [
    { label: t("facts.author"), value: row.author?.name ?? <Muted>—</Muted> },
    {
      label: t("facts.website"),
      value:
        website === null ? (
          <Muted>—</Muted>
        ) : (
          <ExternalLink href={website}>{hostOf(website)}</ExternalLink>
        ),
    },
    {
      label: t("facts.license"),
      value: row.license ?? <Muted>{t("facts.not_specified")}</Muted>,
    },
  ];

  if (update?.sourceUrl) {
    const channel = update.result?.channel;
    facts.push(
      {
        label: t("facts.channel"),
        value: channel ? t(`updates.channel.${channel}`) : <Muted>—</Muted>,
      },
      {
        label: t("facts.last_check"),
        value:
          update.lastSuccessAt === null ? (
            <Muted>{t("facts.never")}</Muted>
          ) : (
            <DateFormat date={update.lastSuccessAt} />
          ),
      },
      {
        label: t("facts.source"),
        value: (
          <span className="font-mono text-xs break-all">
            {hostOf(update.sourceUrl)}
          </span>
        ),
      },
    );
  } else if (update !== undefined) {
    facts.push({
      label: t("facts.source"),
      value: <Muted>{t("facts.none")}</Muted>,
    });
  }

  return (
    <dl
      className={cn(
        "grid grid-cols-1 gap-x-8 gap-y-4 @xl/plugin:grid-cols-2 @3xl/plugin:grid-cols-3",
        className,
      )}
    >
      {facts.map(fact => (
        <div className="flex min-w-0 flex-col gap-1" key={fact.label}>
          <dt className="text-muted-foreground text-xs">{fact.label}</dt>
          <dd className="min-w-0 text-sm break-words">{fact.value}</dd>
        </div>
      ))}
    </dl>
  );
};

const Requirements = ({ row }: { row: PluginRow }) => {
  const t = useTranslations("admin.system.plugins");
  if (!row.registrations) return null;

  return (
    <div className="flex flex-col gap-3 text-sm">
      {(["api", "frontend"] as const).map(side => {
        const registration = row.registrations?.[side];
        if (!registration) return null;

        return (
          <section className="space-y-1.5" key={side}>
            <h4 className="font-medium">
              {t("requirements.title", { side: t(`updates.side.${side}`) })}
            </h4>
            {registration.checks?.length ? (
              <ul className="space-y-1.5">
                {registration.checks.map(check => (
                  <li
                    className="flex flex-wrap items-baseline gap-x-2 gap-y-1"
                    key={check.id}
                  >
                    <code className="text-xs break-all">
                      {check.id} {check.range ?? "?"}
                    </code>
                    <span
                      className={cn(
                        "text-pretty",
                        check.status === "missing" ||
                          check.status === "incompatible"
                          ? "text-warn"
                          : "text-muted-foreground",
                      )}
                    >
                      {t(`requirements.${check.status}`, {
                        version: check.installed ?? "—",
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <Muted>{t("requirements.undeclared")}</Muted>
            )}
          </section>
        );
      })}
    </div>
  );
};

const Panel = ({
  coreVersion,
  enabled,
  row,
}: {
  coreVersion: string;
  enabled: boolean;
  row: PluginRow;
}) => {
  const t = useTranslations("admin.system.plugins");
  const { api, frontend } = row.registrations ?? { api: null, frontend: null };
  const mismatch =
    row.versionMismatch && api?.version && frontend?.version
      ? { api: api.version, frontend: frontend.version }
      : null;
  const showSecurity = (row.update?.result?.securityUpdates.length ?? 0) > 0;
  const showStatus =
    row.update !== undefined &&
    (!enabled || row.update.state !== "unavailable");
  const hasStatus = mismatch !== null || showSecurity || showStatus;

  return (
    <div className="bg-muted/50 ring-foreground/5 flex flex-col gap-5 rounded-lg p-5 ring-1">
      {hasStatus ? (
        <div className="flex flex-col gap-3">
          {mismatch === null ? null : (
            <p className="text-warn flex items-start gap-1.5 text-sm leading-relaxed text-pretty">
              <WarningIcon
                aria-hidden
                className="mt-0.5 size-4 shrink-0"
                weight="duotone"
              />
              {t("mismatch", mismatch)}
            </p>
          )}
          <SecurityUpdates sides={versionSidesOf(row)} update={row.update} />
          {showStatus ? (
            <PluginUpdateStatus
              coreVersion={coreVersion}
              enabled={enabled}
              update={row.update}
            />
          ) : null}
        </div>
      ) : null}
      <Requirements row={row} />
      <Facts
        className={hasStatus ? "border-border border-t pt-5" : undefined}
        row={row}
      />
    </div>
  );
};

const PluginListRow = ({
  coreVersion,
  enabled,
  row,
}: {
  coreVersion: string;
  enabled: boolean;
  row: PluginRow;
}) => {
  const t = useTranslations("admin.system.plugins");

  return (
    <Collapsible
      className="has-[[data-slot=collapsible-trigger]:hover]:bg-muted/40 @container/plugin transition-[background-color] duration-150 ease-out motion-reduce:transition-none"
      defaultOpen={
        row.tone === "security" ||
        row.tone === "error" ||
        [row.registrations?.api, row.registrations?.frontend].some(
          registration =>
            registration?.checks?.some(
              check =>
                check.status === "incompatible" || check.status === "missing",
            ),
        )
      }
      render={<li />}
    >
      <CollapsibleTrigger className="group/trigger focus-visible:ring-ring/50 relative flex w-full cursor-pointer flex-col gap-3 p-4 text-start outline-none focus-visible:ring-3 focus-visible:ring-inset @xl/plugin:flex-row @xl/plugin:items-start">
        <span className="flex min-w-0 flex-1 items-start gap-3 pe-7 @xl/plugin:pe-0">
          <RowIcon row={row} />
          <span className="flex min-w-0 flex-1 flex-col gap-1.5">
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-pretty">{row.title}</span>
                {row.kind === "core" ? (
                  <Badge variant="outline">{t("core.badge")}</Badge>
                ) : null}
              </span>
              {row.kind === "plugin" && row.title !== row.id ? (
                <span className="text-muted-foreground font-mono text-xs break-all">
                  {row.id}
                </span>
              ) : null}
            </span>
            {row.description === null ? null : (
              <span className="text-muted-foreground max-w-prose text-sm leading-relaxed text-pretty">
                {row.description}
              </span>
            )}
          </span>
        </span>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5 ps-13 @xl/plugin:flex-col @xl/plugin:flex-nowrap @xl/plugin:items-end @xl/plugin:gap-1.5 @xl/plugin:ps-0">
          <PluginVersion className="text-sm" version={row.version} />
          {row.tone === null ? null : <StatusBadge tone={row.tone} />}
        </span>
        <CaretDownIcon
          aria-hidden
          className="text-muted-foreground absolute end-4 top-7 size-4 shrink-0 transition-transform duration-200 ease-out group-data-panel-open/trigger:rotate-180 motion-reduce:transition-none @xl/plugin:static @xl/plugin:mt-3"
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-200 ease-out data-ending-style:h-0 data-starting-style:h-0 motion-reduce:transition-none">
        <div className="px-4 pb-5 @xl/plugin:ps-17 @xl/plugin:pe-11">
          <Panel coreVersion={coreVersion} enabled={enabled} row={row} />
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
};

export const PluginList = ({
  coreVersion,
  enabled,
  rows,
}: {
  coreVersion: string;
  enabled: boolean;
  rows: PluginRow[];
}) => {
  const t = useTranslations("admin.system.plugins.installed");

  return (
    <Card
      aria-labelledby="installed-plugins-title"
      render={<section />}
      variant="secondary"
    >
      <CardHeader>
        <CardTitle id="installed-plugins-title" render={<h2 />}>
          {t("title")}
        </CardTitle>
        <CardDescription>
          {t("desc", {
            count: rows.filter(row => row.kind === "plugin").length,
          })}
        </CardDescription>
      </CardHeader>
      <CardPanel render={<ul />}>
        {rows.map(row => (
          <PluginListRow
            coreVersion={coreVersion}
            enabled={enabled}
            key={row.id}
            row={row}
          />
        ))}
      </CardPanel>
    </Card>
  );
};
