import { FloppyDiskIcon, PencilSimpleIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { Coachmark } from "@/components/ui/coachmark";

import { useDashboardBoard } from "./board-context";
import { BoardToolbar } from "./layout-tools";

export const DashboardEditActions = () => {
  const t = useTranslations("admin.dashboard.widgets");
  const tGlobal = useTranslations("core.global");
  const { isEditing, setIsEditing } = useDashboardBoard();

  if (isEditing) return <BoardToolbar />;

  const edit = () => setIsEditing(true);

  return (
    <div className="flex items-center gap-2">
      <Coachmark
        action={{ label: t("edit"), onSelect: edit }}
        closeLabel={tGlobal("close")}
        description={t("panel.desc")}
        title={t("panel.title")}
        triggerLabel={`${tGlobal("field_tip")} · ${t("panel.title")}`}
      />
      <Button
        className="flex-1"
        onClick={edit}
        size="sm"
        variant="outline"
      >
        <PencilSimpleIcon aria-hidden weight="duotone" />
        {t("edit")}
      </Button>
    </div>
  );
};

export const DashboardPanelActions = () => {
  const t = useTranslations("admin.dashboard.widgets");
  const tGlobal = useTranslations("core.global");
  const { isDirty, isPending, onCancel, onSave } = useDashboardBoard();

  return (
    <div className="flex flex-col gap-3">
      <p
        className="text-muted-foreground flex items-center gap-2 text-sm leading-relaxed"
        role="status"
      >
        <span
          aria-hidden="true"
          className={cn(
            "size-2 shrink-0 rounded-full transition-colors duration-150",
            isDirty ? "bg-warn" : "bg-muted-foreground/40",
          )}
        />
        {isDirty ? t("status_unsaved") : t("status_clean")}
      </p>

      <div className="flex gap-2">
        <Button
          className="flex-1"
          disabled={isPending}
          onClick={onCancel}
          variant="outline"
        >
          {tGlobal("cancel")}
        </Button>

        <Button
          className="flex-1"
          disabled={isPending || !isDirty}
          isLoading={isPending}
          onClick={onSave}
        >
          <FloppyDiskIcon aria-hidden weight="duotone" />
          {tGlobal("save")}
        </Button>
      </div>
    </div>
  );
};
