import type { FileRejectionReason } from "@vitnode/api/lib/file-constraints";

import {
  ArrowCounterClockwiseIcon,
  CheckIcon,
  UploadIcon,
  WarningIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { fileFormatLabels } from "@vitnode/api/lib/file-constraints";
import { formatBytes } from "@vitnode/api/lib/format-bytes";
import { cn } from "cn";
import { AnimatePresence, useIsPresent, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { useTranslations } from "use-intl";

import { MotionFeatures } from "@/components/motion-features";
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentFileIcon,
  AttachmentMedia,
  AttachmentTitle,
} from "@/components/ui/attachment";
import { Card, CardFooter, CardPanel } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { SlidingNumber } from "@/components/ui/sliding-number";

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

/** An upload that failed for a reason worth showing: its message, translated. */
export class FileUploadMessageError extends Error {}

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
      if (error instanceof FileUploadMessageError) return error.message;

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

      return t("errors.upload_failed");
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
    count: count
      ? t.rich("count", {
          max: count.max,
          used: count.used,
          number: () => <SlidingNumber value={count.used} />,
        })
      : null,
    formats: formats.length > 0 ? formats.join(", ") : t("any_format"),
    maxSize: t("max_size", {
      size: formatBytes(maxBytes).replace(" ", "\u00a0"),
    }),
  };
};

