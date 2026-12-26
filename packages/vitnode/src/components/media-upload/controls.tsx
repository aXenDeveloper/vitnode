import type { MediaPolicy } from "@vitnode/api/lib/media-policy";

import {
  ArrowClockwiseIcon,
  CheckIcon,
  CopyIcon,
  FileArrowUpIcon,
  FoldersIcon,
  PauseIcon,
  PlayIcon,
  UploadSimpleIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { formatBytes } from "@vitnode/api/lib/format-bytes";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { SlidingNumber } from "@/components/ui/sliding-number";

import { createMediaQueue, type MediaUpload, type Transfer } from "./queue";

const queue = createMediaQueue();
const toastId = "vitnode-media-uploads";
const reset = () => {
  queue.clear();
  toast.dismiss(toastId);
  window.removeEventListener("vitnode:identity-reset", reset);
};
const cancel = (id: number) => {
  queue.cancel(id);
  if (!queue.snapshot().rows.length) reset();
};

const TransferItem = ({ row }: { row: Transfer }) => {
  const t = useTranslations("core.global.file");
  const { id, name, state, status } = row;
  const done = state === "done";
  const failed = state === "failed";
  const duplicate = state === "duplicate";
  return (
    <li className="flex flex-col gap-1 py-1">
      <div className="flex items-center gap-1">
        {done ? (
          <CheckIcon aria-hidden className="text-success size-4" />
        ) : (
          <FileArrowUpIcon aria-hidden className="size-4" weight="duotone" />
        )}
        <p className="min-w-0 flex-1 truncate text-sm" title={name}>
          {name}
        </p>
        {failed && (
          <Button
            aria-label={t("retry_named", { name })}
            onClick={() => queue.retry(id)}
            size="icon-sm"
            type="button"
            variant="ghost"
          >
            <ArrowClockwiseIcon aria-hidden />
          </Button>
        )}
        <Button
          aria-label={t(
            done || failed || duplicate
              ? "dismiss_named"
              : "cancel_upload_named",
            { name },
          )}
          onClick={() => cancel(id)}
          size="icon-sm"
          type="button"
          variant="ghost"
        >
          <XIcon aria-hidden />
        </Button>
      </div>
      {state === "queued" && (
        <span className="text-muted-foreground text-xs">{t("queued")}</span>
      )}
      {state === "uploading" && (
        <>
          <Progress aria-label={name} value={row.progress * 100} />
          <span className="text-muted-foreground text-xs">
            {row.progress >= 1
              ? t("finishing")
              : t("speed", {
                  speed: formatBytes(row.bytesPerSecond),
                  seconds: row.secondsLeft,
                })}
          </span>
        </>
      )}
      {failed && (
        <p className="text-destructive text-sm" role="alert">
          {t(
            status === 403
              ? "denied"
              : status === 413
                ? "upload_size"
                : status === 429
                  ? "slow_down"
                  : "errors.upload_failed",
          )}
        </p>
      )}
      {duplicate && (
        <>
          <p className="text-muted-foreground text-sm">
            {t("duplicate_found")}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => queue.reuse(id)}
              size="sm"
              type="button"
              variant="outline"
            >
              <CheckIcon aria-hidden />
              {t("keep_existing")}
            </Button>
            <Button
              onClick={() => queue.retry(id)}
              size="sm"
              type="button"
              variant="ghost"
            >
              <CopyIcon aria-hidden weight="duotone" />
              {t("save_copy")}
            </Button>
          </div>
        </>
      )}
    </li>
  );
};

const MediaTransfers = () => {
  const t = useTranslations("core.global.file");
  const { rows, paused } = React.useSyncExternalStore(
    queue.subscribe,
    queue.snapshot,
    queue.snapshot,
  );
  const completed = rows.filter(row => row.state === "done").length;
  const finished = rows.length > 0 && rows.length === completed;
  React.useEffect(() => {
    if (!finished) return;
    const timer = window.setTimeout(reset, 4000);
    return () => window.clearTimeout(timer);
  }, [finished]);
  if (!rows.length) return null;
  return (
    <section
      aria-label={t("transfers")}
      className="flex w-full min-w-0 flex-col gap-2"
    >
      <div className="flex items-center gap-1">
        <p
          className="flex flex-1 flex-wrap items-center gap-1 text-sm font-medium"
          role="status"
        >
          {t("transfers")} <SlidingNumber value={completed} /> /{" "}
          <SlidingNumber value={rows.length} />
        </p>
        {(paused ||
          rows.some(
            row =>
              row.state === "queued" ||
              (row.multipart && row.state === "uploading"),
          )) && (
          <Button
            aria-label={t(paused ? "resume" : "pause")}
            onClick={() => queue.setPaused(!paused)}
            size="icon-sm"
            title={t(paused ? "resume" : "pause")}
            type="button"
            variant="ghost"
          >
            {paused ? (
              <PlayIcon aria-hidden weight="duotone" />
            ) : (
              <PauseIcon aria-hidden weight="duotone" />
            )}
          </Button>
        )}
        {finished && (
          <Button
            aria-label={t("dismiss_queue")}
            onClick={reset}
            size="icon-sm"
            type="button"
            variant="ghost"
          >
            <XIcon aria-hidden />
          </Button>
        )}
      </div>
      <ul className="max-h-[45dvh] divide-y overflow-y-auto overscroll-contain">
        {rows.map(row => (
          <TransferItem key={row.id} row={row} />
        ))}
      </ul>
    </section>
  );
};

