import type { MediaFile } from "@vitnode/api/lib/media-contract";
import type { MediaPolicy } from "@vitnode/api/lib/media-policy";

import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CropIcon,
  DownloadSimpleIcon,
  FloppyDiskIcon,
  SparkleIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery, useMutation } from "@tanstack/react-query";
import { formatBytes } from "@vitnode/api/lib/format-bytes";
import { manifest } from "@vitnode/api/manifest";
import React from "react";
import { useLocale } from "use-intl";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { fetcher } from "@/tanstack/fetcher";

import { mediaAction, downloadFile } from "./requests";
const Studio = React.lazy(async () => ({
  default: (await import("./image-studio")).ImageStudio,
}));

const previewText = async (file: MediaFile, signal: AbortSignal) => {
  if (!file.url) throw new Error();
  const response = await fetch(file.url, {
    signal,
    credentials: file.visibility === "private" ? "include" : "omit",
  });
  if (!response.ok) throw new Error();
  if (file.mimeType?.includes("zip")) {
    const { Unzip } = await import("fflate");
    const names: string[] = [];
    // Read headers only. Never extract paths or inflate the contents.
    const reader = new Unzip(entry => {
      if (names.length < 200) names.push(entry.name);
    });
    reader.push(new Uint8Array(await response.arrayBuffer()), true);
    return names.join("\n");
  }
  const raw = (await response.text()).slice(0, 100000);
  if (file.mimeType === "application/json") {
    try {
      return JSON.stringify(JSON.parse(raw), null, 2).slice(0, 100000);
    } catch {
      return raw;
    }
  }
  return raw;
};
const Waveform = ({ file }: { file: MediaFile }) => {
  const samples = useQuery({
    queryKey: ["media-waveform", file.id, file.updatedAt],
    gcTime: 0,
    retry: false,
    enabled: file.size <= 10 * 1024 * 1024,
    queryFn: async ({ signal }) => {
      if (!file.url) throw new Error();
      const response = await fetch(file.url, {
        signal,
        credentials: file.visibility === "private" ? "include" : "omit",
      });
      if (!response.ok) throw new Error();
      const audio = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(
        await response.arrayBuffer(),
      );
      const channel = audio.getChannelData(0);
      return Array.from({ length: 80 }, (_, i) => {
        const start = Math.floor((channel.length * i) / 80);
        let peak = 0;
        for (let j = start; j < (channel.length * (i + 1)) / 80; j += 10)
          peak = Math.max(peak, Math.abs(channel[j]));
        return { position: i, height: 5 + 90 * peak };
      });
    },
  });
  return (
    <div className="flex w-full max-w-lg flex-col gap-5 p-4">
      <div
        aria-hidden
        className="flex h-24 items-center justify-center gap-0.5"
      >
        {samples.data?.map(({ height, position }) => (
          <span
            key={position}
            className="bg-primary flex-1 rounded-full"
            style={{ height: `${height}%` }}
          />
        ))}
      </div>
      <audio
        controls
        preload="metadata"
        className="w-full"
        src={file.url ?? undefined}
      />
    </div>
  );
};
const Preview = ({ file, pl }: { file: MediaFile; pl: boolean }) => {
  const [zoom, set] = React.useState(100);
  const mime = file.mimeType ?? "";
  const isText =
    !!file.url &&
    (((mime.startsWith("text/") || mime === "application/json") &&
      file.size <= 1024 * 1024) ||
      (mime.includes("zip") && file.size <= 32 * 1024 * 1024));
  const text = useQuery({
    queryKey: ["media-text", file.id, file.updatedAt],
    gcTime: 0,
    retry: false,
    enabled: isText,
    queryFn: async ({ signal }) => previewText(file, signal),
  });
  if (file.url) {
    if (mime.startsWith("image/"))
      return (
        <div className="flex w-full min-w-0 flex-col items-center gap-3 p-3">
          <div className="grid max-h-[58dvh] w-full overflow-auto">
            <img
              src={file.url}
              alt={file.name}
              className="m-auto max-w-none object-contain"
              style={{ width: `${zoom}%`, maxHeight: `${zoom * 0.58}dvh` }}
            />
          </div>
          <input
            type="range"
            min="50"
            max="300"
            step="10"
            aria-label="Zoom"
            value={zoom}
            onChange={e => set(+e.target.value)}
          />
        </div>
      );
    if (mime.startsWith("video/"))
      return (
        <video
          controls
          playsInline
          preload="metadata"
          className="max-h-[58dvh] w-full"
          src={file.url}
        />
      );
    if (mime.startsWith("audio/")) return <Waveform file={file} />;
    if (mime === "application/pdf")
      return (
        <iframe
          className="h-[56dvh] w-full"
          title={file.name}
          sandbox=""
          src={file.url}
        />
      );
    if (isText && !text.isError)
      return (
        <pre className="max-h-[52dvh] w-full overflow-auto p-4 text-sm wrap-anywhere whitespace-pre-wrap">
          {text.data ?? "…"}
        </pre>
      );
  }
  return (
    <p className="text-muted-foreground p-4">
      {pl ? "Podgląd niedostępny" : "Preview unavailable"}
    </p>
  );
};

