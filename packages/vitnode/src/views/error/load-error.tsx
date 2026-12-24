import { ArrowClockwiseIcon } from "@phosphor-icons/react/ssr";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

/** A section whose first load failed. Leave `retry` out when retrying can't help, as for a `403`. */
export const LoadErrorEmpty = ({
  className,
  description,
  icon,
  retry,
  title,
}: {
  className?: string;
  description: string;
  icon: React.ReactNode;
  retry?: {
    isLoading?: boolean;
    label: string;
    onClick: () => void;
    size?: "sm";
  };
  title: string;
}) => (
  <Empty className={className} role="alert">
    <EmptyHeader>
      <EmptyMedia variant="icon">{icon}</EmptyMedia>
      <EmptyTitle>{title}</EmptyTitle>
      <EmptyDescription>{description}</EmptyDescription>
    </EmptyHeader>
    {retry && (
      <EmptyContent>
        <Button
          isLoading={retry.isLoading}
          onClick={retry.onClick}
          size={retry.size}
          variant="outline"
        >
          <ArrowClockwiseIcon aria-hidden="true" />
          {retry.label}
        </Button>
      </EmptyContent>
    )}
  </Empty>
);
