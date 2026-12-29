import type { MediaFile } from "@vitnode/api/lib/media-contract";

import {
  ArrowClockwiseIcon,
  FlipHorizontalIcon,
  FloppyDiskIcon,
  CopyIcon,
} from "@phosphor-icons/react/ssr";
import { useQueryClient } from "@tanstack/react-query";
import { formatBytes } from "@vitnode/api/lib/format-bytes";
import React from "react";
import { useLocale } from "use-intl";

import { queueMediaUpload } from "@/components/media-upload/controls";
import { Button } from "@/components/ui/button";

import { type EditOptions, renderEdit } from "./image-edit";

export const ImageStudio = ({
  file,
  admin,
  replace,
  focal,
  onDone,
}: {
  file: MediaFile;
  admin: boolean;
  replace: boolean;
  focal?: { x: number; y: number };
  onDone: () => void;
}) => {
  const pl = useLocale().startsWith("pl");
  const client = useQueryClient();
  const [custom, setCustom] = React.useState(false);
  const [settings, set] = React.useState<EditOptions>({
    aspect: 0,
    angle: 0,
    flip: false,
    x: focal?.x ?? 50,
    y: focal?.y ?? 50,
    zoom: 1,
    width: Math.min(file.dimensions?.width ?? 2048, 8192),
    quality: 85,
    format: ["image/png", "image/jpeg", "image/webp", "image/avif"].includes(
      file.mimeType ?? "",
    )
      ? (file.mimeType ?? "image/webp")
      : "image/webp",
  });
  const [image, load] = React.useState<HTMLImageElement>();
  const [failed, fail] = React.useState(false);
  const [preview, update] = React.useState<{
    blob: Blob;
    url: string;
    width: number;
    height: number;
    settings: EditOptions;
  }>();
  React.useEffect(() => {
    let active = true;
    const source = new Image();
    source.crossOrigin =
      file.visibility === "private" ? "use-credentials" : "anonymous";
    source.onload = () => {
      if (active) load(source);
    };
    source.onerror = () => {
      if (active) fail(true);
    };
    source.src = file.url ?? "";
    return () => {
      active = false;
    };
  }, [file]);
  React.useEffect(() => {
    if (!image) return;
    let active = true;
    let url: string | undefined;
    const timer = setTimeout(() => {
      void renderEdit(image, settings)
        .then(result => {
          if (!active) return;
          url = URL.createObjectURL(result.blob);
          fail(false);
          update({ ...result, url, settings });
        })
        .catch(() => {
          if (active) fail(true);
        });
    }, 130);
    return () => {
      active = false;
      clearTimeout(timer);
      if (url) URL.revokeObjectURL(url);
    };
  }, [image, settings]);
  const ready = !!preview && !failed && preview.settings === settings;
  const save = (overwrite: boolean) => {
    if (!preview || !ready) return;
    const name = overwrite
      ? file.name
      : file.name.replace(/\.[^.]+$/u, "") +
        "-edit." +
        settings.format.split("/")[1].replace("jpeg", "jpg");
    queueMediaUpload({
      admin,
      file: new File([preview.blob], name, { type: settings.format }),
      folderId: file.folderId,
      replaceId: overwrite ? file.id : undefined,
      onUploaded: () => {
        void client.invalidateQueries({ queryKey: ["media-library", admin] });
        void client.invalidateQueries({
          queryKey: admin ? ["admin", "files"] : ["files", "user"],
        });
      },
    });
    onDone();
  };
  const sliders = [
    ["zoom", "Zoom", 1, 5, 0.05],
    ["x", pl ? "Poziomo" : "Horizontal", 0, 100, 1],
    ["y", pl ? "Pionowo" : "Vertical", 0, 100, 1],
    ["width", pl ? "Maks. szerokość" : "Max width", 1, 8192, 1],
    ["quality", pl ? "Jakość" : "Quality", 5, 100, 1],
  ] as const;
  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_16rem]">
      <div className="bg-muted flex min-h-44 min-w-0 flex-col items-center justify-center gap-3 rounded-xl p-3">
        {failed ? (
          <p role="alert">
            {pl
              ? "Nie udało się przetworzyć obrazu. Sprawdź format lub dostęp do pliku."
              : "Couldn’t render the image. Check the format or file access."}
          </p>
        ) : (
          preview && (
            <>
              <img
                className="max-h-[45dvh] object-contain"
                src={preview.url}
                alt={file.name}
              />
              <p className="text-muted-foreground text-sm tabular-nums">
                {preview.width} × {preview.height} ·{" "}
                {formatBytes(preview.blob.size)}
              </p>
            </>
          )
        )}
      </div>
      <div className="flex flex-col gap-3 text-sm">
        <div className="flex gap-2">
          <Button
            variant="outline"
            type="button"
            onClick={() =>
              set({ ...settings, angle: (settings.angle + 90) % 360 })
            }
          >
            <ArrowClockwiseIcon aria-hidden />
            {pl ? "Obróć" : "Rotate"}
          </Button>
          <Button
            variant="outline"
            type="button"
            aria-pressed={settings.flip}
            onClick={() => set({ ...settings, flip: !settings.flip })}
          >
            <FlipHorizontalIcon aria-hidden weight="duotone" />
            {pl ? "Odbij" : "Flip"}
          </Button>
        </div>
        <label className="flex items-center justify-between">
          {pl ? "Proporcje" : "Aspect ratio"}
          <select
            className="bg-background rounded-md border p-2"
            value={custom ? "custom" : settings.aspect}
            onChange={e => {
              const value = e.target.value;
              setCustom(value === "custom");
              set({
                ...settings,
                aspect: value === "custom" ? 1 : Number(value),
              });
            }}
          >
            <option value={0}>{pl ? "Oryginał" : "Original"}</option>
            {["1:1", "4:3", "16:9", "3:4", "9:16"].map(r => (
              <option
                key={r}
                value={Number(r.split(":")[0]) / Number(r.split(":")[1])}
              >
                {r}
              </option>
            ))}
            <option value="custom">{pl ? "Własne" : "Custom"}</option>
          </select>
        </label>
        {custom && (
          <label className="flex items-center justify-between">
            {pl ? "Szerokość / wysokość" : "Width / height"}
            <input
              type="number"
              min={0.05}
              max={20}
              step={0.01}
              defaultValue={1}
              className="w-20 rounded-md border p-2"
              onChange={event => {
                const aspect = event.currentTarget.valueAsNumber;
                if (aspect >= 0.05 && aspect <= 20)
                  set({ ...settings, aspect });
              }}
            />
          </label>
        )}
        {sliders.map(([key, label, min, max, step]) => (
          <label key={key} className="flex flex-col gap-1">
            <span className="flex justify-between">
              {label}
              <span className="tabular-nums">{settings[key]}</span>
            </span>
            <input
              min={min}
              max={max}
              step={step}
              type="range"
              value={settings[key]}
              onChange={e =>
                set({ ...settings, [key]: Number(e.target.value) })
              }
            />
          </label>
        ))}
        <label className="flex items-center justify-between">
          Format
          <select
            className="bg-background rounded-md border p-2"
            value={settings.format}
            onChange={e => set({ ...settings, format: e.target.value })}
          >
            {["jpeg", "png", "webp", "avif"].map(f => (
              <option key={f} value={"image/" + f}>
                {f.toUpperCase()}
              </option>
            ))}
          </select>
        </label>
        <Button type="button" disabled={!ready} onClick={() => save(false)}>
          <CopyIcon weight="duotone" aria-hidden />
          {pl ? "Zapisz kopię" : "Save a copy"}
        </Button>
        {replace && file.mimeType === settings.format && (
          <Button
            variant="outline"
            type="button"
            disabled={!ready}
            onClick={() => save(true)}
          >
            <FloppyDiskIcon aria-hidden weight="duotone" />
            {pl ? "Zapisz nową wersję" : "Save new version"}
          </Button>
        )}
      </div>
    </div>
  );
};
