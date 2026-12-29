import { QuestionIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import { lazyDrawer } from "@/components/lazy-drawer";
import { Button } from "@/components/ui/button";

import type { AnalyticsHelpProps } from "./help-sheet";

const { Drawer: HelpSheet, prepare: prepareHelp } = lazyDrawer(
  async () => (await import("./help-sheet")).AnalyticsHelpSheet,
);

/** What every number in the report means, one click away from it. */
export const AnalyticsHelpButton = (props: AnalyticsHelpProps) => {
  const t = useTranslations("admin.analytics.help");
  const id = React.useId();
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const [open, setOpen] = React.useState<boolean | null>(null);

  return (
    <>
      <Button
        aria-controls={open ? id : undefined}
        aria-expanded={!!open}
        aria-haspopup="dialog"
        className="-ms-1.5 h-6 shrink-0 px-1.5 text-xs pointer-coarse:after:-inset-y-2.5"
        onClick={() => {
          setOpen(true);
        }}
        onFocus={prepareHelp}
        onPointerDown={prepareHelp}
        ref={triggerRef}
        size="sm"
        variant="ghost"
      >
        <QuestionIcon aria-hidden weight="duotone" />
        {t("open")}
      </Button>
      {open === null ? null : (
        <HelpSheet
          {...props}
          id={id}
          onOpenChange={setOpen}
          open={open}
          triggerRef={triggerRef}
        />
      )}
    </>
  );
};
