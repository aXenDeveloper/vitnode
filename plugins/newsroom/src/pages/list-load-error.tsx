import { useRouter } from "@tanstack/react-router";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@vitnode/core/components/ui/empty";
import { ArrowCounterClockwiseIcon } from "@vitnode/core/icons/arrow-counter-clockwise";
import { WarningIcon } from "@vitnode/core/icons/warning";
import { useTransition } from "react";

/** A list whose loader failed: says so, and runs the loader again in place. */
export const ListLoadError = ({
  description,
  retry,
  title,
}: {
  description: string;
  retry: string;
  title: string;
}) => {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  return (
    <Empty className="border" role="alert">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <WarningIcon aria-hidden="true" />
        </EmptyMedia>
        <EmptyTitle render={props => <h2 {...props} />}>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button
          isLoading={isPending}
          onClick={() => {
            startTransition(async () => {
              await router.invalidate();
            });
          }}
          variant="outline"
        >
          <ArrowCounterClockwiseIcon aria-hidden="true" />
          {retry}
        </Button>
      </EmptyContent>
    </Empty>
  );
};
