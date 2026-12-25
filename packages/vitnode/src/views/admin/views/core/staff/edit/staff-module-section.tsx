import type { PermissionStaffScope } from "@vitnode/api/lib/permission-staff";
import type { useTranslations } from "use-intl";

import {
  CaretRightIcon,
  GlobeIcon,
  ListChecksIcon,
  LockIcon,
  SlidersHorizontalIcon,
  WarningIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";

import type {
  StaffModuleGroup,
  StaffPermissionItem,
} from "@/views/admin/views/core/staff/staff-model";

import { ActionSwapText } from "@/components/ui/action-swap";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { FEEDBACK_TONE_TEXT } from "@/components/ui/feedback-tone";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { Switch } from "@/components/ui/switch";
import {
  countGrantedStaffPermissions,
  isStaffPermissionLocked,
} from "@/views/admin/views/core/staff/staff-model";

export interface StaffRowIssue {
  dependency?: string;
  type: string;
}

type Translate = ReturnType<typeof useTranslations<"admin.staff.edit">>;

const CountBadge = ({ granted, total }: { granted: number; total: number }) => {
  const isFull = total > 0 && granted === total;

  return (
    <span
      className={cn(
        "rounded-md px-1.5 py-0.5 text-xs font-medium tabular-nums",
        isFull
          ? cn("bg-success/10", FEEDBACK_TONE_TEXT.success)
          : "bg-muted text-muted-foreground",
      )}
    >
      <SlidingNumber value={granted} />/{total}
    </span>
  );
};

const ScopeSummary = ({
  issues,
  labelByKey,
  onEdit,
  permission,
  scope,
  t,
}: {
  issues: StaffRowIssue[];
  labelByKey: Map<string, string>;
  onEdit: () => void;
  permission: StaffPermissionItem;
  scope: PermissionStaffScope | undefined;
  t: Translate;
}) => {
  const issueText = (issue: StaffRowIssue) =>
    t(`scope.issues.${issue.type}` as "scope.issues.missing_scope", {
      dependency: issue.dependency
        ? (labelByKey.get(issue.dependency) ?? issue.dependency)
        : "",
      permission: permission.label,
    });

  return (
    <div className="flex flex-col gap-2 ps-16 pe-4 pb-3 @xl/permissions:ps-17">
      <div className="flex flex-wrap items-center gap-2">
        {scope ? (
          <span className="bg-muted text-foreground inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium">
            {scope.mode === "all" ? (
              <GlobeIcon aria-hidden className="size-3.5" weight="duotone" />
            ) : (
              <ListChecksIcon aria-hidden className="size-3.5" />
            )}
            {scope.mode === "all"
              ? t("scope.all")
              : t("scope.selected", { count: scope.ids.length })}
          </span>
        ) : null}
        <Button onClick={onEdit} size="xs" variant="outline">
          <SlidersHorizontalIcon aria-hidden weight="duotone" />
          <ActionSwapText value={scope ? "change" : "choose"}>
            {scope ? t("scope.change") : t("scope.choose")}
          </ActionSwapText>
        </Button>
      </div>
      {issues.map(issue => (
        <p
          className="text-destructive flex items-start gap-1.5 text-xs leading-relaxed"
          key={`${issue.type}:${issue.dependency ?? ""}`}
          role="alert"
        >
          <WarningIcon
            aria-hidden
            className="mt-0.5 size-3.5 shrink-0"
            weight="duotone"
          />
          {issueText(issue)}
        </p>
      ))}
    </div>
  );
};

const PermissionRow = ({
  checked,
  issues,
  labelByKey,
  onEditScope,
  onToggle,
  permission,
  scope,
  t,
}: {
  checked: Set<string>;
  issues: StaffRowIssue[];
  labelByKey: Map<string, string>;
  onEditScope: (permission: StaffPermissionItem) => void;
  onToggle: (key: string, value: boolean) => void;
  permission: StaffPermissionItem;
  scope: PermissionStaffScope | undefined;
  t: Translate;
}) => {
  const isChecked = checked.has(permission.key);
  const locked = isStaffPermissionLocked(permission, checked);
  const requires = permission.dependsOn
    .map(dependency => labelByKey.get(dependency) ?? dependency)
    .join(", ");

  return (
    <div>
      <label
        className={cn(
          "flex min-h-11 items-center gap-3 py-2.5 ps-9 pe-3 transition-colors duration-150 @xl/permissions:ps-10",
          !locked && "hover:bg-muted/40 cursor-pointer",
        )}
      >
        <Checkbox
          checked={isChecked}
          disabled={locked}
          onCheckedChange={value => {
            onToggle(permission.key, value);
          }}
        />

        <div className="min-w-0 flex-1">
          <p
            className={cn(
              "flex items-center gap-1.5 text-sm leading-snug",
              locked && "text-muted-foreground",
            )}
          >
            {locked ? (
              <LockIcon
                aria-hidden
                className="size-3.5 shrink-0"
                weight="duotone"
              />
            ) : null}
            {permission.label}
          </p>
          {locked ? (
            <p className="text-muted-foreground mt-1 text-xs">
              {t("requires", { permission: requires })}
            </p>
          ) : null}
        </div>
      </label>
      {isChecked && permission.scopeFamily ? (
        <ScopeSummary
          issues={issues}
          labelByKey={labelByKey}
          onEdit={() => {
            onEditScope(permission);
          }}
          permission={permission}
          scope={scope}
          t={t}
        />
      ) : null}
    </div>
  );
};

export const StaffModuleSection = ({
  checked,
  issuesByKey,
  labelByKey,
  module,
  onEditScope,
  onOpenChange,
  onToggle,
  onToggleModule,
  open,
  scopes,
  t,
}: {
  checked: Set<string>;
  issuesByKey: Map<string, StaffRowIssue[]>;
  labelByKey: Map<string, string>;
  module: StaffModuleGroup;
  onEditScope: (permission: StaffPermissionItem) => void;
  onOpenChange: (value: boolean) => void;
  onToggle: (key: string, value: boolean) => void;
  onToggleModule: (module: StaffModuleGroup, value: boolean) => void;
  open: boolean;
  scopes: Readonly<Record<string, PermissionStaffScope | undefined>>;
  t: Translate;
}) => {
  const granted = countGrantedStaffPermissions(module.permissions, checked);
  const total = module.permissions.length;
  const isFull = total > 0 && granted === total;

  return (
    <Collapsible
      className="group/module min-w-0"
      onOpenChange={onOpenChange}
      open={open}
    >
      <div className="hover:bg-muted/40 has-data-panel-open:bg-muted/50 flex items-center gap-2 px-3 py-1 transition-colors duration-150 @xl/permissions:gap-3 @xl/permissions:px-4">
        <CollapsibleTrigger className="group/staff-module focus-visible:ring-ring/50 flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md text-start outline-none focus-visible:ring-3">
          <CaretRightIcon
            aria-hidden
            className="text-muted-foreground size-4 shrink-0 transition-transform duration-200 ease-out group-data-panel-open/staff-module:rotate-90 motion-reduce:transition-none"
          />
          <span className="text-sm font-medium text-pretty wrap-anywhere">
            {module.label}
          </span>
        </CollapsibleTrigger>

        <CountBadge granted={granted} total={total} />
        <Switch
          aria-label={module.label}
          checked={isFull}
          onCheckedChange={value => {
            onToggleModule(module, value);
          }}
        />
      </div>

      <CollapsibleContent className="ease-fluid h-(--collapsible-panel-height) overflow-hidden transition-[height,opacity] duration-200 data-ending-style:h-0 data-ending-style:opacity-0 data-ending-style:duration-150 data-starting-style:h-0 data-starting-style:opacity-0 motion-reduce:transition-none">
        <div className="bg-card text-card-foreground divide-y border-t">
          {module.permissions.map(permission => (
            <PermissionRow
              checked={checked}
              issues={issuesByKey.get(permission.key) ?? []}
              key={permission.key}
              labelByKey={labelByKey}
              onEditScope={onEditScope}
              onToggle={onToggle}
              permission={permission}
              scope={scopes[permission.key]}
              t={t}
            />
          ))}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
};
