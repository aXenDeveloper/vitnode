import type { PluginRoutePageProps } from "@vitnode/core/routing";

import {
  ArrowLeftIcon,
  ArrowSquareOutIcon,
  BookOpenIcon,
  CopyIcon,
  PlusIcon,
} from "@phosphor-icons/react/ssr";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useBlocker } from "@tanstack/react-router";
import { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";
import { useLanguages } from "@vitnode/core/components/languages-provider";
import { Button, buttonVariants } from "@vitnode/core/components/ui/button";
import { Empty } from "@vitnode/core/components/ui/empty";
import { Input } from "@vitnode/core/components/ui/input";
import { NativeSelect } from "@vitnode/core/components/ui/native-select";
import { PageTitle } from "@vitnode/core/components/ui/page-title";
import { useBeforeUnload } from "@vitnode/core/hooks/use-before-unload";
import { useAdminPermission } from "@vitnode/core/tanstack/admin";
import React from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";
import { docsOptions, files, folders } from "virtual:vitnode-docs";

import type { AdminDocItem, DocSaveInput } from "@/api/types";

import { docsHeadings } from "@/public/rich-text";
import { staffPermissions } from "@/staff-permissions";

import type { Selection } from "../routes";
import type { DocsRouteData } from "./queries";
import type { TreeRow } from "./tree";

import { Failed, Loading, pageUrl, repoUrl, Source, Status } from "./common";
import { Outline } from "./outline";
import { adminDocsRoute, historyQuery, reorder, treeQuery } from "./queries";
import {
  emptyPage,
  filterRows,
  inputOf,
  makeTree,
  parentPath,
  reorderItems,
} from "./tree";

const Editor = React.lazy(async () =>
  import("./editor").then(mod => ({ default: mod.PageEditor })),
);
const permissions = staffPermissions.admin.pages;
export const route = adminDocsRoute<Selection>("pages");

const flatten = (rows: TreeRow[]): TreeRow[] =>
  rows.flatMap(row => [row, ...flatten(row.children)]);

const Inspect = ({ row }: { row: TreeRow }) => {
  const t = useTranslations("@vitnode/docs.admin");
  const file = row.file;
  const href = file && repoUrl(file.file);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        <Source value={row.source} />
        <Status value={row.status} />
      </div>
      <h2 className="text-2xl font-semibold wrap-anywhere">{row.title}</h2>
      <code className="text-muted-foreground text-sm break-all">
        {pageUrl(row.path)}
      </code>
      {file ? (
        <>
          <p className="text-sm leading-relaxed">{file.description}</p>
          <div className="bg-muted text-muted-foreground flex flex-wrap items-center justify-between gap-2 rounded-lg p-3">
            <code className="text-sm break-all">{file.file}</code>
            <Button
              aria-label={t("copy")}
              onClick={() => {
                void navigator.clipboard.writeText(file.file).then(
                  () => toast.success(t("copied"), { description: file.file }),
                  () => toast.error(t("errors.failed")),
                );
              }}
              size="icon-sm"
              variant="ghost"
            >
              <CopyIcon aria-hidden weight="duotone" />
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {href ? (
              <a
                className={buttonVariants({ variant: "outline" })}
                href={href}
                rel="noreferrer"
                target="_blank"
              >
                <ArrowSquareOutIcon aria-hidden weight="duotone" />
                {t("open_file")}
              </a>
            ) : null}
            <a
              className={buttonVariants()}
              href={pageUrl(row.path)}
              rel="noreferrer"
              target="_blank"
            >
              <BookOpenIcon aria-hidden weight="duotone" />
              {t("open")}
            </a>
          </div>
          <iframe
            className="h-96 w-full rounded-lg border"
            loading="lazy"
            sandbox="allow-scripts"
            src={pageUrl(row.path)}
            title={row.title}
          />
        </>
      ) : (
        <p className="text-muted-foreground text-sm">{t("folder_help")}</p>
      )}
    </div>
  );
};

const pageLinks = (rows: TreeRow[]) =>
  rows.flatMap(row => {
    if (row.kind !== "page" || row.status === "draft") return [];
    const page = { href: pageUrl(row.path), title: row.title };
    return [
      page,
      ...(row.item
        ? docsHeadings(row.item.content).map(heading => ({
            href: page.href + heading.url,
            title: page.title + " / " + heading.title,
          }))
        : []),
    ];
  });

