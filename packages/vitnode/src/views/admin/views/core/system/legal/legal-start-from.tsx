import type { LegalDocumentKind } from "@vitnode/api/lib/legal";

import {
  FileArrowDownIcon,
  FileIcon,
  WarningIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { pickLegalTranslation } from "@vitnode/api/lib/legal";
import { cn } from "cn";
import { useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import { MotionFeatures } from "@/components/motion-features";
import { RichTextContent } from "@/components/rich-text";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { modalActionsClassName } from "@/components/ui/modal-scrim";
import { Skeleton } from "@/components/ui/skeleton";
import { formatLegalDay } from "@/views/legal/format";

import type { AdminLegalDocument } from "./legal-admin-query";

import { adminLegalVersionQueryOptions } from "./legal-admin-query";
import { LegalLoadError } from "./legal-load-error";
import { useHasUnsavedLegalDraft } from "./legal-unsaved";

/** The new preview settles in: a 4px rise and a fade, fade only with reduced motion. */
const ENTER =
  "transition-[opacity,translate] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] starting:translate-y-1 starting:opacity-0 motion-reduce:transition-opacity motion-reduce:starting:translate-y-0";

const VersionText = ({
  kind,
  version,
}: {
  kind: LegalDocumentKind;
  version: number;
}) => {
  const locale = useLocale();
  const query = useQuery(adminLegalVersionQueryOptions(kind, version));
  if (query.isPending) {
    return (
      <div aria-busy="true" className="flex flex-col gap-3">
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
      </div>
    );
  }
  if (query.isError) {
    return (
      <LegalLoadError
        isLoading={query.isFetching}
        onRetry={() => void query.refetch()}
      />
    );
  }
  const translation = query.data
    ? pickLegalTranslation(
        query.data.translations,
        locale,
        query.data.defaultLanguageCode,
      )?.translation
    : undefined;
  if (!translation) return null;

  return (
    <article
      className={cn("flex flex-col gap-3", ENTER)}
      lang={translation.languageCode}
    >
      <h3 className="text-lg font-semibold text-balance">
        {translation.title}
      </h3>
      {translation.summary ? (
        <p className="bg-muted/70 rounded-lg px-3 py-2 text-sm leading-relaxed whitespace-pre-line">
          {translation.summary}
        </p>
      ) : null}
      <RichTextContent
        // The editor's page-sized headings, scaled to the preview.
        className="text-sm leading-relaxed [&_h2]:mt-4! [&_h2]:mb-1! [&_h2]:text-base! [&_h2]:font-semibold! [&_h2]:tracking-normal!"
        content={translation.body}
        zoomImages={false}
      />
    </article>
  );
};

const Option = ({
  children,
  onSelect,
  selected,
}: {
  children: React.ReactNode;
  onSelect: () => void;
  selected: boolean;
}) => {
  const reduceMotion = useReducedMotion();

  return (
    <button
      aria-pressed={selected}
      className={cn(
        "focus-visible:ring-ring/50 relative flex w-full items-start gap-3 rounded-md px-3 py-2 text-start transition-colors duration-150 outline-none focus-visible:ring-3 focus-visible:ring-inset",
        selected ? "text-foreground" : "hover:bg-muted focus-visible:bg-muted",
      )}
      onClick={onSelect}
      type="button"
    >
      {selected ? (
        // One highlight that glides to the picked row.
        <m.span
          aria-hidden
          className="bg-primary/10 absolute inset-0 rounded-md"
          layoutId="legal-start-from-selected"
          transition={
            reduceMotion
              ? { duration: 0 }
              : { type: "spring", visualDuration: 0.25, bounce: 0 }
          }
        />
      ) : null}
      <span className="relative flex min-w-0 flex-1 items-start gap-3">
        {children}
      </span>
    </button>
  );
};

/**
 * "Start from…": a dialog listing the document's versions, with the picked
 * one's text beside the list, that loads it (or a blank document) into the
 * draft form. Nothing is saved until the form is. Render it inside the draft
 * form: it warns when loading would replace unsaved changes.
 */
export const LegalStartFromButton = ({
  currentVersion,
  document,
  isLoading,
  onLoad,
}: {
  /** The version the form's text came from, marked in the list. */
  currentVersion: null | number;
  document: AdminLegalDocument;
  isLoading: boolean;
  /** Loads the version into the form; `null` starts blank. */
  onLoad: (version: null | number) => void;
}) => {
  const t = useTranslations("admin.system.legal.editor");
  const tStatus = useTranslations("core.legal.status");
  const locale = useLocale();
  const isDirty = useHasUnsavedLegalDraft();
  const [open, setOpen] = React.useState(false);
  const [selected, setSelected] = React.useState<null | number>(
    document.effective?.version ?? document.versions[0]?.version ?? null,
  );
  if (document.versions.length === 0) return null;

  return (
    <>
      <Button
        isLoading={isLoading}
        onClick={() => {
          setOpen(true);
        }}
        size="sm"
        variant="ghost"
      >
        <FileArrowDownIcon aria-hidden="true" weight="duotone" />
        {t("start_from_button")}
      </Button>
      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent className="flex max-h-[calc(100dvh-4rem)] flex-col gap-4 sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>{t("start_title")}</DialogTitle>
            <DialogDescription>{t("start_desc")}</DialogDescription>
          </DialogHeader>
          <div className="grid flex-1 gap-4 max-md:shrink-0 md:min-h-0 md:grid-cols-[16rem_minmax(0,1fr)]">
            <MotionFeatures withLayoutAndDrag>
              <ul
                aria-label={t("versions")}
                className="flex flex-col gap-1 overflow-y-auto overscroll-contain max-md:max-h-48"
              >
                {document.versions.map(item => (
                  <li key={item.version}>
                    <Option
                      onSelect={() => {
                        setSelected(item.version);
                      }}
                      selected={selected === item.version}
                    >
                      <span className="text-muted-foreground w-7 shrink-0 pt-0.5 text-sm tabular-nums">
                        v{item.version}
                      </span>
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate text-sm font-medium">
                          {item.title}
                        </span>
                        <span className="text-muted-foreground text-xs">
                          {tStatus(item.status)} ·{" "}
                          {formatLegalDay(item.effectiveAt, locale)}
                          {currentVersion === item.version
                            ? ` · ${t("start_current")}`
                            : ""}
                        </span>
                      </span>
                    </Option>
                  </li>
                ))}
                <li className="mt-1 border-t pt-1">
                  <Option
                    onSelect={() => {
                      setSelected(null);
                    }}
                    selected={selected === null}
                  >
                    <FileIcon
                      aria-hidden="true"
                      className="text-muted-foreground mt-0.5 size-4"
                      weight="duotone"
                    />
                    <span className="text-sm">{t("start_blank")}</span>
                  </Option>
                </li>
              </ul>
            </MotionFeatures>
            <div className="bg-muted/30 overflow-y-auto overscroll-contain rounded-lg border p-4 max-md:max-h-[40dvh] md:min-h-64">
              {selected === null ? (
                <p
                  className={cn(
                    "text-muted-foreground text-sm leading-relaxed",
                    ENTER,
                  )}
                >
                  {t("start_blank_desc")}
                </p>
              ) : (
                // Re-mounts per version, so each new text plays the enter.
                <VersionText
                  key={selected}
                  kind={document.kind}
                  version={selected}
                />
              )}
            </div>
          </div>
          <DialogFooter className="items-center sm:justify-between">
            <p
              className={cn(
                "flex items-center gap-1.5 text-sm max-sm:justify-center",
                isDirty ? "text-warn" : "text-muted-foreground",
              )}
            >
              {isDirty ? (
                <WarningIcon
                  aria-hidden="true"
                  className="size-4"
                  weight="duotone"
                />
              ) : null}
              {isDirty ? t("start_replaces") : t("start_nothing_saved")}
            </p>
            <div className={modalActionsClassName}>
              <DialogClose render={<Button variant="ghost" />}>
                {t("cancel")}
              </DialogClose>
              <Button
                onClick={() => {
                  setOpen(false);
                  onLoad(selected);
                }}
              >
                <FileArrowDownIcon aria-hidden="true" weight="duotone" />
                {selected === null
                  ? t("start_load_blank")
                  : t("start_load", { version: selected })}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};
