import type { ContentTrashResult } from "@vitnode/api/content";

import {
  EyeSlashIcon,
  FileDashedIcon,
  GlobeHemisphereWestIcon,
  LockSimpleIcon,
} from "@phosphor-icons/react/ssr";
import { CONTENT_TRASH_CODES } from "@vitnode/api/content/trash-codes";
import { useTranslations } from "use-intl";

import { Badge } from "@/components/ui/badge";

import type { ContentTrashRow } from "./trash-query";

const KNOWN_CODES = new Set<string>(Object.values(CONTENT_TRASH_CODES));

/** The translation key of a refusal code, or the generic one. */
export const contentTrashCodeKey = (code: null | string): string =>
  code !== null && KNOWN_CODES.has(code) ? code : "unknown";

/** Turns per-row results into one translated toast description. */
export const useContentTrashOutcome = () => {
  const t = useTranslations("core.moderation.modcp.trash");

  return (results: readonly ContentTrashResult[]): string =>
    [
      ...new Map(
        results
          .filter(result => !result.ok)
          .map(result => [contentTrashCodeKey(result.code), 0] as const),
      ).keys(),
    ]
      .map(key => {
        const count = results.filter(
          result => !result.ok && contentTrashCodeKey(result.code) === key,
        ).length;

        return t(`codes.${key}` as never, { count } as never);
      })
      .join(" ");
};

/**
 * The state a restore brings back - published or draft, hidden, closed - as
 * badges, so nobody restores something expecting it to reappear on the site
 * when it was hidden before.
 */
export const ContentTrashPriorState = ({
  state,
}: {
  state: ContentTrashRow["priorState"];
}) => {
  const t = useTranslations("core.moderation.modcp.trash.state");

  return (
    <span className="flex flex-wrap items-center gap-1">
      {state.status === "published" ? (
        <Badge variant="success">
          <GlobeHemisphereWestIcon aria-hidden weight="duotone" />
          {t("published")}
        </Badge>
      ) : state.status === null ? null : (
        <Badge variant="secondary">
          <FileDashedIcon aria-hidden weight="duotone" />
          {t("draft")}
        </Badge>
      )}
      {state.hidden ? (
        <Badge variant="warning">
          <EyeSlashIcon aria-hidden weight="duotone" />
          {t("hidden")}
        </Badge>
      ) : null}
      {state.closed ? (
        <Badge variant="outline">
          <LockSimpleIcon aria-hidden weight="duotone" />
          {t("closed")}
        </Badge>
      ) : null}
    </span>
  );
};