const enqueue = (jobs: MediaUpload[]) => {
  if (!jobs.length) return;
  window.addEventListener("vitnode:identity-reset", reset);
  queue.add(jobs);
  toast.custom(() => <MediaTransfers />, {
    id: toastId,
    duration: Infinity,
    dismissible: false,
  });
};

/** Queue a replacement or a single new library upload. */
export const queueMediaUpload = (upload: MediaUpload) => enqueue([upload]);

interface ControlsProps {
  admin: boolean;
  folderId: number | null;
  allowFolders: boolean;
  disabled?: boolean;
  policy?: Pick<MediaPolicy, "maxBatch" | "maxDepth">;
  onUploaded: () => void;
}

interface SourceFile {
  file: File;
  folders: string[];
}

const sourceOf = (file: File): SourceFile => ({
  file,
  folders: file.webkitRelativePath?.split("/").slice(0, -1) ?? [],
});

const readDrop = async (
  data: DataTransfer,
  allowFolders: boolean,
  max: number,
  maxDepth: number,
) => {
  const entries = Array.from(data.items, item => item.webkitGetAsEntry?.());
  if (!entries.some(entry => entry?.isDirectory))
    return Array.from(data.files, sourceOf);
  if (!allowFolders) throw new Error();
  const files: SourceFile[] = [];
  const walk = async (
    entry: FileSystemEntry,
    parents: string[],
  ): Promise<void> => {
    if (files.length >= max || parents.length > maxDepth)
      throw new RangeError();
    if (entry.isFile) {
      const file = await new Promise<File>((resolve, reject) =>
        (entry as FileSystemFileEntry).file(resolve, reject),
      );
      files.push({ file, folders: parents });
      return;
    }
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    for (;;) {
      // The next page is available only after reading the previous one.
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      const children = await new Promise<FileSystemEntry[]>((resolve, reject) =>
        reader.readEntries(resolve, reject),
      );
      if (!children.length) return;
      for (const child of children) {
        // Keep traversal bounded by the same batch limit as the file input.
        // react-doctor-disable-next-line react-doctor/async-await-in-loop
        await walk(child, [...parents, entry.name]);
      }
    }
  };
  for (const entry of entries) {
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    if (entry) await walk(entry, []);
  }
  return files;
};

/** Upload actions for the active directory. The transfer list stays alive across navigation. */
export const MediaUploadControls = ({
  admin,
  folderId,
  onUploaded,
  allowFolders,
  disabled,
  policy,
}: ControlsProps) => {
  const t = useTranslations("core.global.file");
  const inputRef = React.useRef<HTMLInputElement>(null);
  const folderRef = React.useRef<HTMLInputElement>(null);
  const max = policy?.maxBatch ?? 20;
  const depth = policy?.maxDepth ?? 5;
  const refuse = React.useCallback(
    () => toast.error(t("folder_refused", { count: max, depth })),
    [max, depth, t],
  );
  const add = React.useCallback(
    (files: SourceFile[]) => {
      if (disabled) return;
      if (
        files.length > max ||
        files.some(
          source =>
            source.folders.length > depth ||
            (!allowFolders && source.folders.length),
        )
      ) {
        refuse();
        return;
      }
      enqueue(
        files.map(source => ({ ...source, admin, folderId, onUploaded })),
      );
    },
    [disabled, max, depth, allowFolders, admin, folderId, onUploaded, refuse],
  );
  React.useEffect(() => {
    if (disabled) return;
    const finder = inputRef.current?.closest("[data-media-finder]");
    const over = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
    };
    const drop = (e: DragEvent) => {
      if (e.defaultPrevented || !e.dataTransfer?.types.includes("Files"))
        return;
      e.preventDefault();
      void readDrop(e.dataTransfer, allowFolders, max, depth).then(add, refuse);
    };
    const paste = (e: ClipboardEvent) => {
      if (e.defaultPrevented || !e.clipboardData?.files.length) return;
      if (
        e.target instanceof Element &&
        e.target.closest("input,textarea,[contenteditable=true],[role=dialog]")
      )
        return;
      e.preventDefault();
      add(Array.from(e.clipboardData.files, sourceOf));
    };
    finder?.addEventListener("dragover", over as EventListener);
    finder?.addEventListener("drop", drop as EventListener);
    document.addEventListener("paste", paste);
    return () => {
      finder?.removeEventListener("dragover", over as EventListener);
      finder?.removeEventListener("drop", drop as EventListener);
      document.removeEventListener("paste", paste);
    };
  }, [disabled, add, allowFolders, max, depth, refuse]);
  const choose = (e: React.ChangeEvent<HTMLInputElement>) => {
    add(Array.from(e.currentTarget.files ?? [], sourceOf));
    e.currentTarget.value = "";
  };
  return (
    <>
      <input hidden multiple onChange={choose} ref={inputRef} type="file" />
      <Button
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        size="sm"
        type="button"
      >
        <UploadSimpleIcon aria-hidden />
        {t("upload_files")}
      </Button>
      {allowFolders && (
        <>
          <input
            hidden
            multiple
            onChange={choose}
            ref={folderRef}
            type="file"
            {...{ webkitdirectory: "" }}
          />
          <Button
            aria-label={t("upload_folder")}
            disabled={disabled}
            onClick={() => folderRef.current?.click()}
            size="icon-sm"
            title={t("upload_folder")}
            type="button"
            variant="outline"
          >
            <FoldersIcon aria-hidden weight="duotone" />
          </Button>
        </>
      )}
    </>
  );
};
