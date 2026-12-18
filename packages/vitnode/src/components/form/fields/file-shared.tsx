import type { FileRejectionReason } from "@vitnode/api/lib/file-constraints";

import {
  ArrowCounterClockwiseIcon,
  FileIcon,
  SpinnerGapIcon,
  UploadIcon,
  WarningIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { fileFormatLabels } from "@vitnode/api/lib/file-constraints";
import { formatBytes } from "@vitnode/api/lib/format-bytes";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentMedia,
  AttachmentTitle,
} from "@/components/ui/attachment";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { Spinner } from "@/components/ui/spinner";

/**
 * A stored file as a file field shows it - what an upload resolves with and
 * what `file`/`files` props pass in. The field's own value is only `id`.
 */
export interface AutoFormFileValue {
  /** Image height in pixels, for the preview's layout. */
  height?: number;
  /** The stored file's id; this becomes the field value. */
  id: number;
  /** Decides whether the file is previewed as an image (`image/*`). */
  mimeType?: null | string;
  /** The file name shown to the user. */
  name: string;
  /** Size in bytes. */
  size: number;
  /** Where the file can be loaded from; `""` shows no image preview. */
  url: string;
  /** Image width in pixels, for the preview's layout. */
  width?: number;
}

export const fileRejectionReasonOf = (
  error: unknown,
): FileRejectionReason | undefined => {
  const reason = (error as null | { reason?: unknown })?.reason;

  return reason === "extension" || reason === "mimeType" || reason === "size"
    ? reason
    : undefined;
};

export const isImageFile = (file: AutoFormFileValue): boolean =>
  file.url !== "" && (file.mimeType ?? "").startsWith("image/");

/** One entry of what a file control should show: the id, and what is known of it. */
export interface ResolvedFormFile {
  file: AutoFormFileValue | null;
  id: number;
}

/** One positive integer, or `null` - the only thing a file value can be. */
const asFileId = (value: unknown): null | number =>
  typeof value === "number" && Number.isInteger(value) && value > 0
    ? value
    : null;

export const fileIdsOfFormValue = (value: unknown): number[] => {
  if (Array.isArray(value)) {
    return value.map(asFileId).filter((id): id is number => id !== null);
  }

  const id = asFileId(value);

  return id === null ? [] : [id];
};

export const resolveFormFiles = (
  value: unknown,
  known: readonly (AutoFormFileValue | null | undefined)[],
): ResolvedFormFile[] => {
  const byId = new Map(
    known
      .filter((file): file is AutoFormFileValue => !!file)
      .map(file => [file.id, file]),
  );

  return fileIdsOfFormValue(value).map(id => ({
    file: byId.get(id) ?? null,
    id,
  }));
};

export const useUploadFailureMessage = (): ((args: {
  attempted: File | undefined;
  error: unknown;
  formats: readonly string[];
  maxBytes: number;
}) => null | string) => {
  const t = useTranslations("core.global.file");

  return React.useCallback(
    ({ attempted, error, formats, maxBytes }) => {
      if (!(error instanceof Error)) return null;

      const reason = fileRejectionReasonOf(error);

      if (reason === "size" && attempted) {
        return t("errors.too_large", {
          max: formatBytes(maxBytes),
          size: formatBytes(attempted.size),
        });
      }
      if (reason !== undefined && attempted) {
        return t("errors.wrong_format", {
          formats: formats.join(", "),
          value:
            reason === "mimeType" && attempted.type !== ""
              ? attempted.type
              : attempted.name,
        });
      }

      return error.message;
    },
    [t],
  );
};

interface FileConstraintsProps {
  allowedExtensions?: readonly string[];
  allowedMimeTypes?: readonly string[];
  count?: { max: number; used: number };
  maxBytes: number;
}

const useFileConstraintParts = ({
  allowedExtensions,
  allowedMimeTypes,
  count,
  maxBytes,
}: FileConstraintsProps) => {
  const t = useTranslations("core.global.file");
  const formats = fileFormatLabels({
    allowedExtensions,
    allowedMimeTypes,
    maxBytes,
  });

  return {
    count: count ? t("count", { max: count.max, used: count.used }) : null,
    formats: formats.length > 0 ? formats.join(", ") : t("any_format"),
    maxSize: t("max_size", { size: formatBytes(maxBytes) }),
  };
};

