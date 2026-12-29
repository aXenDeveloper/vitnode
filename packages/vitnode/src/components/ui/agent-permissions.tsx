import type React from "react";

import { ShieldCheckIcon, ShieldSlashIcon } from "@phosphor-icons/react/ssr";

import { Badge } from "./badge";
import { Switch } from "./switch";
import { ValueSwap } from "./value-swap";

/** One controlled agent permission. Supply an accessible name via a label or aria-label. */
export interface AgentPermissionsProps extends Omit<
  React.ComponentProps<typeof Switch>,
  "checked" | "defaultChecked" | "onCheckedChange"
> {
  /** The current grant for this scope, independent of grants from other roles. */
  checked: boolean;
  /** Localized labels describing the grant, not the agent’s effective access. */
  labels: { granted: string; ungranted: string };
  /** Requests a change. Omit for a read-only summary. */
  onCheckedChange?: (granted: boolean) => void;
}

/**
 * Pairs a scoped grant with an explicit status. The caller owns persistence
 * and enforcement. Use one control per independently configurable permission.
 *
 * @example
 * <AgentPermissions
 *   aria-label="Allow MCP access"
 *   checked={allowed}
 *   labels={{ granted: "Granted by role", ungranted: "No role grant" }}
 *   onCheckedChange={setAllowed}
 * />
 */
export const AgentPermissions = ({
  checked,
  disabled,
  labels,
  onCheckedChange,
  ...props
}: AgentPermissionsProps) => {
  const Icon = checked ? ShieldCheckIcon : ShieldSlashIcon;

  return (
    <div
      className="flex items-center justify-between gap-3"
      data-slot="agent-permissions"
    >
      <span className="min-w-0" role="status">
        <ValueSwap swapKey={checked ? "granted" : "ungranted"}>
          <Badge dot={false} variant={checked ? "success" : "secondary"}>
            <Icon aria-hidden weight="duotone" />
            <span className="truncate">
              {checked ? labels.granted : labels.ungranted}
            </span>
          </Badge>
        </ValueSwap>
      </span>
      <Switch
        {...props}
        checked={checked}
        disabled={disabled === true || !onCheckedChange}
        onCheckedChange={value => {
          onCheckedChange?.(value);
        }}
      />
    </div>
  );
};
