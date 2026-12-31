import type {
  FilterAction,
  FilterMatch,
} from "@vitnode/api/lib/moderation/spam/const";

import {
  FileArrowUpIcon,
  UploadIcon,
  WarningIcon,
} from "@phosphor-icons/react/ssr";
import {
  FILTER_ACTIONS,
  FILTER_MATCH,
  WORD_FILTER_LIMITS,
} from "@vitnode/api/lib/moderation/spam/const";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

import type { AdminWordFilter, AdminWordFilterInput } from "./word-filter-api";
import type {
  WordFilterImportFormat,
  WordFilterImportRow,
  WordFilterImportStatus,
} from "./word-filter-io";

import { ACTION_ICON, ACTION_TONE } from "./word-filter-action";
import { parseWordFilterImport } from "./word-filter-io";

const STATUS_TONE = {
  new: "success",
  exists: "secondary",
  duplicate: "outline",
  invalid: "destructive",
} as const satisfies Record<WordFilterImportStatus, string>;

export interface WordFilterImportProps {
  filters: readonly AdminWordFilter[];
  onClose: () => void;
  onImport: (body: {
    filters: AdminWordFilterInput[];
    overwrite: boolean;
  }) => Promise<AdminMutationResult<{ created: number[]; updated: number[] }>>;
  /** Reverts an import: deletes what it created, restores what it changed. */
  onUndo: (args: {
    created: number[];
    previous: AdminWordFilter[];
  }) => Promise<boolean>;
}

/** Where the lines come from: typed, pasted, dropped or picked as a file. */
const ImportSource = ({
  format,
  onTextChange,
  text,
}: {
  format: WordFilterImportFormat;
  onTextChange: (text: string) => void;
  text: string;
}) => {
  const t = useTranslations("admin.moderation.word_filter");
  const fileRef = React.useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = React.useState(false);

  const readFile = async (file: File) => {
    onTextChange(await file.text());
  };

  return (
    <div
      className={cn(
        "flex flex-col gap-2 rounded-lg transition-[box-shadow] duration-150",
        dragging && "ring-primary ring-offset-background ring-2 ring-offset-2",
      )}
      onDragLeave={() => {
        setDragging(false);
      }}
      onDragOver={event => {
        event.preventDefault();
        setDragging(true);
      }}
      onDrop={event => {
        event.preventDefault();
        setDragging(false);
        const file = event.dataTransfer.files[0];
        if (file) void readFile(file);
      }}
    >
      <Textarea
        aria-label={t("import.label")}
        className="field-sizing-fixed h-32 font-mono"
        onChange={event => {
          onTextChange(event.target.value);
        }}
        placeholder={"casino*\nbuy followers\nfree robux"}
        spellCheck={false}
        value={text}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          onClick={() => fileRef.current?.click()}
          size="sm"
          variant="outline"
        >
          <FileArrowUpIcon aria-hidden="true" weight="duotone" />
          {t("import.choose_file")}
        </Button>
        <input
          accept=".csv,.json,.txt,text/plain,text/csv,application/json"
          hidden
          onChange={event => {
            const file = event.target.files?.[0];
            if (file) void readFile(file);
            event.target.value = "";
          }}
          ref={fileRef}
          type="file"
        />
        <span className="text-muted-foreground text-xs">
          {t("import.drop_hint")}
        </span>
        {text.trim() === "" ? null : (
          <Badge className="ms-auto" variant="outline">
            {format === "lines" ? "TXT" : format.toUpperCase()}
          </Badge>
        )}
      </div>
    </div>
  );
};

