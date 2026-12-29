import {
  CheckCircleIcon,
  ClockIcon,
  SpinnerIcon,
  XCircleIcon,
} from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import { Badge } from "@/components/ui/badge";

export type QueueTaskStatus =
  | "cancelled"
  | "completed"
  | "failed"
  | "pending"
  | "processing";

export const QueueStatusBadge = ({ status }: { status: QueueTaskStatus }) => {
  const t = useTranslations("admin.advanced.queue.status");

  if (status === "cancelled") {
    return (
      <Badge variant="secondary">
        <XCircleIcon aria-hidden weight="duotone" /> {t("cancelled")}
      </Badge>
    );
  }

  if (status === "processing") {
    return (
      <Badge
        className="border-primary/50 bg-primary/10 text-primary"
        variant="outline"
      >
        <SpinnerIcon aria-hidden className="motion-safe:animate-spin" />{" "}
        {t("processing")}
      </Badge>
    );
  }

  if (status === "completed") {
    return (
      <Badge className="border-success/50" variant="success">
        <CheckCircleIcon aria-hidden weight="duotone" /> {t("completed")}
      </Badge>
    );
  }

  if (status === "failed") {
    return (
      <Badge className="border-destructive/50" variant="destructive">
        <XCircleIcon aria-hidden weight="duotone" /> {t("failed")}
      </Badge>
    );
  }

  return (
    <Badge variant="secondary">
      <ClockIcon aria-hidden weight="duotone" /> {t("pending")}
    </Badge>
  );
};
