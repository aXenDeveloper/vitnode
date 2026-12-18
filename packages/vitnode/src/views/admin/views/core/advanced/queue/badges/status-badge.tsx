import { useTranslations } from "use-intl";

import { Badge } from "@/components/ui/badge";
import { CheckCircleIcon } from "@/icons/check-circle";
import { ClockIcon } from "@/icons/clock";
import { SpinnerIcon } from "@/icons/spinner";
import { XCircleIcon } from "@/icons/x-circle";

export type QueueTaskStatus = "completed" | "failed" | "pending" | "processing";

export const QueueStatusBadge = ({ status }: { status: QueueTaskStatus }) => {
  const t = useTranslations("admin.advanced.queue.status");

  if (status === "processing") {
    return (
      <Badge
        className="border-primary/50 bg-primary/10 text-primary"
        variant="outline"
      >
        <SpinnerIcon className="animate-spin" /> {t("processing")}
      </Badge>
    );
  }

  if (status === "completed") {
    return (
      <Badge className="border-success/50" variant="success">
        <CheckCircleIcon /> {t("completed")}
      </Badge>
    );
  }

  if (status === "failed") {
    return (
      <Badge className="border-destructive/50" variant="destructive">
        <XCircleIcon /> {t("failed")}
      </Badge>
    );
  }

  return (
    <Badge variant="secondary">
      <ClockIcon /> {t("pending")}
    </Badge>
  );
};
