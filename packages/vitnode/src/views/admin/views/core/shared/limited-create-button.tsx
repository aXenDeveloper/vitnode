import type React from "react";

import { PlusIcon } from "@phosphor-icons/react/ssr";

import { Button } from "@/components/ui/button";

/** A create button that says why it is off once `count` reaches `max`. */
export const LimitedCreateButton = ({
  children,
  count,
  limitText,
  max,
  onCreate,
}: {
  children: React.ReactNode;
  count: number;
  limitText: string;
  max: number;
  onCreate: () => void;
}) => (
  <Button
    disabled={count >= max}
    disabledTooltip={count >= max ? limitText : undefined}
    onClick={onCreate}
  >
    <PlusIcon aria-hidden />
    {children}
  </Button>
);