export const FileConstraintsLine = (props: FileConstraintsProps) => {
  const parts = useFileConstraintParts(props);

  return (
    <div className="text-muted-foreground flex flex-col gap-0.5 text-xs">
      <span data-slot="file-formats">{parts.formats}</span>
      <span data-slot="file-max-size">
        {parts.maxSize}
        {parts.count ? ` · ${parts.count}` : null}
      </span>
    </div>
  );
};

const FileConstraintsHint = (props: FileConstraintsProps) => {
  const parts = useFileConstraintParts(props);

  return (
    <>
      <span data-slot="file-formats">{parts.formats}</span>
      {" · "}
      <span className="whitespace-nowrap" data-slot="file-max-size">
        {parts.maxSize}
      </span>
      {parts.count ? (
        <>
          {" · "}
          <span
            className="whitespace-nowrap tabular-nums"
            data-slot="file-count"
          >
            {parts.count}
          </span>
        </>
      ) : null}
    </>
  );
};

const carriesFiles = (event: React.DragEvent) =>
  [...event.dataTransfer.types].includes("Files");

const UploadProgress = ({
  label,
  progress,
}: {
  label: string;
  progress: number;
}) => {
  const percent = Math.round(progress * 100);

  return (
    <div className="flex w-full items-center gap-2" data-slot="file-progress">
      <Progress aria-label={label} className="flex-1" value={percent} />
      <span className="text-muted-foreground w-9 shrink-0 text-end text-xs tabular-nums">
        {percent}%
      </span>
    </div>
  );
};

/**
 * The drop target of the file fields: a large surface that opens the file
 * picker on click and accepts files dragged onto it. `constraints` prints the
 * accepted formats and size limit inside it; while `pending` it shows upload
 * progress and an optional cancel button instead.
 */
