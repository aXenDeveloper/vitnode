import { PuzzlePieceIcon, RobotIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useTranslations } from "use-intl";

/** The node an action group hangs from: a plugin, or all actions at the root. */
export const ActionGroupHub = ({
  name,
  actions,
  runs,
  root = false,
  dim = false,
  lit = false,
}: {
  name: string;
  actions: number;
  runs: number;
  root?: boolean;
  dim?: boolean;
  lit?: boolean;
}) => {
  const t = useTranslations("admin.ai.overview.groups");
  const Icon = root ? RobotIcon : PuzzlePieceIcon;
  return (
    <div
      className={cn(
        "bg-card text-card-foreground relative flex min-w-0 items-center gap-2 rounded-xl p-2.5 ring-1 transition-[opacity,box-shadow] duration-200 motion-reduce:transition-none",
        lit ? "ring-primary/80" : "ring-border",
        dim && "opacity-50",
      )}
    >
      <span
        className={cn(
          "grid size-9 shrink-0 place-items-center rounded-full",
          root
            ? "bg-primary text-primary-foreground"
            : "bg-success-soft text-success",
        )}
      >
        <Icon weight="duotone" aria-hidden className="size-5" />
      </span>
      <div className="min-w-0">
        <div className="text-sm leading-tight font-semibold wrap-anywhere">
          {name}
        </div>
        <div className="text-muted-foreground text-xs tabular-nums">
          {t("actions", { count: actions })} · {t("runs", { count: runs })}
        </div>
      </div>
    </div>
  );
};
