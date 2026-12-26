import type {
  MediaAction,
  MediaFile,
  MediaFolder,
} from "@vitnode/api/lib/media-contract";

import {
  ArrowClockwiseIcon,
  CheckIcon,
  DownloadSimpleIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { formatBytes } from "@vitnode/api/lib/format-bytes";
import React from "react";
import { useLocale } from "use-intl";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";

import type { Item } from "./model";

import { useMediaText } from "./labels";
import { destinationFolders, idsOf, isFolder } from "./model";
import { mediaPage } from "./requests";
import { Thumbnail } from "./tile";

type Change = (action: MediaAction) => Promise<boolean>;
export type Prompt =
  | {
      kind:
        | "createFolder"
        | "move"
        | "rename"
        | "tags"
        | "transfer"
        | "trash"
        | "purge";
      items: Item[];
    }
  | { kind: "revert"; items: Item[]; versionId: number };

export const ChangeDialog = ({
  prompt,
  folders,
  parentId,
  pending,
  onChange,
  onClose,
}: {
  prompt: Prompt;
  folders: MediaFolder[];
  parentId: number | null;
  pending: boolean;
  onChange: Change;
  onClose: () => void;
}) => {
  const t = useMediaText();
  const { kind, items } = prompt;
  const first = items[0];
  const [value, setValue] = React.useState(() =>
    kind === "rename"
      ? first.name
      : kind === "tags" && !isFolder(first)
        ? first.tags.join(", ")
        : "",
  );
  const [target, setTarget] = React.useState<number | null>(null);
  const title = kind === "trash" ? t("moveTrash") : t(kind);
  const onOpenChange = (open: boolean) => {
    if (!open && !pending) onClose();
  };
  const description =
    items.length > 1
      ? t("selectedItems") + " (" + items.length + ")"
      : first?.name;
  if (kind === "trash" || kind === "purge" || kind === "revert") {
    const label =
      kind === "trash"
        ? t("trashHint")
        : kind === "purge"
          ? t("purgeHint")
          : t("versionHint");
    return (
      <ConfirmActionAlertDialog
        open
        onOpenChange={onOpenChange}
        textSubmit={title}
        title={title + " “" + description + "”?"}
        description={label}
        onSubmit={async () => {
          if (
            await onChange(
              prompt.kind === "revert"
                ? {
                    action: "revert",
                    versionId: prompt.versionId,
                    id: first.id,
                  }
                : { action: kind, ids: idsOf(items), folder: isFolder(first) },
            )
          )
            onClose();
        }}
      />
    );
  }
  const clean = value.trim();
  const tags = [
    ...new Set(
      clean
        .split(",")
        .map(tag => tag.trim())
        .filter(Boolean),
    ),
  ];
  const valid =
    kind === "move" ||
    (kind === "transfer"
      ? Number.isSafeInteger(Number(clean)) && Number(clean) > 0
      : kind === "tags"
        ? tags.length <= 20 && tags.every(tag => tag.length <= 48)
        : !!clean && clean !== "." && clean !== ".." && !/[\\/]/.test(clean));
  const submit = async () => {
    if (!valid || pending) return;
    const action: MediaAction =
      kind === "move"
        ? {
            action: "move",
            ids: idsOf(items),
            folder: isFolder(first),
            parentId: target,
          }
        : kind === "createFolder"
          ? { action: "createFolder", parentId, name: clean }
          : kind === "transfer"
            ? { action: "transfer", id: first.id, userId: Number(clean) }
            : kind === "tags"
              ? { action: "tags", id: first.id, tags }
              : {
                  action: "rename",
                  folder: isFolder(first),
                  id: first.id,
                  name: clean,
                };
    if (await onChange(action)) onClose();
  };
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>{title}</DialogTitle>
        {description && <DialogDescription>{description}</DialogDescription>}
        <form
          className="flex flex-col gap-5"
          onSubmit={event => {
            event.preventDefault();
            event.stopPropagation();
            void submit();
          }}
        >
          {kind === "move" ? (
            <label className="flex flex-col gap-2 text-sm">
              {t("destination")}
              <select
                className="bg-background h-11 w-full rounded-lg border px-3 text-base"
                value={target ?? ""}
                onChange={event =>
                  setTarget(Number(event.currentTarget.value) || null)
                }
              >
                <option value="">{t("root")}</option>
                {destinationFolders(folders, items)
                  .filter(({ folder }) => folder.userId === first.userId)
                  .map(({ folder, path }) => (
                    <option key={folder.id} value={folder.id}>
                      {path}
                    </option>
                  ))}
              </select>
            </label>
          ) : (
            <label className="flex flex-col gap-2 text-sm">
              {kind === "tags"
                ? t("tagHelp")
                : kind === "transfer"
                  ? t("ownerId")
                  : kind === "createFolder"
                    ? t("folderName")
                    : t("name")}
              <Input
                className="text-base"
                maxLength={kind === "tags" ? 1000 : 255}
                value={value}
                type={kind === "transfer" ? "number" : "text"}
                onChange={event => setValue(event.currentTarget.value)}
              />
              {kind === "tags" && (
                <span className="text-muted-foreground text-sm">
                  {t("tagsLimit")}
                </span>
              )}
            </label>
          )}
          <DialogFooter>
            <Button
              type="button"
              disabled={pending}
              variant="ghost"
              onClick={onClose}
            >
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={!valid} isLoading={pending}>
              <CheckIcon aria-hidden />
              {kind === "move"
                ? t("moveNow")
                : kind === "createFolder"
                  ? title
                  : t("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export const DetailsDialog = ({
  admin,
  file,
  onClose,
  onPrompt,
  scope,
}: {
  admin: boolean;
  file: MediaFile;
  onClose: () => void;
  onPrompt: (prompt: Prompt) => void;
  scope: string;
}) => {
  const t = useMediaText();
  const locale = useLocale();
  const { data, isError, refetch } = useQuery({
    queryKey: ["media-library", admin, scope, "details", file.id],
    gcTime: 0,
    retry: false,
    queryFn: ({ signal }) => mediaPage(admin, { detailId: file.id }, signal),
  });
  const details = [
    [t("size"), formatBytes(file.size)],
    [t("mimeType"), file.mimeType],
    [t("owner"), file.owner],
    [
      t("dimensions"),
      file.dimensions && file.dimensions.width + " × " + file.dimensions.height,
    ],
    [t("createdAt"), new Date(file.createdAt).toLocaleString(locale)],
    [t("updatedAt"), new Date(file.updatedAt).toLocaleString(locale)],
  ];
  return (
    <Dialog
      open
      onOpenChange={open => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        <DialogTitle>{t("info")}</DialogTitle>
        <div className="flex min-w-0 items-center gap-3">
          <div className="bg-muted flex size-16 shrink-0 items-center justify-center rounded-lg">
            <Thumbnail item={file} />
          </div>
          <div className="min-w-0">
            <DialogDescription className="text-foreground font-medium">
              {file.name}
            </DialogDescription>
            <span className="text-muted-foreground text-sm">
              {t(file.visibility)}
            </span>
          </div>
        </div>
        {!!file.tags.length && (
          <div className="flex flex-wrap gap-1">
            {file.tags.map(tag => (
              <span
                className="bg-muted rounded-md px-2 py-1 text-xs wrap-anywhere"
                key={tag}
              >
                {tag}
              </span>
            ))}
          </div>
        )}
        <dl className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 border-y py-3 text-sm">
          {details.map(
            ([title, value]) =>
              value && (
                <React.Fragment key={title}>
                  <dt className="text-muted-foreground">{title}</dt>
                  <dd className="text-end wrap-anywhere">{value}</dd>
                </React.Fragment>
              ),
          )}
        </dl>
        {isError ? (
          <div role="alert">
            {t("error")}{" "}
            <Button variant="link" onClick={() => void refetch()}>
              <ArrowClockwiseIcon aria-hidden />
              {t("retry")}
            </Button>
          </div>
        ) : !data ? (
          <Skeleton className="h-16" />
        ) : (
          <>
            {data.policy.usage && (
              <section>
                <h3 className="mb-2 text-sm font-medium">{t("usage")}</h3>
                <ul className="text-muted-foreground flex flex-col gap-2 text-sm">
                  {data.usage.length ? (
                    data.usage.map(value => (
                      <li key={value} className="wrap-anywhere">
                        {value}
                      </li>
                    ))
                  ) : (
                    <li>{t("unused")}</li>
                  )}
                </ul>
              </section>
            )}
            {data.policy.versions && data.versions.length > 0 && (
              <section>
                <h3 className="mb-2 text-sm font-medium">{t("versions")}</h3>
                {data.versions.map(version => (
                  <div
                    key={version.id}
                    className="flex items-center gap-2 py-1 text-sm"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate">{version.name}</div>
                      <div className="text-muted-foreground text-xs">
                        {new Date(version.createdAt).toLocaleString(locale)} ·{" "}
                        {formatBytes(version.size)}
                      </div>
                    </div>
                    {version.url && (
                      <a
                        href={version.url}
                        download={version.name}
                        aria-label={t("download")}
                        className="p-2"
                      >
                        <DownloadSimpleIcon aria-hidden className="size-4" />
                      </a>
                    )}
                    {data.policy.replace && (
                      <Button
                        size="sm"
                        type="button"
                        variant="outline"
                        onClick={() =>
                          onPrompt({
                            kind: "revert",
                            versionId: version.id,
                            items: [file],
                          })
                        }
                      >
                        <ArrowClockwiseIcon aria-hidden />
                        {t("revert")}
                      </Button>
                    )}
                  </div>
                ))}
              </section>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};
