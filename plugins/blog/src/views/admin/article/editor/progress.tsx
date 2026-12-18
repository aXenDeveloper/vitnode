import { CheckIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";

/** A thin bar that fills to `done / total`; green when complete, `warn` when asked. */
export const ProgressMeter = ({
  className,
  done,
  total,
  warn = false,
}: {
  className?: string;
  done: number;
  total: number;
  warn?: boolean;
}) => (
  <div
    aria-hidden
    className={cn("bg-muted h-1.5 overflow-hidden rounded-full", className)}
  >
    <div
      className={cn(
        "h-full origin-left rounded-full transition-[scale,background-color] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
        warn ? "bg-warn" : done === total ? "bg-success" : "bg-primary",
      )}
      style={{ scale: `${total === 0 ? 1 : done / total} 1` }}
    />
  </div>
);

/** A round check that pops in (scale + fade) when `ok` turns on. */
export const CheckMark = ({ ok }: { ok: boolean }) => (
  <span
    aria-hidden
    className={cn(
      "grid size-5 shrink-0 place-items-center rounded-full transition-[background-color,box-shadow] duration-200 ease-out",
      ok
        ? "bg-primary text-primary-foreground"
        : "ring-foreground/20 ring-1 ring-inset",
    )}
  >
    <CheckIcon
      aria-hidden
      className={cn(
        "size-3 transition-[scale,opacity,filter] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-opacity",
        ok
          ? "scale-100 opacity-100 blur-none"
          : "scale-25 opacity-0 blur-[2px]",
      )}
      strokeWidth={3}
      weight="duotone"
    />
  </span>
);

export type TranslationState = "done" | "missing" | "outdated";

/** Filled when translated, amber when outdated, an empty ring when missing. */
export const LanguageDot = ({ status }: { status: TranslationState }) => (
  <span
    aria-hidden
    className={cn(
      "inline-block size-2 shrink-0 rounded-full",
      status === "done" && "bg-success",
      status === "outdated" && "bg-warn",
      status === "missing" && "ring-muted-foreground/60 ring-1 ring-inset",
    )}
  />
);
