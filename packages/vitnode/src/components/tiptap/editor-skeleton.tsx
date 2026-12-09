import { cn } from "cn";
import { useTranslations } from "use-intl";

export const EditorSkeleton = ({ className }: { className?: string }) => {
  const t = useTranslations("core.global");

  return (
    <div
      aria-busy="true"
      className={cn(
        "bg-card flex w-full flex-col rounded-md border shadow-xs",
        className,
      )}
      data-slot="editor-skeleton"
    >
      {/* The mounted editor's sizes: a 41px toolbar over a `min-h-40` body. */}
      <div className="bg-muted/40 h-10.25 shrink-0 rounded-t-md border-b" />
      <div className="min-h-40" />
      <span className="sr-only" role="status">
        {t("loading")}
      </span>
    </div>
  );
};
