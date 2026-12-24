import type { ReactElement } from "react";

import { cn } from "cn";
import { Activity } from "react";
import { useTranslations } from "use-intl";

import { EDITOR_SHELL_STYLE } from "../../blocks/editor-shell";
import { useVisualEditor } from "../context";
import { EditorPropertiesPanel } from "../properties/panel";
import { AvailableBlocksPanel } from "./blocks-panel";
import { EditorSidebarFooter } from "./footer";
import { EditorPreviewBar } from "./preview-bar";

/** Off-screen past the edge it is docked to: the bottom on a phone, the inline end above `md`. */
const SIDEBAR_CLOSED_CLASS =
  "translate-y-full md:translate-y-0 md:translate-x-full md:rtl:-translate-x-full";

/**
 * The same place, as the value the first transition starts from. With
 * `@starting-style` the browser animates the entrance from markup alone, without
 * a re-render.
 */
const SIDEBAR_OPEN_CLASS =
  "translate-x-0 translate-y-0 starting:translate-y-full md:starting:translate-y-0 md:starting:translate-x-full md:rtl:starting:-translate-x-full";

/**
 * How a panel arrives when the sidebar switches to it: `<Activity>` gives it a
 * box again, which replays its CSS animation. Going deeper travels one way and
 * coming back the other.
 */
const PANEL_MOTION_CLASS =
  "min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain animate-in fade-in duration-200 ease-fluid motion-reduce:animate-none";

const PANEL_FORWARD_CLASS = `${PANEL_MOTION_CLASS} slide-in-from-right-4 rtl:slide-in-from-left-4`;

const PANEL_BACK_CLASS = `${PANEL_MOTION_CLASS} slide-in-from-left-4 rtl:slide-in-from-right-4`;

const EditorSidebarPanels = ({
  closing,
}: {
  closing: boolean;
}): ReactElement => {
  const { panel } = useVisualEditor();
  const t = useTranslations("core.editor");

  return (
    <aside
      aria-label={t("title")}
      className={cn(
        "border-border bg-background text-foreground fixed start-0 end-0 bottom-0 z-40 flex h-(--editor-sheet-height) flex-col overflow-hidden rounded-t-2xl border-t pb-[env(safe-area-inset-bottom)] shadow-lg transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none md:start-auto md:top-0 md:h-auto md:w-(--editor-sidebar-width) md:rounded-none md:border-s md:border-t-0 md:pb-0 md:shadow-none",
        closing ? SIDEBAR_CLOSED_CLASS : SIDEBAR_OPEN_CLASS,
      )}
      data-page-chrome="editor"
      style={EDITOR_SHELL_STYLE}
    >
      <Activity mode={panel === "blocks" ? "visible" : "hidden"}>
        <div className={PANEL_BACK_CLASS}>
          <AvailableBlocksPanel />
        </div>
      </Activity>

      <Activity mode={panel === "blocks" ? "hidden" : "visible"}>
        <div className={PANEL_FORWARD_CLASS}>
          <EditorPropertiesPanel />
        </div>
      </Activity>

      <EditorSidebarFooter />
    </aside>
  );
};

export const EditorSidebar = ({
  closing,
  preview,
}: {
  closing: boolean;
  preview: boolean;
}): ReactElement => (
  <>
    <Activity mode={preview ? "hidden" : "visible"}>
      <EditorSidebarPanels closing={closing} />
    </Activity>

    <Activity mode={preview ? "visible" : "hidden"}>
      <EditorPreviewBar closing={closing} />
    </Activity>
  </>
);
