import type { SiteSettingsImageKind } from "@vitnode/api/lib/site-settings";

import {
  ArrowCounterClockwiseIcon,
  ArrowsClockwiseIcon,
  ImageBrokenIcon,
  ImageIcon,
  ImagesIcon,
  MagnifyingGlassIcon,
  UploadIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatBytes } from "@vitnode/api/lib/format-bytes";
import {
  SITE_SETTINGS_IMAGE_MIME_TYPES,
  SITE_SETTINGS_UPLOAD_LIMITS,
} from "@vitnode/api/lib/site-settings";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { ItemAutoFormComponentProps } from "@/components/form/auto-form";

import { AutoFormDesc } from "@/components/form/common/desc";
import { AutoFormLabel } from "@/components/form/common/label";
import { ActionSwapText } from "@/components/ui/action-swap";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { FormMessage, useFormField } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { adminErrorBodyOf } from "@/views/admin/views/core/shared/admin-mutation";

import type {
  SiteSettingsAdminImage,
  SiteSettingsErrorBody,
} from "./general-query";

import {
  adminSiteSettingsImagesQueryOptions,
  adminSiteSettingsImagesQueryRoot,
  uploadAdminSiteImage,
} from "./general-query";

/**
 * Every image the form knows about by id - the saved ones, uploads and
 * library picks - so previews can show a draft image before it is saved.
 */
export const GeneralImagesContext = React.createContext<{
  images: ReadonlyMap<number, SiteSettingsAdminImage>;
  remember: (images: SiteSettingsAdminImage[]) => void;
}>({ images: new Map(), remember: () => undefined });

export const useGeneralImages = () => React.use(GeneralImagesContext);

/** Whether an image may be published in `kind`'s slot. */
export const isImageAccepted = (
  image: SiteSettingsAdminImage,
  kind: SiteSettingsImageKind,
): boolean =>
  image.url !== null &&
  image.mimeType !== null &&
  SITE_SETTINGS_IMAGE_MIME_TYPES[kind].includes(image.mimeType);

const acceptOf = (kind: SiteSettingsImageKind) =>
  SITE_SETTINGS_IMAGE_MIME_TYPES[kind].join(",");

/** Uploads one file for `kind`, toasting a refusal; resolves with the image. */
export const useImageUpload = (kind: SiteSettingsImageKind) => {
  const t = useTranslations("admin.system.general.image");
  const queryClient = useQueryClient();
  const { remember } = useGeneralImages();
  const [isUploading, setIsUploading] = React.useState(false);

  const upload = async (file: File): Promise<null | SiteSettingsAdminImage> => {
    if (!SITE_SETTINGS_IMAGE_MIME_TYPES[kind].includes(file.type)) {
      toast.error(t("upload_error.title"), {
        description: t("upload_error.type"),
      });

      return null;
    }
    if (file.size > SITE_SETTINGS_UPLOAD_LIMITS.imageMaxBytes) {
      toast.error(t("upload_error.title"), {
        description: t("upload_error.size", {
          max: formatBytes(SITE_SETTINGS_UPLOAD_LIMITS.imageMaxBytes),
        }),
      });

      return null;
    }
    setIsUploading(true);
    try {
      const result = await uploadAdminSiteImage(file);
      if ("error" in result) {
        toast.error(t("upload_error.title"), {
          description:
            adminErrorBodyOf<SiteSettingsErrorBody>(result.error.message)
              ?.code === "INVALID_UPLOAD"
              ? t("upload_error.rejected", {
                  max: formatBytes(SITE_SETTINGS_UPLOAD_LIMITS.imageMaxBytes),
                })
              : t("upload_error.desc"),
        });

        return null;
      }
      remember([result.data]);
      void queryClient.invalidateQueries({
        queryKey: adminSiteSettingsImagesQueryRoot,
      });

      return result.data;
    } finally {
      setIsUploading(false);
    }
  };

  return { isUploading, upload };
};

