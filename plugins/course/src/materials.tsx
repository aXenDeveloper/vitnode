import {
  DownloadSimpleIcon,
  PaperclipIcon,
  TrashIcon,
  UploadSimpleIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery, useMutation } from "@tanstack/react-query";
import { CONFIG } from "@vitnode/api/lib/config";
import { formatBytes } from "@vitnode/api/lib/format-bytes";
import { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";
import { Button, buttonVariants } from "@vitnode/core/components/ui/button";
import { Input } from "@vitnode/core/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@vitnode/core/components/ui/native-select";
import { fetcherClient } from "@vitnode/core/lib/fetcher-client";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { useState, useRef } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { manifest } from "./manifest.gen";
import {
  type Library,
  type MaterialInfo,
  MAX_MATERIAL_SIZE,
  MATERIAL_TYPES,
} from "./media-contract";

type Mode = "admin" | "learner" | "instructor";

async function readLibrary(
  mode: Mode,
  courseId: number,
  version?: number,
  remove?: number,
): Promise<Library> {
  const body = { courseId, edit: mode !== "learner", version, remove };
  const res =
    mode === "admin"
      ? await fetcher({
          plugin: manifest.id,
          module: "admin/media",
          method: "post",
          path: "/library",
          args: { body },
        })
      : await fetcher({
          plugin: manifest.id,
          module: "media",
          method: "post",
          path: "/library",
          args: { body },
        });
  if (res.status !== 200) throw new Error("Course materials unavailable");
  return await res.json();
}

const materialUrl = (
  mode: Mode,
  courseId: number,
  version: number,
  id: number,
  inline = false,
) => {
  const prefix = mode === "admin" ? "admin/media" : "media";
  const url = new URL(
    `/api/${manifest.id}/${prefix}/${courseId}/${version}/${id}`,
    CONFIG.api,
  );
  if (mode === "instructor") url.searchParams.set("edit", "1");
  if (inline) url.searchParams.set("inline", "1");
  return url.href;
};

interface Props {
  courseId: number;
  lessonId?: string;
  mode?: Mode;
}

/** Show authorized lesson attachments or manage one published edition at a time. */
export function Materials({ courseId, mode = "learner", lessonId }: Props) {
  const t = useTranslations("@vitnode/course.media");
  const editing = mode !== "learner";
  const [version, setVersion] = useState<number>();
  const session = useSessionQuery();
  const [selected, select] = useState("");
  const [remove, askRemove] = useState<MaterialInfo>();
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File>();
  const query = useQuery({
    queryKey: [
      manifest.id,
      "materials",
      mode,
      courseId,
      version,
      session.data?.user?.id,
    ],
    enabled:
      typeof window !== "undefined" &&
      courseId > 0 &&
      (!session.isPending || mode === "admin"),
    queryFn: async () => await readLibrary(mode, courseId, version),
    retry: false,
    gcTime: 0,
  });
  const data = query.data;
  const target = data?.lessons.find(l => l.id === selected) ?? data?.lessons[0];
  const update = useMutation({
    mutationFn: async (id: number | undefined) => {
      if (!data) throw new Error("Missing course version");
      if (id !== undefined) {
        await readLibrary(mode, courseId, data.version, id);
        return;
      }
      if (!file || !target) throw new Error("Choose a file and lesson");
      const formData = new FormData();
      formData.set("courseId", String(courseId));
      formData.set("version", String(data.version));
      formData.set("lessonId", target.id);
      formData.set("file", file);
      const result =
        mode === "admin"
          ? await fetcherClient({
              plugin: manifest.id,
              module: "admin/media",
              path: "/upload",
              method: "post",
              formData,
            })
          : await fetcherClient({
              plugin: manifest.id,
              module: "media",
              path: "/upload",
              method: "post",
              formData,
            });
      if (result.status !== 200) throw new Error("Upload rejected");
    },
    onSuccess: async (_, id) => {
      if (id === undefined) {
        if (fileInput.current) fileInput.current.value = "";
        setFile(undefined);
      }
      toast.success(t(id === undefined ? "added" : "removed"));
      await query.refetch();
    },
    onError: () => toast.error(t("error")),
  });
  if (query.isError)
    return (
      <div className="flex items-center gap-2 text-sm" role="alert">
        {t("loadError")}
        <Button
          variant="outline"
          type="button"
          onClick={() => void query.refetch()}
        >
          {t("retry")}
        </Button>
      </div>
    );
  if (!data) return null;
  const files = data.files.filter(f => !lessonId || f.lessonId === lessonId);
  if (!editing && !files.length) return null;
  return (
    <section className="bg-card text-card-foreground flex min-w-0 flex-col gap-4 rounded-xl border p-4">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <PaperclipIcon weight="duotone" aria-hidden />
        {t("title")}
      </h2>
      {editing && (
        <>
          <p className="text-muted-foreground text-sm">{t("info")}</p>
          <fieldset
            disabled={update.isPending}
            className="grid min-w-0 gap-4 sm:grid-cols-2"
          >
            <label className="grid min-w-0 gap-1 text-sm font-medium">
              {t("version")}
              <NativeSelect
                className="w-full"
                value={data.version}
                onChange={event => {
                  setVersion(Number(event.target.value));
                  select("");
                  setFile(undefined);
                }}
              >
                {Array.from(
                  { length: data.latest },
                  (_, i) => data.latest - i,
                ).map(n => (
                  <NativeSelectOption key={n} value={n}>
                    {n}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </label>
            {target ? (
              <>
                <label className="grid min-w-0 gap-1 text-sm font-medium">
                  {t("lesson")}
                  <NativeSelect
                    className="w-full"
                    value={target.id}
                    onChange={event => select(event.target.value)}
                  >
                    {data.lessons.map(l => (
                      <NativeSelectOption key={l.id} value={l.id}>
                        {l.title}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </label>
                <label className="grid min-w-0 gap-1 text-sm font-medium">
                  {t("file")}
                  <Input
                    ref={fileInput}
                    type="file"
                    accept={MATERIAL_TYPES.join(",")}
                    onChange={event => setFile(event.target.files?.[0])}
                  />
                  <span className="text-muted-foreground font-normal">
                    {t("types")}
                  </span>
                  {file && file.size > MAX_MATERIAL_SIZE && (
                    <span role="alert">{t("tooLarge")}</span>
                  )}
                </label>
                <Button
                  className="self-center justify-self-start"
                  type="button"
                  disabled={
                    !file || file.size > MAX_MATERIAL_SIZE || !file.size
                  }
                  isLoading={update.isPending && update.variables === undefined}
                  onClick={() => update.mutate(undefined)}
                >
                  <UploadSimpleIcon aria-hidden />
                  {t("upload")}
                </Button>
              </>
            ) : (
              <span>{t("empty")}</span>
            )}
          </fieldset>
          <ConfirmActionAlertDialog
            open={!!remove}
            onOpenChange={visible => {
              if (!visible) askRemove(undefined);
            }}
            title={t("removeTitle", { name: remove?.name ?? "" })}
            description={t("removeDesc")}
            textSubmit={t("remove")}
            onSubmit={() => {
              if (remove) update.mutate(remove.id);
              askRemove(undefined);
            }}
          />
        </>
      )}
      {files.map(item => {
        const url = materialUrl(mode, courseId, data.version, item.id, true);
        return (
          <article className="grid min-w-0 gap-3 border-t pt-4" key={item.id}>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <div className="min-w-0 flex-1 basis-36 wrap-anywhere">
                <p className="text-sm font-medium">{item.name}</p>
                <p className="text-muted-foreground text-xs">
                  {data.lessons.find(l => l.id === item.lessonId)?.title} ·{" "}
                  {formatBytes(item.size)}
                </p>
              </div>
              <a
                href={materialUrl(mode, courseId, data.version, item.id)}
                className={buttonVariants({ variant: "outline", size: "sm" })}
                download={item.name}
                aria-label={t("download") + " " + item.name}
              >
                <DownloadSimpleIcon aria-hidden />
                {t("download")}
              </a>
              {editing && (
                <Button
                  variant="ghost"
                  type="button"
                  aria-label={t("remove") + " " + item.name}
                  disabled={update.isPending}
                  onClick={() => askRemove(item)}
                >
                  <TrashIcon aria-hidden />
                </Button>
              )}
            </div>
            {item.mime.startsWith("image/") && (
              <img
                loading="lazy"
                className="max-h-96 max-w-full rounded-lg object-contain"
                src={url}
                alt={item.name}
              />
            )}
            {item.mime === "video/mp4" && (
              <video
                controls
                playsInline
                aria-label={item.name}
                preload="none"
                className="max-h-[70vh] w-full rounded-lg"
                src={url}
              />
            )}
            {item.mime === "audio/mpeg" && (
              <audio
                aria-label={item.name}
                controls
                preload="none"
                className="w-full"
                src={url}
              />
            )}
          </article>
        );
      })}
    </section>
  );
}
