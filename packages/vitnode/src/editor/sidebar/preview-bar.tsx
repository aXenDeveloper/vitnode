import type { ReactElement } from "react";

import { PencilIcon, SignOutIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";

import { useVisualEditor } from "../context";

export const EditorPreviewBar = ({
  closing,
}: {
  closing: boolean;
}): ReactElement => {
  const { exit, setPreview } = useVisualEditor();
  const t = useTranslations("core.editor");

  return (
    <div
      className={cn(
        "pointer-events-none fixed inset-x-0 bottom-(--mobile-nav-offset,0) z-40 flex justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom))] transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
        closing
          ? "translate-y-[calc(100%+var(--mobile-nav-offset,0px))]"
          : "translate-y-0 starting:translate-y-[calc(100%+var(--mobile-nav-offset,0px))]",
      )}
      data-page-chrome="editor-preview"
    >
      <nav
        aria-label={t("title")}
        className="border-border bg-popover text-popover-foreground pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1 rounded-xl border p-1.5 shadow-xl"
      >
        <Button
          onClick={() => {
            setPreview(false);
          }}
          size="sm"
          variant="secondary"
        >
          <PencilIcon aria-hidden weight="duotone" />
          {t("back_to_editing")}
        </Button>

        <Button onClick={exit} size="sm">
          <SignOutIcon aria-hidden />
          {t("finish")}
        </Button>
      </nav>
    </div>
  );
};
