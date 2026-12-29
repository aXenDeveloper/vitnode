import {
  HardDriveIcon,
  ImageIcon,
  SpinnerGapIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { useMutation } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentMedia,
  AttachmentTitle,
  AttachmentTrigger,
} from "@/components/ui/attachment";
import { fetcherClient } from "@/lib/fetcher-client";

export const ContentTestStorage = () => {
  const t = useTranslations("admin.system.integrations.storage.test");
  const tGlobal = useTranslations("core.global");
  const [fileName, setFileName] = React.useState<string>();
  const inputRef = React.useRef<HTMLInputElement>(null);

  const upload = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetcherClient({
        plugin: manifest.id,
        module: "admin/debug",
        path: "/test-storage-upload",
        method: "post",
        formData,
      });
      if (!res.ok) throw new Error(await res.text());

      return await res.json();
    },
    onError: () =>
      toast.error(t("upload.error_title"), {
        description: t("upload.error_desc"),
      }),
    onSuccess: () =>
      toast.success(t("upload.success"), {
        description: t("upload.success_desc"),
      }),
  });

  const state = upload.isError
    ? "error"
    : upload.isPending
      ? "uploading"
      : upload.data
        ? "done"
        : "idle";

  const description =
    state === "uploading"
      ? t("upload.pending")
      : state === "error"
        ? t("upload.error")
        : state === "done"
          ? t("upload.done")
          : t("upload.desc");

  const reset = () => {
    upload.reset();
    setFileName(undefined);
    if (inputRef.current) inputRef.current.value = "";
  };

  return (
    <div className="flex flex-col gap-4">
      <Alert
        icon={<HardDriveIcon aria-hidden weight="duotone" />}
        variant="info"
      >
        <AlertTitle>{t("info.title")}</AlertTitle>
        <AlertDescription>{t("info.desc")}</AlertDescription>
      </Alert>

      <input
        accept="image/*"
        aria-label={t("upload.label")}
        className="hidden"
        onChange={event => {
          const file = event.target.files?.[0];
          if (file) {
            setFileName(file.name);
            upload.mutate(file);
          }
          event.target.value = "";
        }}
        ref={inputRef}
        type="file"
      />

      <Attachment className="w-full" state={state}>
        <AttachmentMedia variant={upload.data ? "image" : "icon"}>
          {upload.data ? (
            <img
              alt={fileName ?? t("upload.label")}
              decoding="async"
              height={40}
              loading="lazy"
              src={upload.data.url}
              width={40}
            />
          ) : upload.isPending ? (
            <SpinnerGapIcon
              aria-hidden
              className="motion-safe:animate-spin"
              data-slot="spinner"
            />
          ) : (
            <ImageIcon aria-hidden weight="duotone" />
          )}
        </AttachmentMedia>
        <AttachmentContent>
          <AttachmentTitle>{fileName ?? t("upload.label")}</AttachmentTitle>
          <AttachmentDescription role="status">
            {description}
          </AttachmentDescription>
        </AttachmentContent>
        {upload.data ? (
          <AttachmentActions>
            <AttachmentAction
              aria-label={
                fileName
                  ? tGlobal("remove_named", { name: fileName })
                  : tGlobal("remove")
              }
              onClick={reset}
              type="button"
            >
              <XIcon aria-hidden />
            </AttachmentAction>
          </AttachmentActions>
        ) : (
          <AttachmentTrigger
            aria-label={t("upload.label")}
            disabled={upload.isPending}
            onClick={() => inputRef.current?.click()}
          />
        )}
      </Attachment>
    </div>
  );
};