const UploadButton = ({
  kind,
  onUploaded,
}: {
  kind: SiteSettingsImageKind;
  onUploaded: (image: SiteSettingsAdminImage) => void;
}) => {
  const t = useTranslations("admin.system.general.image");
  const input = React.useRef<HTMLInputElement>(null);
  const { isUploading, upload } = useImageUpload(kind);

  return (
    <>
      <input
        accept={acceptOf(kind)}
        className="sr-only"
        hidden
        onChange={async event => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          const image = await upload(file);
          if (image) onUploaded(image);
        }}
        ref={input}
        tabIndex={-1}
        type="file"
      />
      <Button
        isLoading={isUploading}
        onClick={() => input.current?.click()}
        size="sm"
        type="button"
        variant="outline"
      >
        <UploadIcon aria-hidden="true" />
        {t("upload")}
      </Button>
    </>
  );
};

const LibraryGrid = ({
  kind,
  onPick,
  search,
  selectedId,
}: {
  kind: SiteSettingsImageKind;
  onPick: (image: SiteSettingsAdminImage) => void;
  search: string;
  selectedId: null | number;
}) => {
  const t = useTranslations("admin.system.general.image.library");
  const tError = useTranslations(
    "admin.system.general.image.library.load_error",
  );
  const query = useQuery(adminSiteSettingsImagesQueryOptions(search));

  if (query.isPending) {
    return (
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {Array.from({ length: 8 }, (_, index) => (
          <Skeleton className="aspect-square rounded-md" key={index} />
        ))}
      </div>
    );
  }
  if (!query.data) {
    return (
      <Empty role="alert">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <ImageBrokenIcon aria-hidden="true" weight="duotone" />
          </EmptyMedia>
          <EmptyTitle>{tError("title")}</EmptyTitle>
          <EmptyDescription>{tError("desc")}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button
            isLoading={query.isFetching}
            onClick={() => void query.refetch()}
            type="button"
            variant="outline"
          >
            <ArrowsClockwiseIcon aria-hidden="true" />
            {tError("retry")}
          </Button>
        </EmptyContent>
      </Empty>
    );
  }

  const items = query.data.filter(image => isImageAccepted(image, kind));
  if (items.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon" illustration="media">
            <ImagesIcon aria-hidden="true" weight="duotone" />
          </EmptyMedia>
          <EmptyTitle>{t("empty.title")}</EmptyTitle>
          <EmptyDescription>{t("empty.desc")}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <ul
      aria-busy={query.isFetching}
      aria-label={t("label")}
      className="grid grid-cols-3 gap-2 sm:grid-cols-4"
    >
      {items.map(image => (
        <li key={image.id}>
          <button
            aria-pressed={image.id === selectedId}
            className={cn(
              "bg-muted focus-visible:ring-ring/50 flex aspect-square w-full items-center justify-center overflow-hidden rounded-md border p-2 transition-[border-color,box-shadow] duration-150 ease-out outline-none focus-visible:ring-3",
              image.id === selectedId
                ? "border-primary ring-primary ring-2"
                : "border-border hover:border-muted-foreground/60",
            )}
            onClick={() => {
              onPick(image);
            }}
            title={image.name}
            type="button"
          >
            <img
              alt={image.name}
              className="max-h-full max-w-full object-contain"
              loading="lazy"
              src={image.url ?? undefined}
            />
          </button>
        </li>
      ))}
    </ul>
  );
};

/** Picks a public library image or uploads a new one for one image slot. */
export const ImagePickerDialog = ({
  kind,
  onOpenChange,
  onPick,
  open,
  selectedId,
}: {
  kind: SiteSettingsImageKind;
  onOpenChange: (open: boolean) => void;
  onPick: (image: SiteSettingsAdminImage) => void;
  open: boolean;
  selectedId: null | number;
}) => {
  const t = useTranslations("admin.system.general.image");
  const [search, setSearch] = React.useState("");
  const deferredSearch = React.useDeferredValue(search);
  const { remember } = useGeneralImages();
  const pick = (image: SiteSettingsAdminImage) => {
    remember([image]);
    onPick(image);
    onOpenChange(false);
  };

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("library.title")}</DialogTitle>
          <DialogDescription>{t("library.desc")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <MagnifyingGlassIcon
                aria-hidden="true"
                className="text-muted-foreground pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2"
                weight="duotone"
              />
              <Input
                aria-label={t("library.search")}
                className="ps-8"
                onChange={event => {
                  setSearch(event.target.value);
                }}
                placeholder={t("library.search")}
                type="search"
                value={search}
              />
            </div>
            <UploadButton kind={kind} onUploaded={pick} />
          </div>
          <LibraryGrid
            kind={kind}
            onPick={pick}
            search={deferredSearch}
            selectedId={selectedId}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
};

