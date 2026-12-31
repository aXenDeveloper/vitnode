import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "use-intl";

import { DateFormat } from "@/components/date-format";
import { Badge } from "@/components/ui/badge";

import type { ActivityDetail, ActivityFilterOptions } from "./activity-query";

import {
  activityChangedFields,
  activityChangeRows,
  ActivityChanges,
  ActivityDetailError,
  ActivityEntryActions,
  ActivityFieldBadges,
  activityRevisionRows,
  formatActivityValue,
} from "./activity-changes";
import { ActivityDetailPending } from "./activity-detail-pending";
import {
  ActivityActor,
  ActivityAreaBadge,
  useActivityLabels,
} from "./activity-labels";
import { activityDetailQueryOptions } from "./activity-query";

const Section = ({
  children,
  title,
}: {
  children: React.ReactNode;
  title: string;
}) => (
  <section className="flex flex-col gap-3">
    <h3 className="text-sm font-semibold text-balance">{title}</h3>
    {children}
  </section>
);

const Fact = ({
  children,
  label,
}: {
  children: React.ReactNode;
  label: string;
}) => (
  <div className="flex min-w-0 flex-col gap-1">
    <dt className="text-muted-foreground text-xs font-medium uppercase">
      {label}
    </dt>
    <dd className="min-w-0 text-sm leading-relaxed">{children}</dd>
  </div>
);

type ActivityLabels = ReturnType<typeof useActivityLabels>;

const EntryFacts = ({
  entry,
  labels,
}: {
  entry: ActivityDetail;
  labels: ActivityLabels;
}) => {
  const t = useTranslations("core.activity_logs.detail");
  const { locale } = entry.metadata;

  return (
    <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Fact label={t("actor")}>
        <ActivityActor entry={entry} linkToAdmin />
      </Fact>
      <Fact label={t("date")}>
        <DateFormat date={entry.createdAt} showFullDate />
      </Fact>
      <Fact label={t("area")}>
        <ActivityAreaBadge area={entry.area} />
      </Fact>
      <Fact label={t("plugin")}>{labels.plugin(entry.pluginId)}</Fact>
      <Fact label={t("target")}>
        <span className="break-words">
          {labels.target(entry)}
          {typeof locale === "string" ? (
            <Badge className="ms-2" variant="outline">
              {locale}
            </Badge>
          ) : null}
        </span>
      </Fact>
      {entry.scope ? (
        <Fact label={t("scope")}>
          <span className="font-mono text-xs">
            {entry.scope.family}:{entry.scope.id}
          </span>
        </Fact>
      ) : null}
    </dl>
  );
};

/** The recorded changes, or only the names of the fields when no values were kept. */
const EntryChanges = ({
  entry,
  field,
}: {
  entry: ActivityDetail;
  field: (name: string) => string;
}) => {
  const changes = activityChangeRows(entry.changes, field);
  const revisionRows = activityRevisionRows(entry.revision, field);
  const changedNames = activityChangedFields(entry.metadata);

  if (
    changedNames.length > 0 &&
    changes.length === 0 &&
    revisionRows.length === 0
  ) {
    return (
      <ActivityFieldBadges
        className="flex flex-wrap gap-2"
        label={field}
        names={changedNames}
      />
    );
  }

  return <ActivityChanges rows={[...changes, ...revisionRows]} />;
};

const EntryRevision = ({
  revision,
}: {
  revision: NonNullable<ActivityDetail["revision"]>;
}) => {
  const t = useTranslations("core.activity_logs.detail");

  return (
    <Section title={t("revision")}>
      {revision.available && revision.version !== null ? (
        <p className="text-sm leading-relaxed">
          {t("revision_version", { version: revision.version })}
        </p>
      ) : (
        <p className="text-muted-foreground text-sm leading-relaxed">
          {t("revision_unavailable")}
        </p>
      )}
    </Section>
  );
};

/** What the operation recorded besides the changed fields and the locale. */
const EntryMetadata = ({
  field,
  metadata: { changedFields: _changedFields, locale: _locale, ...metadata },
}: {
  field: (name: string) => string;
  metadata: ActivityDetail["metadata"];
}) => {
  const t = useTranslations("core.activity_logs.detail");
  if (Object.keys(metadata).length === 0) return null;

  return (
    <Section title={t("metadata")}>
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {Object.entries(metadata).map(([key, value]) => (
          <Fact key={key} label={field(key)}>
            <span className="font-mono text-xs break-words">
              {formatActivityValue(value)}
            </span>
          </Fact>
        ))}
      </dl>
    </Section>
  );
};

const EntryTechnical = ({
  entry: { correlationId, ipAddress },
}: {
  entry: Pick<ActivityDetail, "correlationId" | "ipAddress">;
}) => {
  const t = useTranslations("core.activity_logs.detail");
  if (!ipAddress && !correlationId) return null;

  return (
    <Section title={t("technical")}>
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {ipAddress ? (
          <Fact label={t("ip_address")}>
            <span className="font-mono text-xs">{ipAddress}</span>
          </Fact>
        ) : null}
        {correlationId ? (
          <Fact label={t("correlation_id")}>
            <span className="font-mono text-xs break-all">{correlationId}</span>
          </Fact>
        ) : null}
      </dl>
    </Section>
  );
};

/**
 * The body of the detail sheet: who, when, where and what changed, with the
 * content revision the entry points at when there is one.
 */
export const ActivityDetailContent = ({
  id,
  onFilterActor,
  plugins,
}: {
  id: number;
  /** Narrows the list to this entry's actor; omitted where there is no list. */
  onFilterActor?: (actor: { id: number; name: string }) => void;
  plugins: ActivityFilterOptions["plugins"];
}) => {
  const t = useTranslations("core.activity_logs.detail");
  const labels = useActivityLabels(plugins);
  const {
    data: entry,
    error,
    isLoadingError,
    refetch,
  } = useQuery(activityDetailQueryOptions(id));

  if (isLoadingError) {
    return <ActivityDetailError error={error} onRetry={() => void refetch()} />;
  }
  if (!entry) return <ActivityDetailPending />;

  const field = (name: string) => labels.field(entry, name);

  return (
    <div className="flex flex-col gap-6">
      <EntryFacts entry={entry} labels={labels} />

      <div className="flex flex-wrap gap-2">
        <ActivityEntryActions entry={entry} onFilterActor={onFilterActor} />
      </div>

      <Section title={t("changes")}>
        <EntryChanges entry={entry} field={field} />
      </Section>

      {entry.revision ? <EntryRevision revision={entry.revision} /> : null}
      <EntryMetadata field={field} metadata={entry.metadata} />
      <EntryTechnical entry={entry} />
    </div>
  );
};

export default ActivityDetailContent;
