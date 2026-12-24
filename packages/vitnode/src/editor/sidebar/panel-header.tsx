import type { ReactElement, ReactNode } from "react";

import { CaretLeftIcon } from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { TooltipWithContent } from "@/components/ui/tooltip";

import { useVisualEditorActions } from "../context";

export const EditorPanelHeader = ({
  actions,
  children,
  description,
  icon,
  leading,
  title,
}: {
  actions?: ReactNode;
  children?: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  leading?: ReactNode;
  title: ReactNode;
}): ReactElement => (
  <header className="bg-background text-foreground top-0 z-10 flex flex-col gap-2 px-4 pt-3 pb-2 md:sticky md:pt-4 md:pb-3">
    <div className="flex min-h-9 items-center gap-2">
      {leading}

      {icon === undefined ? null : (
        <span
          aria-hidden="true"
          className="bg-card text-card-foreground ring-border flex size-9 shrink-0 items-center justify-center rounded-md shadow-xs ring-1 [&_svg]:size-5"
        >
          {icon}
        </span>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <h2 className="truncate text-base leading-6 font-semibold">{title}</h2>

        {description === undefined ? null : (
          <p className="text-muted-foreground text-xs leading-relaxed text-pretty wrap-anywhere">
            {description}
          </p>
        )}
      </div>

      {actions === undefined ? null : (
        <div className="flex shrink-0 items-center gap-0.5">{actions}</div>
      )}
    </div>

    {children}
  </header>
);

export const EditorPanelBack = (): ReactElement => {
  const { setPanel } = useVisualEditorActions();
  const t = useTranslations("core.editor");

  return (
    <TooltipWithContent text={t("back_to_widgets")}>
      <Button
        aria-label={t("back_to_widgets")}
        className="-ms-2"
        onClick={setPanel}
        size="icon-sm"
        variant="ghost"
      >
        <CaretLeftIcon aria-hidden className="rtl:rotate-180" />
      </Button>
    </TooltipWithContent>
  );
};

export const EditorPanelSeparator = (): ReactElement => (
  <span aria-hidden="true" className="bg-border mx-1 h-4 w-px" />
);