/** A small framed preview of an image, or of what is inherited. */
export const ImageThumb = ({
  className,
  image,
  placeholder,
}: {
  className?: string;
  image: null | SiteSettingsAdminImage | undefined;
  placeholder: React.ReactNode;
}) => (
  <div
    className={cn(
      "bg-muted text-muted-foreground flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-md border p-1.5",
      className,
    )}
  >
    {image?.url ? (
      <img
        alt=""
        className="max-h-full max-w-full object-contain"
        src={image.url}
      />
    ) : (
      placeholder
    )}
  </div>
);

/**
 * One branding image: inherited until a library image is chosen or a new
 * one uploaded, and back to the config with "Use config default".
 */
export const InheritableImageField = ({
  description,
  field,
  inheritedLabel,
  kind,
  label,
  tip,
}: ItemAutoFormComponentProps & {
  /** What the site shows while nothing is chosen. */
  inheritedLabel: React.ReactNode;
  kind: Exclude<SiteSettingsImageKind, "socialImage">;
}) => {
  const t = useTranslations("admin.system.general.image");
  const tInherit = useTranslations("admin.system.general.inherit");
  const { images } = useGeneralImages();
  const [open, setOpen] = React.useState(false);
  const { error, formDescriptionId, formItemId, formMessageId } =
    useFormField();
  const describedBy = error
    ? `${formDescriptionId} ${formMessageId}`
    : formDescriptionId;
  const fileId = field.value as null | number;
  const image = fileId === null ? undefined : images.get(fileId);
  const set = (next: null | number) => {
    field.onChange(next);
    field.onBlur();
  };

  return (
    <>
      <AutoFormLabel htmlFor={undefined} isOptional tip={tip}>
        {label}
      </AutoFormLabel>
      <div
        aria-describedby={describedBy}
        aria-labelledby={`${formItemId}-label`}
        className="flex flex-wrap items-center gap-3"
        id={formItemId}
        role="group"
      >
        <ImageThumb
          image={image}
          placeholder={
            <ImageIcon aria-hidden="true" className="size-5" weight="duotone" />
          }
        />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p className="text-sm leading-relaxed">
            {fileId === null ? (
              <span className="text-muted-foreground">{inheritedLabel}</span>
            ) : (
              <span className="flex flex-wrap items-baseline gap-x-2">
                <span className="truncate font-medium">
                  {image?.name ?? t("unavailable")}
                </span>
                {image?.width && image.height ? (
                  <span className="text-muted-foreground tabular-nums">
                    {image.width}×{image.height}
                  </span>
                ) : null}
              </span>
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => {
                setOpen(true);
              }}
              size="sm"
              type="button"
              variant="outline"
            >
              <ImagesIcon aria-hidden="true" weight="duotone" />
              <ActionSwapText value={fileId === null ? "choose" : "replace"}>
                {fileId === null ? t("choose") : t("replace")}
              </ActionSwapText>
            </Button>
            {fileId === null ? null : (
              <Button
                onClick={() => {
                  set(null);
                }}
                size="sm"
                type="button"
                variant="ghost"
              >
                <ArrowCounterClockwiseIcon aria-hidden="true" />
                {tInherit("use_default")}
              </Button>
            )}
          </div>
        </div>
      </div>
      {!!description && <AutoFormDesc>{description}</AutoFormDesc>}
      <FormMessage />
      <ImagePickerDialog
        kind={kind}
        onOpenChange={setOpen}
        onPick={picked => {
          set(picked.id);
        }}
        open={open}
        selectedId={fileId}
      />
    </>
  );
};
