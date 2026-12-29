import type { ReactElement } from "react";

import {
  DesktopIcon,
  DeviceMobileIcon,
  DeviceTabletIcon,
  PencilIcon,
  SignOutIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

import { useVisualEditor } from "../context";

export const EditorPreviewBar = ({
  closing,
}: {
  closing: boolean;
}): ReactElement => {
  const { exit, setPreview, previewDevice, setPreviewDevice } =
    useVisualEditor();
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
        className="bg-muted text-foreground ring-border pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-xl p-1.5 shadow-lg ring-1"
      >
        <ToggleGroup
          aria-label={t("preview_size")}
          value={[previewDevice]}
          onValueChange={([device]) => {
            if (
              device === "desktop" ||
              device === "tablet" ||
              device === "phone"
            )
              setPreviewDevice(device);
          }}
        >
          {(
            [
              ["desktop", DesktopIcon],
              ["tablet", DeviceTabletIcon],
              ["phone", DeviceMobileIcon],
            ] as const
          ).map(([device, Icon]) => (
            <ToggleGroupItem
              key={device}
              size="sm"
              value={device}
              title={t(device)}
              aria-label={t(device)}
              className="pointer-coarse:min-w-11"
            >
              <Icon aria-hidden weight="duotone" />
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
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