const Workspace = ({
  adminId,
  items,
  closed,
  selection,
  filesOnly,
}: {
  adminId: number;
  items: AdminDocItem[];
  closed: readonly string[];
  selection: Selection;
  filesOnly: boolean;
}) => {
  const t = useTranslations("@vitnode/docs.admin");
  const currentLocale = useLocale();
  const languages = useLanguages();
  const client = useQueryClient();
  const canEdit = useAdminPermission(permissions.canEdit) && !filesOnly;
  const canPublish = useAdminPermission(permissions.canPublish) && !filesOnly;
  const canManage = useAdminPermission(permissions.canManageTree) && !filesOnly;
  const canDelete = useAdminPermission(permissions.canDelete) && !filesOnly;
  const initial = items.find(item => item.id === selection.item);
  const [locale, setLocale] = React.useState(initial?.locale ?? currentLocale);
  const [key, setKey] = React.useState(() =>
    initial
      ? initial.kind === "folder"
        ? "folder:" + initial.path
        : "item:" + String(initial.id)
      : selection.file !== undefined
        ? "file:" +
          (files.find(file => file.path === selection.file)?.file ?? "")
        : "",
  );
  const [term, setTerm] = React.useState("");
  const [source, setSource] = React.useState("");
  const [status, setStatus] = React.useState("");
  const [start, setStart] = React.useState<DocSaveInput>();
  const [pendingAction, setPendingAction] = React.useState<() => void>();
  const [dirty, setDirty] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const guard = React.useCallback((nextDirty: boolean, pending: boolean) => {
    setDirty(nextDirty);
    setBusy(pending);
  }, []);
  const blocker = useBlocker({
    enableBeforeUnload: false,
    withResolver: true,
    shouldBlockFn: () => dirty || busy,
  });
  useBeforeUnload(dirty || busy);
  const change = (action: () => void) => {
    if (busy) return;
    if (dirty) setPendingAction(() => action);
    else action();
  };

  const pages = React.useMemo(
    () =>
      makeTree(
        files.filter(file => !file.locale || file.locale === locale),
        folders,
        items.filter(
          item => item.locale.toLowerCase() === locale.toLowerCase(),
        ),
        locale,
      ),
    [items, locale],
  );
  const all = React.useMemo(() => flatten(pages), [pages]);
  const links = React.useMemo(() => pageLinks(all), [all]);
  const filtered = filterRows(pages, term, source, status);
  const focus =
    all.find(row => row.key === key) ??
    (!key ? (all.find(row => row.item?.kind === "page") ?? all[0]) : undefined);
  const folder =
    key && focus?.kind === "folder"
      ? focus.path
      : key
        ? parentPath(focus?.path ?? "")
        : "";
  const locked = new Set(folders.map(row => row.path));
  if (docsOptions.source !== "admin" && files.length) locked.add("");
  const allowed =
    canManage && !term && !source && !status && !busy && !dirty && !start;
  const mobileDetail = key !== "" || !!start;
  const refresh = async (id?: number) => {
    if (id === undefined) {
      setKey("");
      setStart(undefined);
      guard(false, false);
    } else {
      setStart(entry => (entry ? { ...entry, id } : undefined));
      client.removeQueries({
        queryKey: historyQuery(adminId, id).queryKey,
        type: "inactive",
      });
    }
    await client.invalidateQueries({ queryKey: treeQuery(adminId).queryKey });
  };
  const mutation = useMutation({
    mutationFn: reorder,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: treeQuery(adminId).queryKey });
      toast.success(t("reordered"), { description: pageUrl(folder) });
    },
    onError: () => toast.error(t("errors.conflict")),
  });
  const select = (row?: TreeRow) =>
    change(() => {
      guard(false, false);
      setStart(undefined);
      setKey(row?.key ?? "");
    });
  const add = () =>
    change(() => {
      guard(false, false);
      setStart(emptyPage(locale, folder, (all.length + 1) * 10));
      setKey("new");
    });
  const addButton =
    canEdit && !start ? (
      <Button
        disabled={busy || closed.includes(folder)}
        disabledTooltip={
          closed.includes(folder) ? t("closed", { path: folder }) : undefined
        }
        onClick={add}
        type="button"
      >
        <PlusIcon aria-hidden />
        {t("add")}
      </Button>
    ) : null;
  const form = start ?? (focus?.item && inputOf(focus.item));

  return (
    <>
      <PageTitle desc={t("pages_desc")} h1={t("nav.pages")}>
        <NativeSelect
          aria-label={t("locale")}
          disabled={busy}
          onChange={event => {
            const value = event.target.value;
            change(() => {
              guard(false, false);
              setStart(undefined);
              setKey("");
              setLocale(value);
            });
          }}
          value={locale}
        >
          {languages.map(lang => (
            <option key={lang.code} value={lang.code}>
              {lang.name}
            </option>
          ))}
        </NativeSelect>
        {addButton}
      </PageTitle>
      <div className="@container/docs">
        <div className="grid min-w-0 items-start gap-4 @4xl/docs:grid-cols-[20rem_minmax(0,1fr)]">
          <aside
            className={
              (mobileDetail ? "hidden @4xl/docs:flex" : "flex") +
              " bg-card text-card-foreground min-w-0 flex-col gap-3 rounded-xl border p-3"
            }
          >
            <Input
              aria-label={t("find")}
              onChange={event => setTerm(event.target.value)}
              placeholder={t("find")}
              type="search"
              value={term}
            />
            <div className="grid min-w-0 grid-cols-2 gap-2">
              <NativeSelect
                aria-label={t("sources")}
                className="w-full"
                onChange={event => setSource(event.target.value)}
                size="sm"
                value={source}
              >
                <option value="">{t("sources")}</option>
                {(["admin", "files"] as const).map(name => (
                  <option key={name} value={name}>
                    {t(`source.${name}`)}
                  </option>
                ))}
              </NativeSelect>
              <NativeSelect
                aria-label={t("statuses")}
                className="w-full"
                onChange={event => setStatus(event.target.value)}
                size="sm"
                value={status}
              >
                <option value="">{t("statuses")}</option>
                {(["published", "draft", "changed", "deployed"] as const).map(
                  name => (
                    <option key={name} value={name}>
                      {t(`status.${name}`)}
                    </option>
                  ),
                )}
              </NativeSelect>
            </div>
            {filtered.length ? (
              <Outline
                active={focus?.key}
                locked={locked}
                move={
                  !allowed || mutation.isPending
                    ? undefined
                    : (rows, from, to) => {
                        const changes = reorderItems(rows, from, to);
                        if (
                          changes.length &&
                          (canPublish ||
                            rows.every(row => row.status === "draft"))
                        )
                          mutation.mutate(changes);
                        else if (changes.length)
                          toast.error(t("errors.denied"));
                      }
                }
                rows={filtered}
                select={row => select(row)}
              />
            ) : (
              <Empty>{all.length ? t("no_results") : t("empty")}</Empty>
            )}
          </aside>
          <section
            className={
              (mobileDetail ? "flex" : "hidden @4xl/docs:flex") +
              " bg-card text-card-foreground min-w-0 flex-col gap-4 rounded-xl border p-4 sm:p-6"
            }
          >
            <Button
              className={start ? "hidden" : "self-start @4xl/docs:hidden"}
              onClick={() => select()}
              size="sm"
              variant="ghost"
            >
              <ArrowLeftIcon aria-hidden className="rtl:rotate-180" />
              {t("back")}
            </Button>
            {!start && canEdit && closed.includes(folder) ? (
              <p className="text-muted-foreground text-sm">
                {t("closed", { path: folder })}
              </p>
            ) : null}
            {form ? (
              <React.Suspense fallback={<Loading />}>
                <Editor
                  adminId={adminId}
                  canDelete={canDelete}
                  canEdit={canEdit}
                  canManage={canManage}
                  canPublish={canPublish}
                  closed={closed}
                  initial={form}
                  key={start ? "new" : String(form.id)}
                  links={links}
                  occupied={
                    new Set(
                      all
                        .filter(row => row.item?.id !== form.id || !row.item)
                        .map(row => row.path),
                    )
                  }
                  refresh={refresh}
                  setGuard={guard}
                  status={focus?.status ?? "draft"}
                />
              </React.Suspense>
            ) : focus ? (
              <Inspect row={focus} />
            ) : (
              <Empty>{t("empty")}</Empty>
            )}
            {start ? (
              <Button
                className="self-start"
                disabled={busy}
                onClick={() => select()}
                variant="outline"
              >
                <ArrowLeftIcon aria-hidden />
                {t("back")}
              </Button>
            ) : null}
          </section>
        </div>
      </div>
      <ConfirmActionAlertDialog
        description={t("discard_desc")}
        onOpenChange={open => {
          if (!open) {
            blocker.reset?.();
            setPendingAction(undefined);
          }
        }}
        onSubmit={({ onClose }) => {
          guard(false, false);
          pendingAction?.();
          blocker.proceed?.();
          onClose();
        }}
        open={!!pendingAction || blocker.status === "blocked"}
        textSubmit={t("discard")}
        title={t("discard_title")}
      />
    </>
  );
};

const Pages = ({
  loaderData,
  search,
}: PluginRoutePageProps<DocsRouteData, Selection>) => {
  const query = useQuery(treeQuery(loaderData.adminId));
  if (query.isPending) return <Loading />;
  if (!query.data)
    return <Failed error={query.error} retry={() => void query.refetch()} />;
  return (
    <Workspace
      adminId={loaderData.adminId}
      closed={query.data.manifest.closedFolders}
      filesOnly={query.data.source === "files"}
      items={query.data.items}
      key={
        String(loaderData.adminId) +
        ":" +
        String(search.item ?? search.file ?? "")
      }
      selection={search}
    />
  );
};

export default Pages;
