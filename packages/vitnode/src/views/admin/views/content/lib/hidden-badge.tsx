import { EyeSlashIcon } from "@phosphor-icons/react/ssr";
import { isContentHidden } from "@vitnode/api/content/visibility";

import { HiddenIcon } from "@/components/hidden-icon";
import { Badge } from "@/components/ui/badge";

export const ContentHiddenBadge = ({
  label,
  row,
}: {
  label: string;
  row: { hiddenAt?: unknown };
}) => {
  if (!isContentHidden(row)) return null;

  return (
    <Badge variant="warning">
      <EyeSlashIcon aria-hidden weight="duotone" />
      {label}
    </Badge>
  );
};

export const ContentHiddenIcon = ({
  className,
  label,
  row,
}: {
  className?: string;
  label: string;
  row: { hiddenAt?: unknown };
}) =>
  isContentHidden(row) ? (
    <HiddenIcon className={className} label={label} />
  ) : null;
