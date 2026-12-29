import { cn } from "cn";
import { useTranslations } from "use-intl";

/** Shared frame keeps the lazy placeholder and the writing surface aligned. */
export const editorFrameClass =
  "bg-muted text-foreground relative w-full min-w-0 rounded-xl border p-1 pt-0 shadow-xs";
export const editorPanelClass =
  "bg-card text-card-foreground ring-border rounded-lg shadow-xs ring-1";

export const EditorSkeleton = ({ className }: { className?: string }) => {
  const t = useTranslations("core.global");

  return (
    <div
      aria-busy="true"
      className={cn(editorFrameClass, className)}
      data-slot="editor-skeleton"
    >
      <div
        aria-hidden
        className="flex h-10 items-center gap-2 overflow-hidden px-1"
      >
        <div className="bg-foreground/5 h-7 w-32 shrink-0 rounded-md" />
        {Array.from({ length: 10 }, (_, index) => (
          <div
            className="bg-foreground/5 size-6 shrink-0 rounded-sm"
            key={index}
          />
        ))}
      </div>
      <div className={cn(editorPanelClass, "min-h-40")} />
      <span className="sr-only" role="status">
        {t("loading")}
      </span>
    </div>
  );
};