/** The action and match type of every line that names none. */
const ImportDefaults = ({
  action,
  match,
  onActionChange,
  onMatchChange,
}: {
  action: FilterAction;
  match: FilterMatch;
  onActionChange: (action: FilterAction) => void;
  onMatchChange: (match: FilterMatch) => void;
}) => {
  const t = useTranslations("admin.moderation.word_filter");

  return (
    <div className="bg-muted/40 flex flex-col gap-2 rounded-lg p-3">
      <span className="text-muted-foreground text-xs font-medium">
        {t("import.defaults")}
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup
          aria-label={t("form.action")}
          className="max-w-full flex-wrap"
          onValueChange={next => {
            if (next[0]) onActionChange(next[0] as FilterAction);
          }}
          size="sm"
          value={[action]}
        >
          {FILTER_ACTIONS.map(value => {
            const Icon = ACTION_ICON[value];

            return (
              <ToggleGroupItem key={value} value={value}>
                <Icon aria-hidden="true" weight="duotone" />
                {t(`action_short.${value}`)}
              </ToggleGroupItem>
            );
          })}
        </ToggleGroup>
        <ToggleGroup
          aria-label={t("form.match")}
          className="max-w-full flex-wrap"
          onValueChange={next => {
            if (next[0]) onMatchChange(next[0] as FilterMatch);
          }}
          size="sm"
          value={[match]}
        >
          {FILTER_MATCH.map(value => (
            <ToggleGroupItem key={value} value={value}>
              {t(`match.${value}`)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
    </div>
  );
};

const ImportPreviewList = ({
  overwrite,
  rows,
}: {
  overwrite: boolean;
  rows: readonly WordFilterImportRow[];
}) => {
  const t = useTranslations("admin.moderation.word_filter");

  return (
    <ul className="ring-foreground/10 h-56 divide-y overflow-y-auto rounded-lg ring-1">
      {rows.map(row => {
        const Icon = ACTION_ICON[row.input.action];
        const counts = row.status === "new" || row.status === "exists";

        return (
          <li
            className="flex min-w-0 items-center gap-3 px-3 py-2"
            key={`${row.line}-${row.input.pattern}`}
          >
            <span className="text-muted-foreground w-6 shrink-0 text-end text-xs tabular-nums">
              {row.line}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span
                className={cn(
                  "truncate font-mono text-sm",
                  row.status === "invalid" && "text-muted-foreground",
                )}
              >
                {row.input.pattern || "—"}
              </span>
              {row.status === "new" && row.normalized ? (
                <span className="text-muted-foreground truncate font-mono text-xs">
                  {t("import.saved_as", { pattern: row.normalized })}
                </span>
              ) : null}
            </span>
            {counts ? (
              <Badge
                className="hidden sm:inline-flex"
                variant={ACTION_TONE[row.input.action]}
              >
                <Icon
                  aria-hidden="true"
                  data-icon="inline-start"
                  weight="duotone"
                />
                {t(`action.${row.input.action}`)}
              </Badge>
            ) : null}
            <Badge
              className="w-24 justify-center"
              variant={STATUS_TONE[row.status]}
            >
              {row.status === "exists" && overwrite
                ? t("import.status.update")
                : t(`import.status.${row.status}`)}
            </Badge>
          </li>
        );
      })}
    </ul>
  );
};

/**
 * The body of the Import dialog: paste or drop a CSV, JSON or plain list,
 * preview what each line becomes, import with Undo.
 */
export const WordFilterImport = ({
  filters,
  onClose,
  onImport,
  onUndo,
}: WordFilterImportProps) => {
  const t = useTranslations("admin.moderation.word_filter");
  const overwriteId = React.useId();
  const [text, setText] = React.useState("");
  const [action, setAction] = React.useState<FilterAction>("replace");
  const [match, setMatch] = React.useState<FilterMatch>("word");
  const [overwrite, setOverwrite] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  const { format, rows } = React.useMemo(
    () => parseWordFilterImport(text, { action, match }, filters),
    [text, action, match, filters],
  );
  const countOf = (status: WordFilterImportStatus) =>
    rows.filter(row => row.status === status).length;
  const fresh = countOf("new");
  const existing = countOf("exists");
  const skipped = countOf("invalid") + countOf("duplicate");
  const total = fresh + (overwrite ? existing : 0);
  const overLimit = filters.length + fresh > WORD_FILTER_LIMITS.maxFilters;

  const submit = async () => {
    setSaving(true);
    const result = await onImport({
      filters: rows
        .filter(row => row.status === "new" || row.status === "exists")
        .map(row => row.input),
      overwrite,
    }).finally(() => {
      setSaving(false);
    });

    if ("error" in result) {
      toast.error(t("import.error"), {
        description: result.error.message?.includes("limit_reached")
          ? t("limit", { max: WORD_FILTER_LIMITS.maxFilters })
          : t("import.error_desc"),
      });

      return;
    }

    const { created, updated } = result.data;
    const updatedIds = new Set(updated);
    const previous = filters.filter(filter => updatedIds.has(filter.id));
    onClose();
    toast.success(t("import.success"), {
      action: {
        label: t("import.undo"),
        onClick: () => {
          void onUndo({ created, previous }).then(done => {
            if (done) {
              toast.success(t("import.undone"), {
                description: t("import.undone_desc"),
              });
            } else {
              toast.error(t("import.undo_error"), {
                description: t("import.undo_error_desc"),
              });
            }
          });
        },
      },
      description: t("import.success_desc", {
        created: created.length,
        updated: updated.length,
      }),
      duration: 6000,
    });
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("import.title")}</DialogTitle>
        <DialogDescription>{t("import.desc")}</DialogDescription>
      </DialogHeader>

      <div className="flex min-w-0 flex-col gap-4">
        <ImportSource format={format} onTextChange={setText} text={text} />

        <ImportDefaults
          action={action}
          match={match}
          onActionChange={setAction}
          onMatchChange={setMatch}
        />

        {/* A fixed-height preview, so the dialog never grows or jumps as lines arrive. */}
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex min-h-6 flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <span>
              {t.rich("import.count_new", {
                count: fresh,
                b: chunks => (
                  <span className="font-semibold tabular-nums">{chunks}</span>
                ),
              })}
            </span>
            <span className="text-muted-foreground">
              {t.rich("import.count_exists", {
                count: existing,
                b: chunks => (
                  <span className="text-foreground font-semibold tabular-nums">
                    {chunks}
                  </span>
                ),
              })}
            </span>
            {skipped > 0 ? (
              <span className="text-muted-foreground">
                {t.rich("import.count_skipped", {
                  count: skipped,
                  b: chunks => (
                    <span className="text-destructive font-semibold tabular-nums">
                      {chunks}
                    </span>
                  ),
                })}
              </span>
            ) : null}
            {existing > 0 ? (
              <div className="ms-auto flex items-center gap-2">
                <Switch
                  checked={overwrite}
                  id={overwriteId}
                  onCheckedChange={setOverwrite}
                  size="sm"
                />
                <Label htmlFor={overwriteId}>{t("import.overwrite")}</Label>
              </div>
            ) : null}
          </div>
          {rows.length === 0 ? (
            <p className="text-muted-foreground flex h-56 items-center justify-center rounded-lg border border-dashed px-4 text-center text-sm">
              {t("import.preview_empty")}
            </p>
          ) : (
            <ImportPreviewList overwrite={overwrite} rows={rows} />
          )}
          {overLimit ? (
            <Alert variant="warning">
              <WarningIcon aria-hidden="true" weight="duotone" />
              <AlertDescription>
                {t("limit", { max: WORD_FILTER_LIMITS.maxFilters })}
              </AlertDescription>
            </Alert>
          ) : null}
        </div>
      </div>

      <DialogFooter>
        <Button onClick={onClose} variant="outline">
          {t("import.cancel")}
        </Button>
        <Button
          disabled={total === 0 || overLimit}
          isLoading={saving}
          onClick={() => {
            void submit();
          }}
        >
          <UploadIcon aria-hidden="true" />
          {t("import.submit", { count: total })}
        </Button>
      </DialogFooter>
    </>
  );
};

export default WordFilterImport;
