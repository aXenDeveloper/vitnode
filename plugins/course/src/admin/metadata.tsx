import {
  CaretDownIcon,
  CheckIcon,
  FolderIcon,
  PlusIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";
import { Alert } from "@vitnode/core/components/ui/alert";
import { Button } from "@vitnode/core/components/ui/button";
import { Input } from "@vitnode/core/components/ui/input";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { CourseDraft } from "@/contracts";
import type { Category, NavigationCategory } from "@/discovery";

import { learn } from "@/client";
import { Cover } from "@/cover";
import { categorySchema, coverSchema, pathFor } from "@/discovery";

import { discover } from "./discover-client";
import { Choice, Text } from "./fields";

const presets = [
  "algebra",
  "geometry",
  "words",
  "orbit",
  "waves",
  "none",
] as const;
const key = ["@vitnode/course", "categories", "admin"] as const;
const adminCategories = async () =>
  (await discover({ type: "categories" })).categories ?? [];

// Crop before encoding, discard metadata and never send the original file.
async function encodeCover(file: File) {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 10 * 1024 * 1024
  )
    throw new Error("Unsupported cover");
  const source = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx || source.width * source.height > 40000000)
      throw new Error("Image dimensions");
    const width = Math.min(source.width, source.height * 2);
    const height = width / 2;
    for (const [size, quality] of [
      [960, 0.82],
      [800, 0.72],
      [640, 0.65],
      [480, 0.55],
      [320, 0.45],
    ]) {
      canvas.width = size;
      canvas.height = size / 2;
      ctx.drawImage(
        source,
        (source.width - width) / 2,
        (source.height - height) / 2,
        width,
        height,
        0,
        0,
        size,
        canvas.height,
      );
      const url = canvas.toDataURL("image/webp", quality);
      if (url.length < 65000 && coverSchema.safeParse(url).success) return url;
    }
    throw new Error("Image encoding");
  } finally {
    source.close();
  }
}

export const Metadata = ({
  draft,
  change,
  isAdmin,
}: {
  draft: CourseDraft;
  change: (next: CourseDraft) => void;
  isAdmin: boolean;
}) => {
  const t = useTranslations("@vitnode/course.metadata");
  const categories = useQuery<NavigationCategory[]>({
    queryKey: isAdmin ? key : ["@vitnode/course", "categories", "teaching"],
    queryFn: async () =>
      isAdmin
        ? await adminCategories()
        : ((await learn({ type: "catalog" })).discovery?.categories ?? []),
    retry: false,
    gcTime: 0,
  });
  const upload = useMutation({
    mutationFn: encodeCover,
    networkMode: "always",
    retry: false,
  });
  const cover = draft.cover ?? "algebra";
  return (
    <>
      <div className="grid gap-4 @lg:grid-cols-2">
        {categories.isPending ? (
          <Skeleton className="h-16 w-full" />
        ) : categories.isError ? (
          <Alert variant="warning">{t("load")}</Alert>
        ) : (
          <Choice<string>
            label={t("category")}
            value={String(draft.categoryId ?? "")}
            options={[
              ["", t("uncategorized")],
              ...categories.data.map(
                row => [String(row.id), pathFor(row, categories.data)] as const,
              ),
            ]}
            onChange={id =>
              change({ ...draft, categoryId: id ? Number(id) : undefined })
            }
          />
        )}
        <Choice
          label={t("reviews")}
          options={(["open", "moderated", "off"] as const).map(
            mode => [mode, t(mode)] as const,
          )}
          value={draft.reviewsMode ?? "open"}
          onChange={reviewsMode => change({ ...draft, reviewsMode })}
        />
      </div>
      <fieldset
        className="flex min-w-0 flex-col gap-3"
        disabled={upload.isPending}
      >
        <legend className="pb-2 text-sm font-medium">{t("cover")}</legend>
        <div className="grid grid-cols-2 gap-3 @md:grid-cols-3 @3xl:grid-cols-6">
          {presets.map(preset => (
            <button
              type="button"
              className="bg-card text-card-foreground border-border aria-pressed:ring-primary flex min-w-0 cursor-pointer flex-col gap-2 rounded-lg border p-1.5 text-sm aria-pressed:ring-2"
              key={preset}
              aria-pressed={cover === preset}
              onClick={() => {
                upload.reset();
                change({ ...draft, cover: preset });
              }}
            >
              {preset === "none" ? (
                <span className="bg-muted text-foreground block aspect-[2/1] w-full rounded-md" />
              ) : (
                <Cover
                  cover={preset}
                  className="aspect-[2/1] w-full overflow-hidden rounded-md"
                />
              )}
              <span className="self-center">{t(preset)}</span>
            </button>
          ))}
        </div>
        {cover.startsWith("data:") && (
          <Cover
            cover={cover}
            className="aspect-[2/1] w-full max-w-sm overflow-hidden rounded-xl"
          />
        )}
        <label className="flex flex-col gap-2 text-sm font-medium">
          {upload.isPending ? t("converting") : t("upload")}
          <Input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={event => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) upload.mutate(file);
            }}
          />
        </label>
        {upload.data && (
          <div className="flex flex-wrap items-center gap-3">
            <Cover
              cover={upload.data}
              className="aspect-[2/1] w-full max-w-xs overflow-hidden rounded-lg"
            />
            <Button
              type="button"
              onClick={() => {
                change({ ...draft, cover: upload.data });
                upload.reset();
              }}
            >
              <CheckIcon aria-hidden />
              {t("use")}
            </Button>
          </div>
        )}
        {upload.isError && <Alert variant="warning">{t("failed")}</Alert>}
      </fieldset>
    </>
  );
};

