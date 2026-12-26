import {
  ArrowClockwiseIcon,
  ArrowCounterClockwiseIcon,
  ArrowSquareOutIcon,
  ClockCounterClockwiseIcon,
  CloudArrowUpIcon,
  EyeIcon,
  FloppyDiskIcon,
  ShapesIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@vitnode/core/components/ui/dialog";
import { DynamicIcon } from "@vitnode/core/components/ui/dynamic-icon";
import { Input } from "@vitnode/core/components/ui/input";
import { NativeSelect } from "@vitnode/core/components/ui/native-select";
import React from "react";
import { toast } from "sonner";
import { useFormatter, useTranslations } from "use-intl";

import type { AdminDocItem, DocSaveInput } from "@/api/types";

import type { DocLink } from "./blocks";
import type { Change, Revision } from "./queries";
import type { TreeRow } from "./tree";

import { Failed, Loading, pageUrl, Source, Status } from "./common";
import { changePage, DocsFailure, historyQuery, savePage } from "./queries";
import { inputOf, parentPath, slug } from "./tree";

const Blocks = React.lazy(async () =>
  import("./blocks").then(mod => ({ default: mod.Blocks })),
);
const IconPicker = React.lazy(async () =>
  import("@vitnode/core/components/ui/icon-picker").then(mod => ({
    default: mod.IconPicker,
  })),
);
const Preview = React.lazy(async () => import("./preview"));

const History = ({
  adminId,
  id,
  restore,
}: {
  adminId: number;
  id: number;
  restore?: (page: AdminDocItem) => void;
}) => {
  const t = useTranslations("@vitnode/docs.admin");
  const format = useFormatter();
  const query = useQuery(historyQuery(adminId, id));
  if (query.isPending) return <Loading />;
  if (!query.data)
    return <Failed error={query.error} retry={() => void query.refetch()} />;
  if (!query.data.length) return <p>{t("no_history")}</p>;
  return (
    <div className="flex flex-col divide-y">
      {query.data.map(page => (
        <details className="py-3" key={page.version}>
          <summary className="cursor-pointer wrap-anywhere">
            {page.title} ·{" "}
            {format.dateTime(new Date(page.updatedAt), {
              dateStyle: "medium",
              timeStyle: "short",
            })}
          </summary>
          <div className="flex flex-col gap-3 py-3">
            <code className="break-all">{pageUrl(page.path)}</code>
            {page.kind === "page" ? <Preview page={page} /> : null}
            {restore ? (
              <Button
                onClick={() => restore(page)}
                type="button"
                variant="outline"
              >
                <ArrowCounterClockwiseIcon aria-hidden />
                {t("restore")}
              </Button>
            ) : null}
          </div>
        </details>
      ))}
    </div>
  );
};

interface EditorProps {
  adminId: number;
  initial: DocSaveInput;
  status: TreeRow["status"];
  canEdit: boolean;
  canPublish: boolean;
  canDelete: boolean;
  canManage: boolean;
  links: DocLink[];
  closed: readonly string[];
  occupied: ReadonlySet<string>;
  setGuard: (dirty: boolean, pending: boolean) => void;
  refresh: (id?: number) => Promise<void>;
}

export const PageEditor = ({
  adminId,
  initial,
  status,
  canEdit,
  canPublish,
  canDelete,
  canManage,
  links,
  closed,
  occupied,
  setGuard,
  refresh,
}: EditorProps) => {
  const t = useTranslations("@vitnode/docs.admin");
  const [value, setValue] = React.useState(initial);
  const [saved, setSaved] = React.useState(initial);
  const [publication, setPublication] = React.useState(status);
  const [busy, setBusy] = React.useState<"save" | "auto" | Change | null>(null);
  const [editorKey, resetEditor] = React.useReducer(n => n + 1, 0);
  const [error, setError] = React.useState("");
  const [panel, setPanel] = React.useState<
    "preview" | "history" | "icon" | null
  >(null);
  const automatic = React.useRef(!initial.id);
  const running = React.useRef(false);
  const id = saved.id;
  const dirty = saved !== value;
  const live = publication === "published" || publication === "changed";
  const issue = closed.includes(parentPath(value.path))
    ? t("closed", { path: parentPath(value.path) })
    : occupied.has(value.path) && (!id || value.path !== initial.path)
      ? t("collision", { path: value.path })
      : "";
  const valid =
    value.title.trim().length > 0 &&
    !issue &&
    (value.kind === "page" || !!value.path) &&
    (value.kind !== "link" || !!value.href);
  const editable = canEdit && (canManage || value.kind === "page");

  React.useEffect(() => {
    setGuard(dirty, busy !== null);
  }, [busy, dirty, setGuard]);

  // Adopt a newer revision only while the local copy is clean.
  if (
      !busy &&
      !dirty &&
      initial.id &&
      (initial.version ?? 0) > (saved.version ?? 0)
    ) {
      setValue(initial);
      setSaved(initial);
      setPublication(status);
      resetEditor();
    }


  const patch = (change: Partial<DocSaveInput>) => {
    setError("");
    setValue(old => ({ ...old, ...change }));
  };

  const run = async (action: Change | "save" | "auto") => {
    if (running.current) return false;
    running.current = true;
    setBusy(action);
    setError("");
    try {
      let revision: Revision | undefined =
        id && saved.version !== undefined
          ? { id, version: saved.version }
          : undefined;
      if (dirty && action !== "delete" && action !== "unpublish") {
        revision = await savePage(inputOf(value));
        automatic.current = false;
        const snapshot = { ...value, ...revision };
        setSaved(snapshot);
        setValue(current =>
          current === value ? snapshot : { ...current, ...revision },
        );
        setPublication(live ? "changed" : "draft");
        if (action === "publish") await refresh(snapshot.id);
      }
      if (!revision) return false;
      if (action !== "save" && action !== "auto") {
        const response = await changePage(action, revision);
        if (action !== "delete") {
          const committed = {
            ...value,
            id: revision.id,
            version: response.version,
          };
          setSaved(committed);
          setValue(current =>
            current.content === value.content
              ? committed
              : { ...current, version: response.version },
          );
          setPublication(action === "publish" ? "published" : "draft");
        }
      }
      if (action !== "auto")
        toast.success(t(`done.${action}`), { description: value.title });
      await refresh(action === "delete" ? undefined : revision.id);
      return true;
    } catch (reason) {
      const failure = t(
        `errors.${reason instanceof DocsFailure ? reason.reason : "failed"}`,
      );
      setError(failure);
      if (action === "delete" || action === "unpublish") toast.error(failure);
      return false;
    } finally {
      running.current = false;
      setBusy(null);
    }
  };

  const autosave = React.useEffectEvent(() => {
    void run("auto");
  });
  React.useEffect(() => {
    if (!editable || !dirty || !valid || error || busy || !value.path) return;
    const timeout = window.setTimeout(() => autosave(), 3500);
    return () => window.clearTimeout(timeout);
  }, [busy, dirty, editable, error, valid, value]);

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <Source value="admin" />
        <Status value={publication} />
        <span aria-live="polite" className="text-muted-foreground text-sm">
          {busy === "auto"
            ? t("saving")
            : dirty
              ? t("unsaved")
              : id
                ? t("saved")
                : ""}
        </span>
        {id && live ? (
          <a
            className="inline-flex items-center gap-1 text-sm underline-offset-4 hover:underline"
            href={pageUrl(saved.path)}
            rel="noreferrer"
            target="_blank"
          >
            <ArrowSquareOutIcon aria-hidden weight="duotone" />
            {t("open")}
          </a>
        ) : null}
      </div>
      <fieldset
        className="flex min-w-0 flex-col gap-4"
        disabled={!editable || (!!busy && busy !== "auto")}
      >
        {!id && canManage ? (
          <label className="flex flex-col gap-2 text-sm font-medium">
            {t("type")}
            <NativeSelect
              className="w-full"
              onChange={event =>
                patch({ kind: event.target.value as DocSaveInput["kind"] })
              }
              value={value.kind}
            >
              {(["page", "folder", "link", "separator"] as const).map(kind => (
                <option key={kind} value={kind}>
                  {t(`kind.${kind}`)}
                </option>
              ))}
            </NativeSelect>
          </label>
        ) : null}
        <div className="flex min-w-0 items-end gap-2">
          <Button
            aria-label={t("icon")}
            onClick={() => setPanel("icon")}
            size="icon"
            type="button"
            variant="outline"
          >
            {value.icon ? (
              <DynamicIcon name={value.icon} />
            ) : (
              <ShapesIcon aria-hidden weight="duotone" />
            )}
          </Button>
          <label className="flex min-w-0 flex-1 flex-col gap-2 text-sm font-medium">
            {t("title")}
            <Input
              autoComplete="off"
              maxLength={255}
              onChange={event => {
                const title = event.target.value;
                patch({
                  title,
                  ...(automatic.current
                    ? {
                        path: [parentPath(initial.path), slug(title)]
                          .filter(Boolean)
                          .join("/"),
                      }
                    : {}),
                });
              }}
              required
              value={value.title}
            />
          </label>
        </div>
        <label className="flex flex-col gap-2 text-sm font-medium">
          {t("path")}
          <Input
            aria-invalid={!!issue}
            readOnly={!!id && !canManage}
            maxLength={512}
            autoComplete="off"
            onChange={event => {
              automatic.current = false;
              patch({ path: event.target.value });
            }}
            spellCheck={false}
            value={value.path}
          />
          <span className="text-muted-foreground font-mono text-xs break-all">
            {pageUrl(value.path)}
          </span>
        </label>
        {issue ? (
          <p className="text-destructive text-sm" role="alert">
            {issue}
          </p>
        ) : null}
        {value.kind === "link" ? (
          <label className="flex flex-col gap-2 text-sm font-medium">
            {t("target")}
            <Input
              onChange={event => patch({ href: event.target.value })}
              value={value.href}
            />
          </label>
        ) : null}
        {value.kind === "page" ? (
          <>
            <label className="flex flex-col gap-2 text-sm font-medium">
              {t("description")}
              <Input
                maxLength={500}
                onChange={event => patch({ description: event.target.value })}
                value={value.description}
              />
            </label>
            <React.Suspense fallback={<Loading />}>
              {editable ? (
                <Blocks
                  key={editorKey}
                  links={links}
                  onChange={content => patch({ content })}
                  value={value.content}
                />
              ) : (
                <Preview page={value} />
              )}
            </React.Suspense>
          </>
        ) : null}
      </fieldset>
      {error ? (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2 pointer-coarse:gap-y-3">
        {editable ? (
          <Button
            disabled={!dirty || !valid || !!busy}
            isLoading={busy === "save"}
            onClick={() => void run("save")}
            type="button"
            variant="outline"
          >
            <FloppyDiskIcon aria-hidden weight="duotone" />
            {t("save")}
          </Button>
        ) : null}
        {value.kind === "page" ? (
          <Button
            onClick={() => setPanel("preview")}
            type="button"
            variant="ghost"
          >
            <EyeIcon aria-hidden weight="duotone" />
            {t("preview")}
          </Button>
        ) : null}
        {id ? (
          <Button
            onClick={() => setPanel("history")}
            type="button"
            variant="ghost"
          >
            <ClockCounterClockwiseIcon aria-hidden />
            {t("history")}
          </Button>
        ) : null}
        {canPublish &&
        (value.kind === "page" || canManage) &&
        (dirty || publication !== "published") ? (
          <Button
            disabled={!!busy || !valid || (!id && !dirty)}
            isLoading={busy === "publish"}
            onClick={() => void run("publish")}
            type="button"
          >
            <CloudArrowUpIcon aria-hidden weight="duotone" />
            {t("publish")}
          </Button>
        ) : null}
        {id && live && canPublish && (value.kind === "page" || canManage) ? (
          <ConfirmActionAlertDialog
            description={t("unpublish_desc")}
            onSubmit={async ({ onClose }) => {
              if (await run("unpublish")) onClose();
            }}
            textSubmit={t("unpublish")}
            title={t("unpublish_title", { title: value.title })}
          >
            <Button disabled={!!busy || dirty} type="button" variant="outline">
              <ArrowClockwiseIcon aria-hidden />
              {t("unpublish")}
            </Button>
          </ConfirmActionAlertDialog>
        ) : null}
        {id &&
        canDelete &&
        (!live || canPublish) &&
        (value.kind === "page" || canManage) ? (
          <ConfirmActionAlertDialog
            description={t("delete_desc")}
            onSubmit={async ({ onClose }) => {
              if (await run("delete")) onClose();
            }}
            textSubmit={t("delete")}
            title={t("delete_title", { title: value.title })}
          >
            <Button
              disabled={!!busy || dirty}
              type="button"
              variant="destructive"
            >
              <TrashIcon aria-hidden weight="duotone" />
              {t("delete")}
            </Button>
          </ConfirmActionAlertDialog>
        ) : null}
      </div>
      <Dialog
        onOpenChange={open => {
          if (!open) setPanel(null);
        }}
        open={!!panel}
      >
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{t(panel ?? "preview")}</DialogTitle>
          </DialogHeader>
          <React.Suspense fallback={<Loading />}>
            {panel === "history" && id ? (
              <History
                adminId={adminId}
                id={id}
                restore={
                  editable && !busy && !dirty
                    ? page => {
                        patch({ ...inputOf(page), id, version: saved.version });
                        resetEditor();
                        setPanel(null);
                      }
                    : undefined
                }
              />
            ) : null}
            {panel === "preview" ? <Preview page={value} /> : null}
            {panel === "icon" ? (
              <>
                <IconPicker
                  onSelect={icon => {
                    patch({ icon });
                    setPanel(null);
                  }}
                  value={value.icon}
                  weights={["duotone"]}
                />
                <Button
                  onClick={() => {
                    patch({ icon: "" });
                    setPanel(null);
                  }}
                  type="button"
                  variant="outline"
                >
                  <TrashIcon aria-hidden weight="duotone" />
                  {t("remove_icon")}
                </Button>
              </>
            ) : null}
          </React.Suspense>
        </DialogContent>
      </Dialog>
    </div>
  );
};
