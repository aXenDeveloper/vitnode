import { useTranslations } from "use-intl";

import type { ModcpReportDetail } from "./modcp-query";
import type { ReportPerson } from "./report-tone";

import { PersonName, StatusLozenge } from "./report-tone";

type ReportEvent = ModcpReportDetail["events"][number];

export const isUnhide = (event: ReportEvent) =>
  event.type === "action" && event.data.action === "unhide";

/** Everyone a report's events can name, by user ID. */
export const peopleOf = (
  data: ModcpReportDetail,
): Map<number, ReportPerson> => {
  const people = new Map<number, ReportPerson>();
  for (const person of [
    data.reporter,
    data.assignee,
    ...data.authors,
    ...data.events.map(event => event.actor),
  ]) {
    if (person) people.set(person.id, person);
  }

  return people;
};

const isStatus = (value: unknown): value is "done" | "in_progress" | "new" =>
  value === "new" || value === "in_progress" || value === "done";

const isResolution = (
  value: unknown,
): value is "action_taken" | "duplicate" | "no_violation" =>
  value === "no_violation" || value === "action_taken" || value === "duplicate";

export const EventText = ({
  event,
  people,
}: {
  event: ReportEvent;
  people: Map<number, ReportPerson>;
}): React.ReactNode => {
  const t = useTranslations("core.moderation");
  const tEvents = useTranslations(
    "core.moderation.modcp.detail.activity.events",
  );
  const mention = (id: unknown) => {
    const person = typeof id === "number" ? people.get(id) : undefined;

    return person ? (
      <PersonName link person={person} />
    ) : (
      t("modcp.detail.timeline.someone")
    );
  };

  switch (event.type) {
    case "action":
      return tEvents(isUnhide(event) ? "action_unhide" : "action_hide");
    case "assigned":
      return event.actor && event.data.assigneeId === event.actor.id
        ? tEvents("took")
        : tEvents.rich("assigned", {
            assignee: () => mention(event.data.assigneeId),
          });
    case "resolved":
      return tEvents("resolved", {
        resolution: isResolution(event.data.resolution)
          ? t(`resolutions.${event.data.resolution}`)
          : "-",
      });
    case "status_changed":
      return tEvents.rich("status_changed", {
        status: () =>
          isStatus(event.data.to) ? (
            <StatusLozenge status={event.data.to} />
          ) : null,
      });
    case "unassigned":
      return event.data.reason === "lost_access"
        ? tEvents("lost_access")
        : tEvents.rich("unassigned", {
            assignee: () => mention(event.data.previousAssigneeId),
          });
    case "warning":
      return tEvents.rich("warning", {
        member: () => mention(event.data.userId),
        points: typeof event.data.points === "number" ? event.data.points : 0,
      });
    default:
      return tEvents(event.type);
  }
};
