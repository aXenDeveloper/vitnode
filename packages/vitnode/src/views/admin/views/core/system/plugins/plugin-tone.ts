import type { PhosphorIcon } from "@/components/ui/phosphor";

import { ArrowCircleUpIcon } from "@/icons/arrow-circle-up";
import { CheckCircleIcon } from "@/icons/check-circle";
import { CircleDashedIcon } from "@/icons/circle-dashed";
import { ProhibitIcon } from "@/icons/prohibit";
import { QuestionIcon } from "@/icons/question";
import { ShieldWarningIcon } from "@/icons/shield-warning";
import { WarningIcon } from "@/icons/warning";

import type { AdminComponentUpdate } from "./plugin-updates-query";

export type PluginTone =
  | "disabled"
  | "error"
  | "off"
  | "ok"
  | "pending"
  | "security"
  | "unknown"
  | "update";

export const PLUGIN_TONE_STYLE: Record<
  PluginTone,
  { className: string; icon: PhosphorIcon }
> = {
  security: {
    icon: ShieldWarningIcon,
    className: "bg-destructive/10 text-destructive dark:bg-destructive/20",
  },
  error: {
    icon: WarningIcon,
    className: "bg-warn/10 text-warn dark:bg-warn/20",
  },
  update: {
    icon: ArrowCircleUpIcon,
    className: "bg-primary/10 text-primary dark:bg-primary/20",
  },
  unknown: {
    icon: QuestionIcon,
    className: "bg-muted text-muted-foreground",
  },
  pending: {
    icon: CircleDashedIcon,
    className: "bg-muted text-muted-foreground",
  },
  ok: {
    icon: CheckCircleIcon,
    className: "bg-success/10 text-success dark:bg-success/20",
  },
  off: {
    icon: ProhibitIcon,
    className: "bg-muted text-muted-foreground",
  },
  disabled: {
    icon: ProhibitIcon,
    className: "bg-muted text-muted-foreground",
  },
};

export const pluginToneOf = (
  update: AdminComponentUpdate | undefined,
  enabled: boolean,
): null | PluginTone => {
  if (update === undefined) return null;
  if ((update.result?.securityUpdates.length ?? 0) > 0) return "security";
  if (!enabled) return "disabled";
  if (update.state === "unavailable") return "off";
  if (update.lastError !== null) return "error";
  if (update.result?.status === "update_available") return "update";
  if (update.state === "not_checked") return "pending";
  if (update.result?.status === "up_to_date") return "ok";

  return "unknown";
};
