import type {
  ContentAccessAction,
  ContentAccessAudience,
} from "@vitnode/api/content/access/policy";
import type {
  ContentAccessAdminResponse,
  ContentAccessAdminRole,
} from "@vitnode/api/content/access/schemas";

import { isContentAccessAudienceNobody } from "@vitnode/api/content/access/policy";
import { useLocale, useTranslations } from "use-intl";

import { roleOptionName } from "@/components/form/fields/roles";

import type { ContentAccessMatrixRow } from "./matrix";

import { blockingRequirementOf } from "./matrix";

export type ContentAccessRuleValue = "inherit" | ContentAccessAudience;

export interface ContentAccessMatrixProps {
  audienceText: (audience: ContentAccessAudience) => string;
  /** Actions whose groups cannot be picked, only inherited or left as saved. */
  disabledActions: ReadonlySet<ContentAccessAction>;
  onChange: (action: ContentAccessAction, rule: ContentAccessRuleValue) => void;
  preview: ContentAccessAdminResponse;
  scopeNames: ReadonlyMap<string, string>;
  values: Record<ContentAccessAction, ContentAccessRuleValue>;
}

/** The rules of the matrix with the texts its cells show for them. */
export const useAccessMatrix = ({
  audienceText,
  disabledActions,
  onChange,
  preview,
  scopeNames,
  values,
}: ContentAccessMatrixProps) => {
  const t = useTranslations("core.access.admin");
  const tMatrix = useTranslations("core.access.admin.matrix");
  const locale = useLocale();
  const { report, roles } = preview;

  const assignableRoleIds = roles.map(role => role.id);
  const nameOf = (role: ContentAccessAdminRole) => roleOptionName(role, locale);
  const actionLabel = (action: ContentAccessAction) =>
    t(`actions.${action}.label`);
  const scopeName = (id: string) => scopeNames.get(id) ?? `#${id}`;

  const audienceOf = (action: ContentAccessAction): ContentAccessAudience => {
    const value = values[action];

    return value === "inherit" ? report.actions[action].inherited : value;
  };

  const shortAudience = (audience: ContentAccessAudience) => {
    if (audience.mode !== "roles") return tMatrix(`short.${audience.mode}`);
    if (isContentAccessAudienceNobody(audience)) return tMatrix("short.nobody");
    const count = audience.roleIds.length;
    if (!audience.includeGuests) return tMatrix("short.roles", { count });

    return count === 0
      ? tMatrix("short.guests")
      : tMatrix("short.guests_roles", { count });
  };

  // The boxes already show these two; the other rules need the word.
  const isWorthNaming = (audience: ContentAccessAudience) =>
    isContentAccessAudienceNobody(audience) ||
    (audience.mode === "roles" && audience.includeGuests === true);

  const sourceText = (action: ContentAccessAction) => {
    const source = report.actions[action].inheritedSource;
    if (source.kind === "scope") {
      return tMatrix("inherit.from_scope", { name: scopeName(source.scopeId) });
    }

    return tMatrix(
      source.kind === "default" ? "inherit.from_default" : "inherit.fallback",
    );
  };

  const blockerOf = (
    action: ContentAccessAction,
    row: ContentAccessMatrixRow,
    group: string,
  ) => {
    const requirement = blockingRequirementOf({
      action,
      requirements: report.actions[action].requirements,
      row,
    });
    if (!requirement) return null;
    if (requirement.via === "ancestor") {
      const scope = scopeName(requirement.scopeId);

      return {
        desc: tMatrix("blocked.ancestor_desc", {
          action: actionLabel(requirement.action),
          audience: audienceText(requirement.audience),
          scope,
        }),
        title: tMatrix("blocked.ancestor_title", { scope }),
      };
    }

    return {
      desc: tMatrix("blocked.prerequisite_desc", {
        action: actionLabel(requirement.action),
        group,
      }),
      title: tMatrix("blocked.prerequisite_title", {
        action: actionLabel(requirement.action),
      }),
    };
  };

  return {
    actionLabel,
    assignableRoleIds,
    audienceOf,
    audienceText,
    blockerOf,
    disabledActions,
    isWorthNaming,
    nameOf,
    onChange,
    report,
    roles,
    shortAudience,
    sourceText,
    values,
  };
};

export type AccessMatrixModel = ReturnType<typeof useAccessMatrix>;
