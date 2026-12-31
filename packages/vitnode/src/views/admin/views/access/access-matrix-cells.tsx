import type { ContentAccessAction } from "@vitnode/api/content/access/policy";

import { LockIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

import type { ContentAccessMatrixRow } from "./matrix";
import type { AccessMatrixModel } from "./use-access-matrix";

import {
  audienceIncludes,
  audienceIncludesViaWiderGroup,
  toggleAllAudienceRoles,
  toggleAudienceRow,
} from "./matrix";
import { MATRIX_ACTION_CELL } from "./matrix-layout";

const IMPLIED_CHECKBOX =
  "data-checked:border-primary/40 data-checked:bg-primary/40 dark:data-checked:bg-primary/40";

const BlockedLock = ({ desc, title }: { desc: string; title: string }) => (
  <Tooltip>
    <TooltipTrigger
      render={
        <button
          aria-label={`${title}. ${desc}`}
          className="text-warn hover:bg-warn/10 focus-visible:ring-ring/50 relative flex h-6 w-4 items-center justify-center rounded-md transition-colors duration-150 outline-none after:absolute after:inset-x-0 after:-inset-y-1 focus-visible:ring-3 sm:w-6 sm:after:-inset-x-1"
          type="button"
        >
          <LockIcon aria-hidden="true" className="size-3.5" weight="duotone" />
        </button>
      }
    />
    <TooltipContent className="flex-col items-start gap-0.5 text-start">
      <span className="font-semibold">{title}</span>
      <span className="leading-relaxed text-pretty">{desc}</span>
    </TooltipContent>
  </Tooltip>
);

interface MatrixCellProps {
  action: ContentAccessAction;
  matrix: AccessMatrixModel;
}

/** Whether one group may do `action`. */
export const GroupCell = ({
  action,
  group,
  matrix,
  row,
}: MatrixCellProps & { group: string; row: ContentAccessMatrixRow }) => {
  const tMatrix = useTranslations("core.access.admin.matrix");
  const {
    actionLabel,
    assignableRoleIds,
    audienceOf,
    blockerOf,
    disabledActions,
    onChange,
    values,
  } = matrix;
  const label = tMatrix("cell", { action: actionLabel(action), group });
  const audience = audienceOf(action);
  const checked = audienceIncludes(audience, row);
  const implied =
    values[action] === "inherit" ||
    audienceIncludesViaWiderGroup(audience, row);
  const blocker = checked ? blockerOf(action, row, group) : null;

  return (
    <div className={MATRIX_ACTION_CELL} role="cell">
      <span className="relative flex items-center">
        <Checkbox
          aria-label={label}
          checked={checked}
          className={cn(implied && IMPLIED_CHECKBOX)}
          disabled={disabledActions.has(action)}
          onCheckedChange={next => {
            onChange(
              action,
              toggleAudienceRow(audience, row, next, assignableRoleIds),
            );
          }}
        />
        {blocker ? (
          <span className="absolute start-full sm:ms-1">
            <BlockedLock desc={blocker.desc} title={blocker.title} />
          </span>
        ) : null}
      </span>
    </div>
  );
};

/** Whether `action` follows the parent scope, and whose rule that is. */
export const InheritCell = ({ action, matrix }: MatrixCellProps) => {
  const tMatrix = useTranslations("core.access.admin.matrix");
  const {
    actionLabel,
    audienceOf,
    audienceText,
    isWorthNaming,
    onChange,
    report,
    shortAudience,
    sourceText,
    values,
  } = matrix;
  const inherits = values[action] === "inherit";

  return (
    <div className="self-start py-3 sm:px-1" role="cell">
      <span className="flex flex-col items-center gap-1 text-center">
        <Switch
          aria-label={tMatrix("inherit.toggle", {
            action: actionLabel(action),
          })}
          checked={inherits}
          onCheckedChange={checked => {
            onChange(
              action,
              checked ? "inherit" : report.actions[action].inherited,
            );
          }}
          size="sm"
        />
        <span className="hidden h-8 w-full min-w-0 flex-col text-xs leading-snug sm:flex">
          {inherits ? (
            <>
              <span
                className="truncate font-medium"
                title={audienceText(report.actions[action].inherited)}
              >
                {shortAudience(report.actions[action].inherited)}
              </span>
              <span
                className="text-muted-foreground truncate"
                title={sourceText(action)}
              >
                {sourceText(action)}
              </span>
            </>
          ) : (
            <>
              {isWorthNaming(audienceOf(action)) ? (
                <span
                  className="truncate font-medium"
                  title={audienceText(audienceOf(action))}
                >
                  {shortAudience(audienceOf(action))}
                </span>
              ) : null}
              <span className="text-muted-foreground truncate">
                {tMatrix("inherit.set_here")}
              </span>
            </>
          )}
        </span>
      </span>
    </div>
  );
};

/** Every role at once, and how many of them may do `action`. */
export const AllRolesCell = ({ action, matrix }: MatrixCellProps) => {
  const tMatrix = useTranslations("core.access.admin.matrix");
  const {
    actionLabel,
    assignableRoleIds,
    audienceOf,
    blockerOf,
    disabledActions,
    nameOf,
    onChange,
    roles,
  } = matrix;
  const audience = audienceOf(action);
  const ticked = roles.filter(role => audienceIncludes(audience, role.id));
  const all = ticked.length === roles.length;
  const blocked = ticked.some(
    role => blockerOf(action, role.id, nameOf(role)) !== null,
  );

  return (
    <div className="px-1 py-1.5" role="cell">
      <span className="flex flex-col items-center gap-1">
        <Checkbox
          aria-label={tMatrix("roles.toggle_all", {
            action: actionLabel(action),
          })}
          checked={all}
          disabled={
            disabledActions.has(action) || assignableRoleIds.length === 0
          }
          indeterminate={ticked.length > 0 && !all}
          onCheckedChange={next => {
            onChange(
              action,
              toggleAllAudienceRoles(audience, next, assignableRoleIds),
            );
          }}
        />
        <span
          className={cn(
            "text-xs tabular-nums",
            blocked ? "text-warn" : "text-muted-foreground",
            // The checkbox already says all or none; the word
            // does not fit a phone's column in every language.
            (all || ticked.length === 0) && "max-sm:sr-only",
          )}
        >
          {all
            ? tMatrix("roles.all")
            : ticked.length === 0
              ? tMatrix("roles.none")
              : tMatrix("roles.some", {
                  count: ticked.length,
                  total: roles.length,
                })}
        </span>
      </span>
    </div>
  );
};