interface Props {
  admin: boolean;
  file: MediaFile;
  policy: MediaPolicy;
  onPrev?: () => void;
  onNext?: () => void;
  onClose: () => void;
  onChanged: () => void;
  edit?: boolean;
}
/** Open one resource. Access to the preview does not grant permission to use it in another record. */
export const QuickLook = ({
  admin,
  file,
  policy,
  onPrev,
  onNext,
  onClose,
  onChanged,
  edit,
}: Props) => {
  const locale = useLocale();
  const pl = locale.startsWith("pl");
  const [editing, setEdit] = React.useState(!!edit);
  const canEdit =
    policy.upload &&
    policy.edit &&
    file.visibility === "public" &&
    file.mimeType?.startsWith("image/") &&
    file.url &&
    !file.trashedAt;
  const suggest = useMutation({
    mutationFn: async () => {
      const response = await fetcher({
        plugin: manifest.id,
        module: admin ? "admin/files" : "users/files",
        method: "post",
        path: "/media/suggest",
        args: { body: { id: file.id, language: locale } },
      });
      if (response.status !== 200) throw new Error();
      return await response.json();
    },
  });
  const apply = useMutation({
    mutationFn: async () => {
      const result = suggest.data;
      if (!result) return;
      const extension = /\.[^.]+$/u.exec(file.name)?.[0] ?? "";
      await mediaAction(admin, {
        action: "tags",
        id: file.id,
        tags: [...new Set([...file.tags, ...result.tags])].slice(0, 20),
      });
      await mediaAction(admin, {
        action: "rename",
        id: file.id,
        name: result.name + extension,
      });
      onChanged();
    },
  });
  const download = useMutation({
    mutationFn: async () => downloadFile(admin, file),
  });
  return (
    <Dialog
      open
      onOpenChange={open => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        className="max-h-[92dvh] overflow-y-auto overscroll-contain sm:max-w-4xl"
        onKeyDown={event => {
          if (editing || event.target instanceof HTMLInputElement) return;
          if (event.key === "ArrowLeft") onPrev?.();
          if (event.key === "ArrowRight") onNext?.();
          if (event.key === " " && event.target === event.currentTarget) {
            event.preventDefault();
            onClose();
          }
        }}
      >
        <DialogTitle className="truncate pe-8">{file.name}</DialogTitle>
        <DialogDescription>
          {[
            file.mimeType,
            formatBytes(file.size),
            file.dimensions &&
              `${file.dimensions.width} × ${file.dimensions.height}`,
            file.owner,
          ]
            .filter(Boolean)
            .join(" · ")}
        </DialogDescription>
        {editing && canEdit ? (
          <React.Suspense fallback="…">
            <Studio
              file={file}
              replace={policy.replace && !!file.replaceable}
              admin={admin}
              focal={suggest.data}
              onDone={onChanged}
            />
          </React.Suspense>
        ) : (
          <>
            <div className="bg-muted flex min-h-48 items-center justify-center overflow-hidden rounded-xl">
              <Preview file={file} pl={pl} />
            </div>
            {suggest.data && (
              <section className="flex flex-col gap-2 text-sm">
                <p>{suggest.data.alt}</p>
                <p className="font-medium">
                  {suggest.data.name} · {suggest.data.tags.join(", ")}
                </p>
                <p>
                  {pl ? "Proponowany folder" : "Suggested folder"} ·{" "}
                  {suggest.data.folder}
                </p>
                {policy.rename && (
                  <Button
                    className="self-start"
                    type="button"
                    disabled={apply.isPending}
                    onClick={() => apply.mutate()}
                  >
                    <FloppyDiskIcon aria-hidden weight="duotone" />
                    {pl ? "Zastosuj nazwę i tagi" : "Apply name and tags"}
                  </Button>
                )}
              </section>
            )}
            {(suggest.isError || download.isError || apply.isError) && (
              <p role="alert">
                {pl
                  ? "Nie udało się wykonać operacji. Sprawdź dostęp i spróbuj ponownie."
                  : "Couldn’t complete the action. Check access and try again."}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="icon"
                variant="outline"
                aria-label={pl ? "Poprzedni" : "Previous"}
                disabled={!onPrev}
                onClick={onPrev}
              >
                <ArrowLeftIcon aria-hidden />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="outline"
                aria-label={pl ? "Następny" : "Next"}
                disabled={!onNext}
                onClick={onNext}
              >
                <ArrowRightIcon aria-hidden />
              </Button>
              {canEdit && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEdit(true)}
                >
                  <CropIcon aria-hidden />
                  {pl ? "Edytuj obraz" : "Edit image"}
                </Button>
              )}
              {policy.ai &&
                file.visibility === "public" &&
                file.mimeType?.startsWith("image/") && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={suggest.isPending}
                    onClick={() => suggest.mutate()}
                  >
                    <SparkleIcon aria-hidden weight="duotone" />
                    {pl
                      ? "Prześlij do AI po sugestie"
                      : "Send to AI for suggestions"}
                  </Button>
                )}
              {file.url && (
                <Button
                  type="button"
                  className="ms-auto"
                  disabled={download.isPending}
                  onClick={() => download.mutate()}
                >
                  <DownloadSimpleIcon aria-hidden weight="duotone" />
                  {pl ? "Pobierz" : "Download"}
                </Button>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};
