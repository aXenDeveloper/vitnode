import type { PromotionCondition } from "@vitnode/api/lib/shared/role-automation";

import { CheckIcon, XIcon } from "@phosphor-icons/react/ssr";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { flattenConditions } from "@vitnode/api/lib/shared/role-automation";
import React from "react";
import { useTranslations } from "use-intl";

import type { UserOption } from "@/components/form/fields/input-users";
import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { AsyncPicker } from "@/components/form/common/async-picker";
import { UserOptionRow } from "@/components/form/fields/input-users";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ADMIN_ROLE_PROMOTIONS_SCREEN,
  adminScopedQueryKey,
} from "@/views/admin/views/core/shared/admin-scope";

import type { KnownRoles } from "./promotion-shared";
import type {
  AdminPromotionCriteria,
  AdminPromotionExplanation,
  AdminPromotionRule,
} from "./role-promotions-api";

import { useConditionText } from "./promotion-shared";
import {
  explainAdminPromotionRule,
  promotionRuleInputOf,
} from "./role-promotions-api";

const CheckResult = ({
  conditions,
  explanation,
  isFetching,
  textOf,
}: {
  conditions: PromotionCondition[];
  explanation: AdminPromotionExplanation;
  isFetching: boolean;
  textOf: (condition: PromotionCondition) => string;
}) => {
  const t = useTranslations("admin.role_automation.promotions.check");
  const reasons = [
    explanation.staff && t("staff"),
    explanation.suspended && t("suspended"),
    !explanation.inScope && t("out_of_scope"),
    explanation.alreadyApplied && t("already_applied"),
    !explanation.actionNeeded && t("not_needed"),
  ].filter(reason => typeof reason === "string");

  return (
    <div aria-busy={isFetching} className="flex flex-col gap-3">
      <Badge variant={explanation.wouldApply ? "success" : "secondary"}>
        {explanation.wouldApply ? t("would_apply") : t("would_not_apply")}
      </Badge>
      {reasons.map(reason => (
        <p className="text-muted-foreground text-sm" key={reason}>
          {reason}
        </p>
      ))}
      <ul className="flex flex-col gap-2 text-sm">
        {explanation.conditions.map((result, index) => {
          const condition = conditions[index];
          if (!condition) return null;

          return (
            <li className="flex items-center gap-2" key={result.path.join("-")}>
              {result.passed ? (
                <CheckIcon
                  aria-label={t("passed")}
                  className="text-success size-4 shrink-0"
                  weight="duotone"
                />
              ) : (
                <XIcon
                  aria-label={t("failed")}
                  className="text-destructive size-4 shrink-0"
                  weight="duotone"
                />
              )}
              <span className="first-letter:uppercase">
                {textOf(condition)}
              </span>
              {typeof result.value === "number" ? (
                <span className="text-muted-foreground ms-auto tabular-nums">
                  {t("value", { value: result.value })}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
};

/** Picks a member and shows, condition by condition, whether the rule fits them. */
const PromotionCheck = ({
  adminUserId,
  criteria,
  known,
  rule,
  searchUsers,
}: {
  adminUserId: AdminIdentity;
  criteria: AdminPromotionCriteria;
  known: KnownRoles;
  rule: AdminPromotionRule;
  searchUsers: (search: string) => Promise<UserOption[]>;
}) => {
  const t = useTranslations("admin.role_automation.promotions.check");
  const textOf = useConditionText({ criteria, known });
  const [user, setUser] = React.useState<null | UserOption>(null);
  const query = useQuery({
    enabled: user !== null,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      if (!user) throw new Error("Nobody to check.");

      return await explainAdminPromotionRule({
        id: rule.id,
        rule: promotionRuleInputOf(rule),
        userId: user.id,
      });
    },
    queryKey: adminScopedQueryKey(
      ADMIN_ROLE_PROMOTIONS_SCREEN,
      adminUserId,
      "explain",
      rule.id,
      user?.id ?? null,
    ),
    retry: false,
  });
  const conditions = flattenConditions(rule.conditions);
  return (
    <div className="flex flex-col gap-4">
      <AsyncPicker<UserOption>
        onSelect={setUser}
        renderOption={option => <UserOptionRow user={option} />}
        search={searchUsers}
        selectedIds={user ? [user.id] : []}
        trigger={
          user ? (
            <UserOptionRow user={user} />
          ) : (
            <span className="text-muted-foreground truncate">{t("pick")}</span>
          )
        }
      />
      {user === null ? null : query.isError && !query.data ? (
        <p className="text-destructive text-sm" role="alert">
          {t("error")}
        </p>
      ) : query.isPending ? (
        <div aria-hidden="true" className="flex flex-col gap-3">
          <Skeleton className="h-5 w-36" />
          {Array.from({ length: conditions.length }, (_, index) => (
            <Skeleton className="h-5 w-56" key={index} />
          ))}
        </div>
      ) : (
        <CheckResult
          conditions={conditions}
          explanation={query.data}
          isFetching={query.isFetching}
          textOf={textOf}
        />
      )}
    </div>
  );
};

export default PromotionCheck;
