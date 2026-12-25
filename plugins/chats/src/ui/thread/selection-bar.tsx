import { CopyIcon, TrashIcon, XIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  TooltipGroup,
  TooltipWithContent,
} from "@vitnode/core/components/ui/tooltip";
import { useTranslations } from "use-intl";

/** Takes the composer's place while messages are being selected. */
export const SelectionBar = ({
  count,
  onCancel,
  onCopy,
  onDelete,
}: {
  count: number;
  onCancel: () => void;
  onCopy: () => void;
  onDelete: () => void;
}) => {
  const t = useTranslations("@vitnode/chats.thread.selection");

  return (
    <div
      aria-label={t("label")}
      className="flex shrink-0 items-center gap-2 border-t p-3 pointer-coarse:gap-4"
      role="toolbar"
    >
      <TooltipGroup>
        <TooltipWithContent text={t("cancel")}>
          <Button
            aria-label={t("cancel")}
            onClick={onCancel}
            size="icon-sm"
            variant="ghost"
          >
            <XIcon aria-hidden />
          </Button>
        </TooltipWithContent>
        <span className="flex-1 text-sm font-medium tabular-nums" role="status">
          {t("count", { count })}
        </span>
        <TooltipWithContent text={t("copy")}>
          <Button
            aria-label={t("copy")}
            disabled={count === 0}
            onClick={onCopy}
            size="icon-sm"
            variant="ghost"
          >
            <CopyIcon aria-hidden weight="duotone" />
          </Button>
        </TooltipWithContent>
        <TooltipWithContent text={t("delete")}>
          <Button
            aria-label={t("delete")}
            disabled={count === 0}
            onClick={onDelete}
            size="icon-sm"
            variant="destructive"
          >
            <TrashIcon aria-hidden weight="duotone" />
          </Button>
        </TooltipWithContent>
      </TooltipGroup>
    </div>
  );
};