export const FileDropzone = ({
  accept,
  compact = false,
  constraints,
  disabled,
  disabledLabel,
  multiple = false,
  onCancel,
  onPick,
  pending,
  progress = null,
  promptLabel,
  state,
}: {
  accept?: string;
  /** One row (icon, prompt and hint side by side) instead of a centred block. */
  compact?: boolean;
  /** Accepted formats, size limit and optional count, printed under the prompt. */
  constraints?: FileConstraintsProps;
  disabled?: boolean;
  /** The prompt while `disabled`, such as a limit being reached. */
  disabledLabel?: string;
  multiple?: boolean;
  onCancel?: () => void;
  onPick: (files: File[]) => void;
  pending: boolean;
  progress?: null | number;
  promptLabel: string;
  state: "done" | "error" | "idle" | "uploading";
}) => {
  const t = useTranslations("core.global.file");
  const inputRef = React.useRef<HTMLInputElement>(null);
  const dragDepthRef = React.useRef(0);
  const [isDragging, setIsDragging] = React.useState(false);
  const isInteractive = !disabled && !pending;

  const pick = (list: FileList | null) => {
    if (!isInteractive) return;

    const files = [...(list ?? [])];
    if (files.length > 0) onPick(files);
  };

  const dragProps = {
    onDragEnter: (event: React.DragEvent) => {
      if (!carriesFiles(event)) return;

      event.preventDefault();
      dragDepthRef.current += 1;
      if (isInteractive) setIsDragging(true);
    },
    onDragLeave: (event: React.DragEvent) => {
      if (!carriesFiles(event)) return;

      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) setIsDragging(false);
    },
    onDragOver: (event: React.DragEvent) => {
      if (!carriesFiles(event)) return;

      event.preventDefault();
      event.dataTransfer.dropEffect = isInteractive ? "copy" : "none";
    },
    onDrop: (event: React.DragEvent) => {
      event.preventDefault();
      dragDepthRef.current = 0;
      setIsDragging(false);
      pick(event.dataTransfer.files);
    },
  };

  const surfaceClassName = cn(
    "group/dropzone bg-muted/60 ease-fluid flex w-full rounded-2xl p-1.5 text-start transition-[scale,background-color] duration-200 outline-none motion-reduce:transition-none",
    "focus-visible:ring-ring/50 focus-visible:ring-3",
    isInteractive && "hover:bg-muted cursor-pointer",
    isDragging && "bg-muted scale-101 motion-reduce:scale-100",
    disabled && "cursor-not-allowed",
  );
  const frameClassName = cn(
    "border-border ease-fluid flex min-w-0 flex-1 items-center rounded-xl border border-dashed transition-colors duration-200 motion-reduce:transition-none",
    compact
      ? "flex-row gap-3 px-3 py-2.5"
      : "min-h-48 flex-col justify-center gap-3 p-6 text-center",
    isInteractive && "group-hover/dropzone:border-muted-foreground/40",
    isDragging && "border-primary group-hover/dropzone:border-primary",
    state === "error" && !isDragging && "border-destructive/40",
  );
  const iconClassName = cn(
    "bg-background text-foreground ease-fluid flex shrink-0 items-center justify-center rounded-full shadow-xs ring-1 ring-black/8 transition-[translate,scale,background-color,color] duration-200 motion-reduce:transition-none dark:ring-white/10 [&_svg]:size-4",
    compact ? "size-9" : "size-11",
    isDragging &&
      "bg-primary text-primary-foreground -translate-y-1 scale-110 motion-reduce:translate-y-0 motion-reduce:scale-100",
    disabled && "text-muted-foreground",
  );
  const textClassName = cn(
    "flex min-w-0 flex-col gap-1",
    compact ? "flex-1" : "items-center",
  );
  const hintClassName =
    "text-muted-foreground text-xs leading-relaxed text-pretty";

  if (pending) {
    return (
      <div
        aria-busy
        className={surfaceClassName}
        data-slot="file-dropzone"
        {...dragProps}
      >
        <div className={frameClassName}>
          <span aria-hidden className={iconClassName}>
            <SpinnerGapIcon
              aria-hidden
              className="text-muted-foreground animate-spin motion-reduce:animate-none"
              weight="duotone"
            />
          </span>
          <div className={cn(textClassName, "w-full max-w-xs")}>
            <span className="text-sm font-medium">{t("uploading")}</span>
            {progress !== null && (
              <UploadProgress label={t("uploading")} progress={progress} />
            )}
          </div>
          {!!onCancel && (
            <Button
              onClick={onCancel}
              size="sm"
              type="button"
              variant="outline"
            >
              {t("cancel_upload")}
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      <input
        accept={accept}
        className="hidden"
        data-slot="file-input"
        disabled={!isInteractive}
        multiple={multiple}
        onChange={event => {
          pick(event.target.files);
          event.target.value = "";
        }}
        ref={inputRef}
        tabIndex={-1}
        type="file"
      />
      <button
        // Not `disabled`: a disabled button drops drag events, and the browser
        // would then open a dropped file in place of the page.
        aria-disabled={disabled ? true : undefined}
        className={surfaceClassName}
        data-dragging={isDragging ? "" : undefined}
        data-slot="file-dropzone"
        onClick={() => {
          if (isInteractive) inputRef.current?.click();
        }}
        type="button"
        {...dragProps}
      >
        <span className={frameClassName}>
          <span aria-hidden className={iconClassName}>
            <UploadIcon aria-hidden weight="duotone" />
          </span>
          <span className={textClassName}>
            <span className="text-sm font-medium text-balance">
              {disabled && disabledLabel ? disabledLabel : promptLabel}
            </span>
            {!!constraints && (
              <span className={hintClassName}>
                <FileConstraintsHint {...constraints} />
              </span>
            )}
          </span>
        </span>
      </button>
    </>
  );
};

const FileCardLeading = ({ children }: { children?: React.ReactNode }) => (
  <div
    className="flex shrink-0 items-center self-center"
    data-slot="attachment-leading"
  >
    {children}
  </div>
);

export const FileCard = ({
  children,
  file,
  leading,
  state = "done",
}: {
  children?: React.ReactNode;
  file: AutoFormFileValue;
  leading?: React.ReactNode;
  state?: "done" | "error" | "idle" | "uploading";
}) => (
  <Attachment className="w-full" state={state}>
    {!!leading && <FileCardLeading>{leading}</FileCardLeading>}
    <AttachmentMedia variant={isImageFile(file) ? "image" : "icon"}>
      {isImageFile(file) ? (
        <img alt="" decoding="async" loading="lazy" src={file.url} />
      ) : (
        <FileIcon aria-hidden weight="duotone" />
      )}
    </AttachmentMedia>
    <AttachmentContent>
      <AttachmentTitle>{file.name}</AttachmentTitle>
      {file.size > 0 && (
        <AttachmentDescription>{formatBytes(file.size)}</AttachmentDescription>
      )}
    </AttachmentContent>
    {!!children && <AttachmentActions>{children}</AttachmentActions>}
  </Attachment>
);

export const FileCardSkeleton = ({
  className,
  leading,
  name,
  onCancel,
  progress = null,
  size,
  style,
}: {
  className?: string;
  leading?: React.ReactNode;
  name: string;
  onCancel?: () => void;
  progress?: null | number;
  size: number;
  style?: React.CSSProperties;
}) => {
  const t = useTranslations("core.global.file");
  const percent = progress === null ? null : Math.round(progress * 100);

  return (
    <Attachment
      className={cn("isolate w-full", className)}
      state="uploading"
      style={style}
    >
      {percent !== null && (
        <span
          aria-hidden
          className="absolute inset-0 -z-10 overflow-hidden rounded-xl"
        >
          <span
            className="bg-primary/10 ease-fluid block h-full w-full origin-left transition-transform duration-300 motion-reduce:transition-none rtl:origin-right"
            data-slot="file-progress-fill"
            style={{ transform: `scaleX(${progress})` }}
          />
        </span>
      )}
      {!!leading && <FileCardLeading>{leading}</FileCardLeading>}
      <AttachmentMedia>
        <FileIcon aria-hidden weight="duotone" />
      </AttachmentMedia>
      <AttachmentContent>
        <AttachmentTitle>{name}</AttachmentTitle>
        <AttachmentDescription>
          {t("uploading")} · {formatBytes(size)}
        </AttachmentDescription>
      </AttachmentContent>
      <AttachmentActions className="gap-1">
        {percent === null ? (
          <Spinner aria-label={t("uploading")} className="mx-1.5" />
        ) : (
          <span
            aria-label={t("upload_progress_named", { name })}
            aria-valuemax={100}
            aria-valuemin={0}
            aria-valuenow={percent}
            className="text-muted-foreground w-10 text-end text-xs tabular-nums"
            role="progressbar"
          >
            <SlidingNumber value={percent} />%
          </span>
        )}
        {!!onCancel && (
          <AttachmentAction
            aria-label={t("cancel_upload_named", { name })}
            onClick={onCancel}
            type="button"
          >
            <XIcon aria-hidden weight="duotone" />
          </AttachmentAction>
        )}
      </AttachmentActions>
    </Attachment>
  );
};

export const FileCardFailed = ({
  leading,
  message,
  name,
  onDismiss,
  onRetry,
}: {
  leading?: React.ReactNode;
  message: string;
  name: string;
  onDismiss: () => void;
  onRetry: () => void;
}) => {
  const t = useTranslations("core.global.file");

  return (
    <Attachment className="bg-destructive/5 w-full" state="error">
      {!!leading && <FileCardLeading>{leading}</FileCardLeading>}
      <AttachmentMedia>
        <WarningIcon aria-hidden weight="duotone" />
      </AttachmentMedia>
      <AttachmentContent>
        <AttachmentTitle>{name}</AttachmentTitle>
        <AttachmentDescription
          className="leading-relaxed text-pretty whitespace-normal"
          role="alert"
        >
          {message}
        </AttachmentDescription>
      </AttachmentContent>
      <AttachmentActions className="gap-1">
        <AttachmentAction
          aria-label={t("retry_named", { name })}
          onClick={onRetry}
          type="button"
        >
          <ArrowCounterClockwiseIcon aria-hidden weight="duotone" />
        </AttachmentAction>
        <AttachmentAction
          aria-label={t("dismiss_named", { name })}
          onClick={onDismiss}
          type="button"
        >
          <XIcon aria-hidden weight="duotone" />
        </AttachmentAction>
      </AttachmentActions>
    </Attachment>
  );
};

export const FileError = ({
  action,
  children,
}: {
  action?: React.ReactNode;
  children: React.ReactNode;
}) => (
  <div className="flex flex-wrap items-center gap-2" data-slot="file-error">
    <p
      className="text-destructive flex flex-1 items-start gap-1.5 text-sm"
      role="alert"
    >
      <WarningIcon
        aria-hidden
        className="mt-0.5 size-4 shrink-0"
        weight="duotone"
      />
      <span>{children}</span>
    </p>
    {action}
  </div>
);