export const FileConstraintsLine = (props: FileConstraintsProps) => {
  const parts = useFileConstraintParts(props);

  return (
    <div className="text-muted-foreground flex flex-col gap-0.5 text-xs">
      <span data-slot="file-formats">{parts.formats}</span>
      <span data-slot="file-max-size">
        {parts.maxSize}
        {parts.count ? <> · {parts.count}</> : null}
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
      <span data-slot="file-max-size">{parts.maxSize}</span>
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

const UploadSheets = ({
  formats,
  compact,
}: {
  compact: boolean;
  formats: string[];
}) => {
  const left = formats[0] ?? "PDF";
  const right = formats[1] ?? (formats.length ? left : "PNG");

  return (
    <span
      aria-hidden
      className={cn(
        "pointer-events-none grid h-14 w-20 shrink-0 place-items-center *:col-start-1 *:row-start-1",
        compact && "h-11 w-14 scale-80",
      )}
    >
      <AttachmentFileIcon
        className="ease-fluid -translate-x-3.5 translate-y-1 -rotate-10 transition-transform duration-200 motion-safe:group-hover/dropzone:-translate-x-4.5 motion-safe:group-hover/dropzone:-rotate-16 motion-safe:group-data-dragging/dropzone:-translate-x-6 motion-safe:group-data-dragging/dropzone:-rotate-24 motion-reduce:transition-none"
        name={`file.${left}`}
      />
      <AttachmentFileIcon
        className="ease-fluid translate-x-3.5 translate-y-1 rotate-10 transition-transform duration-200 motion-safe:group-hover/dropzone:translate-x-4.5 motion-safe:group-hover/dropzone:rotate-16 motion-safe:group-data-dragging/dropzone:translate-x-6 motion-safe:group-data-dragging/dropzone:rotate-24 motion-reduce:transition-none"
        name={`file.${right}`}
      />
      <span className="bg-card text-card-foreground border-input ease-fluid group-data-dragging/dropzone:border-primary group-data-dragging/dropzone:bg-primary group-data-dragging/dropzone:text-primary-foreground relative grid h-11 w-9 place-items-center rounded-md border shadow-xs transition-[translate,scale,background-color,color,border-color] duration-200 motion-safe:group-hover/dropzone:-translate-y-0.5 motion-safe:group-data-dragging/dropzone:-translate-y-1.5 motion-safe:group-data-dragging/dropzone:scale-105 motion-reduce:transition-none">
        <UploadIcon aria-hidden className="size-4" weight="duotone" />
      </span>
    </span>
  );
};

/** The localized prompt highlights the picker action without nesting another button. */
export const FilePickerPrompt = ({
  multiple = false,
}: {
  multiple?: boolean;
}) => {
  const t = useTranslations("core.global.file");

  return (
    <>
      {t.rich(multiple ? "drop_many" : "drop", {
        browse: text => (
          <span className="text-primary dark:text-foreground underline-offset-4 group-hover/dropzone:underline dark:underline">
            {text}
          </span>
        ),
      })}
    </>
  );
};

const FileSection = ({ children }: { children: React.ReactNode }) => {
  const present = useIsPresent();
  const reduced = useReducedMotion();
  const closed = reduced
    ? { opacity: 0 }
    : { gridTemplateRows: "0fr", opacity: 0 };

  return (
    <m.div
      animate={{ gridTemplateRows: "1fr", opacity: 1 }}
      className="grid min-w-0"
      exit={{ ...closed, transition: { duration: 0.15, ease: "easeOut" } }}
      inert={!present || undefined}
      initial={closed}
      transition={{ duration: 0.2, ease: "easeOut" }}
    >
      <div className="min-h-0 overflow-clip">{children}</div>
    </m.div>
  );
};

type FileControlState = "done" | "error" | "idle" | "uploading";

/** The dashed area that opens the picker; while `active` it says to release. */
const DropzoneButton = ({
  active,
  compact,
  constraints,
  disabled,
  onBrowse,
  prompt,
  state,
}: {
  /** Files are being dragged over it. */
  active: boolean;
  compact: boolean;
  constraints?: FileConstraintsProps;
  disabled?: boolean;
  onBrowse: () => void;
  prompt: React.ReactNode;
  state: FileControlState;
}) => {
  const t = useTranslations("core.global.file");
  const hintId = React.useId();
  const promptId = React.useId();
  const formats = constraints ? fileFormatLabels(constraints) : [];

  return (
    <button
      aria-describedby={constraints ? hintId : undefined}
      aria-disabled={disabled}
      aria-labelledby={promptId}
      className={cn(
        "bg-muted/30 text-foreground ease-fluid border-input focus-visible:outline-ring flex w-full min-w-0 items-center rounded-md border border-dashed transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 motion-reduce:transition-none [&>*]:pointer-events-none",
        compact
          ? "gap-2 px-2 py-2.5 text-start"
          : "min-h-38 flex-col justify-center gap-2 px-3 py-5 text-center",
        disabled
          ? "text-muted-foreground cursor-not-allowed"
          : "group/dropzone hover:border-muted-foreground/60 hover:bg-muted/60 cursor-pointer",
        state === "error" && !active && "border-destructive/50",
        active &&
          "border-primary bg-primary/5 hover:border-primary hover:bg-primary/5",
      )}
      data-dragging={active ? "" : undefined}
      data-slot="file-dropzone"
      data-state={state}
      onClick={onBrowse}
      type="button"
    >
      <UploadSheets compact={compact} formats={formats} />
      <span className="flex max-w-full min-w-0 flex-col gap-1">
        <span
          className="grid items-center text-sm font-medium text-balance *:col-start-1 *:row-start-1"
          id={promptId}
        >
          <span
            aria-hidden={active}
            className={cn(
              "ease-fluid transition-opacity duration-150",
              active && "opacity-0",
            )}
          >
            {prompt}
          </span>
          <span
            aria-hidden={!active}
            className={cn(
              "text-primary ease-fluid transition-opacity duration-150",
              !active && "opacity-0",
            )}
          >
            {t("release")}
          </span>
        </span>
        {constraints && (
          <span
            className="text-muted-foreground text-xs leading-relaxed text-pretty wrap-anywhere"
            id={hintId}
          >
            <FileConstraintsHint {...constraints} />
          </span>
        )}
      </span>
    </button>
  );
};

/**
 * A file picker with a framed drop target. The optional children are upload
 * rows, with a summary in the footer. While pending it only accepts cancellation.
 */
export const FileDropzone = ({
  accept,
  children,
  compact = false,
  constraints,
  disabled,
  disabledLabel,
  footer,
  multiple = false,
  onCancel,
  onPick,
  pending,
  pendingFile,
  progress = null,
  promptLabel,
  state,
}: {
  accept?: string;
  children?: React.ReactNode;
  /** One row (icon, prompt and hint side by side) instead of a centred block. */
  compact?: boolean;
  /** Accepted formats, size limit and optional count, printed under the prompt. */
  constraints?: FileConstraintsProps;
  disabled?: boolean;
  /** The prompt while disabled, such as a limit being reached. */
  disabledLabel?: string;
  footer?: React.ReactNode;
  multiple?: boolean;
  onCancel?: () => void;
  onPick: (files: File[]) => void;
  pending: boolean;
  pendingFile?: File;
  progress?: null | number;
  promptLabel: React.ReactNode;
  state: FileControlState;
}) => {
  const t = useTranslations("core.global.file");
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = React.useState(false);
  const interactive = !disabled && !pending;
  const active = interactive && dragging;

  const pick = (list: FileList | null) => {
    if (interactive && list?.length) onPick([...list]);
  };

  const handleDrag = (event: React.DragEvent) => {
    if (!carriesFiles(event)) return;

    event.preventDefault();
    event.dataTransfer.dropEffect = interactive ? "copy" : "none";
    setDragging(interactive);
  };

  return (
    <MotionFeatures>
      <Card className="w-full" variant="secondary">
        <CardPanel className="p-1.5">
          <div
            className="min-w-0"
            onDragEnter={handleDrag}
            onDragLeave={event => {
              if (
                event.relatedTarget instanceof Node &&
                event.currentTarget.contains(event.relatedTarget)
              )
                return;
              setDragging(false);
            }}
            onDragOver={handleDrag}
            onDrop={event => {
              event.preventDefault();
              setDragging(false);
              pick(event.dataTransfer.files);
            }}
          >
            <input
              accept={accept}
              className="hidden"
              data-slot="file-input"
              disabled={!interactive}
              multiple={multiple}
              onChange={event => {
                pick(event.target.files);
                event.target.value = "";
              }}
              ref={inputRef}
              tabIndex={-1}
              type="file"
            />
            {pending ? (
              <div
                aria-busy
                className={cn("grid items-center", !compact && "min-h-38")}
                data-slot="file-dropzone"
              >
                <FileCardSkeleton
                  name={pendingFile?.name ?? t("uploading")}
                  onCancel={onCancel}
                  progress={progress}
                  size={pendingFile?.size ?? 0}
                />
              </div>
            ) : (
              <DropzoneButton
                active={active}
                compact={compact}
                constraints={constraints}
                disabled={disabled}
                onBrowse={() => {
                  if (interactive) inputRef.current?.click();
                }}
                prompt={disabled && disabledLabel ? disabledLabel : promptLabel}
                state={state}
              />
            )}
            <AnimatePresence initial={false}>
              {children && <FileSection key="rows">{children}</FileSection>}
            </AnimatePresence>
          </div>
        </CardPanel>
        <AnimatePresence initial={false}>
          {footer && (
            <FileSection key="summary">
              <CardFooter className="block py-1 text-sm">{footer}</CardFooter>
            </FileSection>
          )}
        </AnimatePresence>
      </Card>
    </MotionFeatures>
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

const rowClassName =
  "w-full min-w-0 flex-nowrap gap-2 rounded-none border-0 shadow-none has-data-[slot=attachment-media]:px-2 has-data-[slot=attachment-media]:py-2.5";

const FileMedia = ({ name, image }: { image?: string; name: string }) => (
  <AttachmentMedia
    className={cn(
      "w-9",
      !image &&
        "bg-transparent group-data-[state=error]/attachment:bg-transparent",
    )}
    variant={image ? "image" : "icon"}
  >
    {image ? (
      <img alt="" decoding="async" loading="lazy" src={image} />
    ) : (
      <AttachmentFileIcon name={name} />
    )}
  </AttachmentMedia>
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
  <Attachment
    className={cn(
      rowClassName,
      "rounded-lg border in-data-[slot=file-list]:rounded-none in-data-[slot=file-list]:border-0",
    )}
    state={state}
  >
    {!!leading && <FileCardLeading>{leading}</FileCardLeading>}
    <FileMedia
      image={isImageFile(file) ? file.url : undefined}
      name={file.name}
    />
    <AttachmentContent>
      <div className="flex items-center gap-1.5">
        <AttachmentTitle>{file.name}</AttachmentTitle>
        {state === "done" && (
          <CheckIcon
            aria-hidden
            className="text-muted-foreground size-3 shrink-0"
          />
        )}
      </div>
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
  secondsLeft,
  size,
  style,
}: {
  className?: string;
  leading?: React.ReactNode;
  name: string;
  onCancel?: () => void;
  progress?: null | number;
  secondsLeft?: number;
  size: number;
  style?: React.CSSProperties;
}) => {
  const t = useTranslations("core.global.file");
  const percent = progress === null ? null : Math.round(progress * 100);

  return (
    <Attachment
      className={cn(rowClassName, className)}
      state="uploading"
      style={style}
    >
      {!!leading && <FileCardLeading>{leading}</FileCardLeading>}
      <FileMedia name={name} />
      <AttachmentContent className="@container/upload">
        <AttachmentTitle>{name}</AttachmentTitle>
        <AttachmentDescription>
          {percent === null ? (
            t("uploading")
          ) : (
            // Plain on purpose: it changes too often to roll like other numbers.
            <span className="tabular-nums">{`${percent}%`}</span>
          )}
          {size > 0 && (
            <span className="hidden @min-[8rem]/upload:inline">
              {" "}
              · {formatBytes(size)}
            </span>
          )}
          {secondsLeft !== undefined && (
            <span className="hidden @min-[13rem]/upload:inline">
              {" · "}
              {secondsLeft < 1
                ? t("finishing")
                : t.rich("remaining", {
                    seconds: secondsLeft,
                    number: () => <SlidingNumber value={secondsLeft} />,
                  })}
            </span>
          )}
        </AttachmentDescription>
        <Progress
          aria-label={t("upload_progress_named", { name })}
          className="mt-1.5 *:data-[slot=progress-track]:h-1"
          value={percent}
        />
      </AttachmentContent>
      {!!onCancel && (
        <AttachmentActions>
          <AttachmentAction
            aria-label={t("cancel_upload_named", { name })}
            onClick={onCancel}
            type="button"
          >
            <XIcon aria-hidden />
          </AttachmentAction>
        </AttachmentActions>
      )}
    </Attachment>
  );
};

export const FileCardFailed = ({
  leading,
  message,
  name,
  onDismiss,
  onRetry,
  progress,
}: {
  leading?: React.ReactNode;
  message: string;
  name: string;
  onDismiss: () => void;
  onRetry?: () => void;
  progress?: null | number;
}) => {
  const t = useTranslations("core.global.file");

  return (
    <Attachment className={rowClassName} state="error">
      {!!leading && <FileCardLeading>{leading}</FileCardLeading>}
      <FileMedia name={name} />
      <AttachmentContent role="alert">
        <AttachmentTitle>{name}</AttachmentTitle>
        <AttachmentDescription className="text-destructive leading-relaxed text-pretty wrap-anywhere whitespace-normal">
          {message}
        </AttachmentDescription>
        {progress != null && progress > 0 && (
          <span
            aria-hidden
            className="bg-foreground/10 mt-1.5 block h-1 overflow-hidden rounded-full"
          >
            <span
              className="bg-destructive block size-full origin-left rounded-full rtl:origin-right"
              style={{ transform: `scaleX(${progress})` }}
            />
          </span>
        )}
      </AttachmentContent>
      <AttachmentActions className="gap-1">
        {onRetry && (
          <AttachmentAction
            aria-label={t("retry_named", { name })}
            onClick={onRetry}
            type="button"
          >
            <ArrowCounterClockwiseIcon aria-hidden />
          </AttachmentAction>
        )}
        <AttachmentAction
          aria-label={t("dismiss_named", { name })}
          onClick={onDismiss}
          type="button"
        >
          <XIcon aria-hidden />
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
      className="text-destructive flex min-w-0 flex-1 items-start gap-1.5 text-sm wrap-anywhere"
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
