import { Marker, MarkerContent } from "@vitnode/core/components/ui/marker";
import { useTranslations } from "use-intl";

import type { SystemEvent } from "@/contract/messages";

import { usePersonName } from "../thread/thread-context";

/** What happened to the group, as one quiet line of the timeline. */
export const SystemEventRow = ({ event }: { event: SystemEvent }) => {
  const t = useTranslations("@vitnode/chats.thread.system");
  const nameOf = usePersonName();
  // Joining and leaving are the member’s own acts, so they are the actor.
  const actor = event.actorId === null ? "" : nameOf(event.actorId);
  const target = nameOf(event.targetId);
  const role = event.value === "admin" ? "admin" : "member";

  const text = (() => {
    switch (event.type) {
      case "group_created":
        return t("group_created", { actor });
      case "group_renamed":
        return t("group_renamed", { actor, name: event.value ?? "" });
      case "group_updated":
        return t("group_updated", { actor });
      case "member_joined":
        return t("member_joined", { name: actor });
      case "member_left":
        return t("member_left", { name: actor });
      case "member_removed":
        return actor
          ? t("member_removed", { actor, name: target })
          : t("member_removed_by_system", { name: target });
      case "ownership_transferred":
        return t("ownership_transferred", { name: target });
      case "role_changed":
        return t(`role_changed.${role}`, { actor, name: target });
    }
  })();

  return (
    <Marker className="justify-center py-1.5 text-center text-xs">
      <MarkerContent className="text-pretty">{text}</MarkerContent>
    </Marker>
  );
};