const EditCategory = ({ row, rows }: { row?: Category; rows: Category[] }) => {
  const t = useTranslations("@vitnode/course.metadata");
  const client = useQueryClient();
  const [name, setName] = useState(() => row?.name ?? "");
  const [description, setDescription] = useState(() => row?.description ?? "");
  const [roles, setRoles] = useState(() => row?.roleIds.join(", ") ?? "");
  const [parent, setParent] = useState(() => String(row?.parentId ?? ""));
  const parents = rows.filter(cat => !cat.parentId && cat.id !== row?.id);
  const canMove = !row || !rows.some(cat => cat.parentId === row.id);
  const parsed = categorySchema.safeParse({
    name,
    description,
    parentId: parent ? Number(parent) : null,
    roleIds: [
      ...new Set(
        roles
          .trim()
          .split(/[,\s]+/)
          .filter(Boolean)
          .map(Number),
      ),
    ],
  });
  const valid =
    parsed.success &&
    (!roles.trim() || /^\d+(?:\s*,\s*\d+)*$/.test(roles.trim()));
  const mutation = useMutation({
    mutationFn: discover,
    onSuccess: (result, action) => {
      client.setQueryData(key, result.categories ?? []);
      void client.invalidateQueries({
        queryKey: ["@vitnode/course", "categories", "teaching"],
      });
      toast.success(action.type === "remove" ? t("removed") : t("saved"), {
        description: row?.name ?? name,
      });
      if (!row) {
        setName("");
        setDescription("");
        setRoles("");
        setParent("");
      }
    },
  });
  return (
    <details className="group rounded-xl border" name="course-categories">
      <summary className="flex min-h-12 cursor-pointer items-center gap-2 p-3 text-sm font-medium">
        {row ? (
          <FolderIcon aria-hidden weight="duotone" />
        ) : (
          <PlusIcon aria-hidden />
        )}
        <span className="min-w-0 flex-1 wrap-anywhere">
          {row ? pathFor(row, rows) : t("add")}
        </span>
        <CaretDownIcon
          className="transition-transform group-open:rotate-180"
          aria-hidden
        />
      </summary>
      <fieldset
        className="flex min-w-0 flex-col gap-4 border-t p-4"
        disabled={mutation.isPending}
      >
        <Text
          label={t("name")}
          value={name}
          onChange={setName}
          maxLength={100}
        />
        <Text
          label={t("description")}
          multiline
          value={description}
          onChange={setDescription}
          maxLength={500}
        />
        {canMove && (
          <Choice<string>
            label={t("parent")}
            value={parent}
            onChange={setParent}
            options={[
              ["", t("root")],
              ...parents.map(cat => [String(cat.id), cat.name] as const),
            ]}
          />
        )}
        <Text
          label={t("roles")}
          value={roles}
          onChange={setRoles}
          maxLength={1200}
        />
        <p className="text-muted-foreground text-sm leading-relaxed">
          {t("rolesHelp")}
        </p>
        {!valid && name.trim() && (
          <Alert variant="warning">{t("invalid")}</Alert>
        )}
        <div className="flex flex-wrap gap-3">
          <Button
            type="button"
            disabled={!valid}
            isLoading={mutation.isPending}
            onClick={() => {
              if (valid && parsed.success)
                mutation.mutate({
                  type: "category",
                  id: row?.id,
                  category: parsed.data,
                });
            }}
          >
            <CheckIcon aria-hidden />
            {row ? t("save") : t("add")}
          </Button>
          {row && (
            <ConfirmActionAlertDialog
              title={t("confirm", { name: row.name })}
              description={t("confirmDesc")}
              textSubmit={t("remove")}
              onSubmit={({ onClose }) => {
                onClose();
                mutation.mutate({ type: "remove", id: row.id });
              }}
            >
              <Button type="button" variant="destructive">
                <TrashIcon weight="duotone" aria-hidden />
                {t("remove")}
              </Button>
            </ConfirmActionAlertDialog>
          )}
        </div>
        {mutation.isError && (
          <Alert variant="warning">
            {mutation.variables?.type === "remove" ? t("inUse") : t("error")}
          </Alert>
        )}
      </fieldset>
    </details>
  );
};

/** AdminCP category tree. Mount for administrators with the all-courses permission. */
export const Categories = () => {
  const t = useTranslations("@vitnode/course.metadata");
  const categories = useQuery({
    queryKey: key,
    queryFn: adminCategories,
    retry: false,
    gcTime: 0,
  });
  if (categories.isPending) return <Skeleton className="h-24 w-full" />;
  if (categories.isError) return <Alert variant="warning">{t("load")}</Alert>;
  const rows = categories.data;
  return (
    <section className="bg-card text-card-foreground flex min-w-0 flex-col gap-3 rounded-xl border p-4">
      <h2 className="text-lg font-semibold">{t("categories")}</h2>
      <EditCategory rows={rows} />
      {rows.map(row => (
        <EditCategory key={row.id} row={row} rows={rows} />
      ))}
    </section>
  );
};
