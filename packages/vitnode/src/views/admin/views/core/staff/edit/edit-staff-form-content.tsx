import type {
  PermissionsStaffArgs,
  PermissionStaffScope,
  PermissionStaffType,
} from "@vitnode/api/lib/permission-staff";

import {
  MagnifyingGlassMinusIcon,
  ChecksIcon,
  PuzzlePieceIcon,
  ShieldIcon,
  FloppyDiskIcon,
  MagnifyingGlassIcon,
  ShieldCheckIcon,
  SparkleIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";
import type {
  StaffPermissionItem,
  StaffPluginGroup,
  StaffScopeFamily,
  StaffScopeIssue,
} from "@/views/admin/views/core/staff/staff-model";

import { RevealPanel } from "@/components/reveal-panel";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardTitle,
  CardContent,
  CardIcon,
  CardPanel,
  CardHeader,
  CardDescription,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyMessage } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { useLastPresent } from "@/hooks/use-last-present";
import { isAdminConfirmationCancelled } from "@/views/admin/views/core/shared/admin-mutation";
import {
  countGrantedStaffPermissions,
  setStaffPermissionsChecked,
  staffPermissionDependents,
  staffPermissionItems,
  staffPermissionsForSubmit,
  staffScopeIssues,
  toggleStaffPermission,
} from "@/views/admin/views/core/staff/staff-model";

import type { StaffRowIssue } from "./staff-module-section";

import { SelectableCard } from "../selectable-card";
import { StaffModuleSection } from "./staff-module-section";

export type { StaffRowIssue } from "./staff-module-section";

const StaffScopeDialogContent = React.lazy(
  async () => await import("./scope/scope-dialog"),
);

const issuesFromResponse = (message: string | undefined): StaffScopeIssue[] => {
  if (!message) return [];
  try {
    const body: unknown = JSON.parse(message);
    if (
      typeof body === "object" &&
      body !== null &&
      "issues" in body &&
      Array.isArray(body.issues)
    ) {
      return body.issues as StaffScopeIssue[];
    }
  } catch {
    return [];
  }

  return [];
};

export interface EditStaffFormProps {
  families: StaffScopeFamily[];
  grantedKeys: readonly string[];
  grantedScopes?: Readonly<Record<string, PermissionStaffScope>>;
  id: string;
  /** Performs the write. */
  onSave: (args: {
    id: string;
    permissions: PermissionsStaffArgs[];
    type: PermissionStaffType;
    unrestricted: boolean;
  }) => Promise<AdminMutationResult<unknown>>;
  /** Called after a save the API accepted - navigation, cache, or both. */
  onSaved: () => Promise<void> | void;
  plugins: StaffPluginGroup[];
  type: PermissionStaffType;
  unrestricted: boolean;
}

export const EditStaffFormContent = ({
  families,
  grantedKeys,
  grantedScopes = {},
  id,
  onSave,
  onSaved,
  plugins,
  type,
  unrestricted: defaultUnrestricted,
}: EditStaffFormProps) => {
  const t = useTranslations("admin.staff.edit");
  const tError = useTranslations("core.global.errors");
  const [mode, setMode] = React.useState<"restricted" | "unrestricted">(
    defaultUnrestricted ? "unrestricted" : "restricted",
  );
  const [isLoading, setIsLoading] = React.useState(false);
  const panelId = React.useId();
  const [query, setQuery] = React.useState("");
  const [selectedPluginId, setSelectedPluginId] = React.useState(
    () => plugins[0]?.pluginId ?? "",
  );
  const [openModules, setOpenModules] = React.useState<Set<string>>(
    () => new Set(),
  );

  const allItems = React.useMemo(
    () => staffPermissionItems(plugins),
    [plugins],
  );

  const [saved] = React.useState(
    () =>
      new Set(
        defaultUnrestricted ? allItems.map(item => item.key) : grantedKeys,
      ),
  );
  const [checked, setChecked] = React.useState<Set<string>>(
    () => new Set(grantedKeys),
  );
  const [scopes, setScopes] = React.useState<
    Record<string, PermissionStaffScope | undefined>
  >(() => ({ ...grantedScopes }));
  const [openScope, setEditingScope] =
    React.useState<null | StaffPermissionItem>(null);
  const editingScope = useLastPresent(openScope);
  const [showIssues, setShowIssues] = React.useState(false);
  const [serverIssues, setServerIssues] = React.useState<StaffScopeIssue[]>([]);

  const labelByKey = React.useMemo(
    () => new Map(allItems.map(item => [item.key, item.label] as const)),
    [allItems],
  );
  const dependents = React.useMemo(
    () => staffPermissionDependents(allItems),
    [allItems],
  );

  const filteredPlugins = React.useMemo(() => {
    const value = query.trim().toLowerCase();
    if (!value) return plugins;

    return plugins.filter(
      plugin =>
        plugin.label.toLowerCase().includes(value) ||
        plugin.pluginId.toLowerCase().includes(value),
    );
  }, [plugins, query]);

  const selectedPlugin =
    filteredPlugins.find(plugin => plugin.pluginId === selectedPluginId) ??
    filteredPlugins[0];

  const scopeIssues = React.useMemo(
    () => staffScopeIssues({ checked, items: allItems, scopes }),
    [allItems, checked, scopes],
  );
  const issuesByKey = React.useMemo(() => {
    const map = new Map<string, StaffRowIssue[]>();
    const visible = [...(showIssues ? scopeIssues : []), ...serverIssues];
    for (const issue of visible) {
      const list = map.get(issue.key) ?? [];
      if (
        !list.some(
          existing =>
            existing.type === issue.type &&
            existing.dependency ===
              ("dependency" in issue ? issue.dependency : undefined),
        )
      ) {
        list.push({
          dependency: "dependency" in issue ? issue.dependency : undefined,
          type: issue.type,
        });
      }
      map.set(issue.key, list);
    }

    return map;
  }, [scopeIssues, serverIssues, showIssues]);

  const familyById = React.useMemo(
    () => new Map(families.map(family => [family.id, family] as const)),
    [families],
  );
  const editingFamily = editingScope?.scopeFamily
    ? (familyById.get(editingScope.scopeFamily) ?? {
        description: null,
        id: editingScope.scopeFamily,
        label: editingScope.scopeFamily,
      })
    : null;
  const editingModuleScoped = editingScope
    ? allItems.filter(
        item =>
          item.plugin === editingScope.plugin &&
          item.module === editingScope.module &&
          item.scopeFamily === editingScope.scopeFamily,
      )
    : [];

  const onToggle = (key: string, value: boolean) => {
    setChecked(previous =>
      toggleStaffPermission({ checked: previous, dependents, key, value }),
    );
  };

  const setKeysChecked = (keys: string[], value: boolean) => {
    setChecked(previous =>
      setStaffPermissionsChecked({ checked: previous, keys, value }),
    );
  };

  /** Brings a permission's row into view: its plugin, with its module open. */
  const revealPermission = (key: string) => {
    const item = allItems.find(entry => entry.key === key);
    if (!item) return;
    setQuery("");
    setSelectedPluginId(item.plugin);
    setOpenModules(previous =>
      new Set(previous).add(`${item.plugin}:${item.module}`),
    );
  };

  const reportIssue = (issue: StaffScopeIssue) => {
    revealPermission(issue.key);
    toast.error(t("scope.issues.title"), {
      description: t(
        `scope.issues.${issue.type}` as "scope.issues.missing_scope",
        {
          dependency:
            "dependency" in issue
              ? (labelByKey.get(issue.dependency) ?? issue.dependency)
              : "",
          permission: labelByKey.get(issue.key) ?? issue.key,
        },
      ),
    });
  };

  const onSubmit = async () => {
    const unrestricted = mode === "unrestricted";
    setServerIssues([]);

    if (!unrestricted && scopeIssues.length > 0) {
      setShowIssues(true);
      reportIssue(scopeIssues[0]);

      return;
    }

    setIsLoading(true);

    const result = await onSave({
      id,
      permissions: staffPermissionsForSubmit({
        checked,
        items: allItems,
        scopes,
        unrestricted,
      }),
      type,
      unrestricted,
    });

    if ("error" in result) {
      setIsLoading(false);
      if (isAdminConfirmationCancelled(result.error)) return;

      const issues =
        result.error.status === 400
          ? issuesFromResponse(result.error.message)
          : [];
      if (issues.length > 0) {
        setServerIssues(issues);
        reportIssue(issues[0]);

        return;
      }
      toast.error(t("error"), {
        description:
          result.error.status === 403
            ? t("self")
            : tError("internal_server_error"),
      });

      return;
    }

    toast.success(t("success"), { description: t("success_desc") });
    await onSaved();
  };

  return (
    <div className="@container/staff-form flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardIcon>
            <ShieldIcon aria-hidden weight="duotone" />
          </CardIcon>
          <CardTitle render={<h2 />}>{t("mode.label")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2 p-2 @3xl/staff-form:grid-cols-2">
          <SelectableCard
            disabled={isLoading}
            description={t("mode.unrestricted.desc")}
            icon={
              <span className="bg-warn/10 text-warn flex size-8 shrink-0 items-center justify-center rounded-lg">
                <SparkleIcon aria-hidden className="size-4" weight="duotone" />
              </span>
            }
            onSelect={() => {
              setMode("unrestricted");
            }}
            selected={mode === "unrestricted"}
            title={t("mode.unrestricted.label")}
          />
          <SelectableCard
            disabled={isLoading}
            description={t("mode.restricted.desc")}
            icon={
              <span className="bg-primary/10 text-primary flex size-8 shrink-0 items-center justify-center rounded-lg">
                <ShieldCheckIcon
                  aria-hidden
                  className="size-4"
                  weight="duotone"
                />
              </span>
            }
            onSelect={() => {
              setMode("restricted");
            }}
            selected={mode === "restricted"}
            title={t("mode.restricted.label")}
          />
        </CardContent>
      </Card>

      <RevealPanel id={panelId} open={mode === "restricted"}>
        {plugins.length === 0 ? (
          <p className="text-muted-foreground">{t("no_permissions")}</p>
        ) : (
          <div className="grid grid-cols-1 items-start gap-4 @3xl/staff-form:grid-cols-[15rem_minmax(0,1fr)] @5xl/staff-form:grid-cols-[18rem_minmax(0,1fr)]">
            <Card
              size="sm"
              render={<aside />}
              className="@3xl/staff-form:sticky @3xl/staff-form:top-4"
            >
              <div className="relative p-2">
                <MagnifyingGlassIcon
                  aria-hidden
                  className="text-muted-foreground pointer-events-none absolute inset-s-5 top-1/2 size-4 -translate-y-1/2"
                  weight="duotone"
                />
                <Input
                  aria-label={t("search_plugins")}
                  className="ps-9"
                  onChange={event => {
                    setQuery(event.target.value);
                  }}
                  placeholder={t("search_plugins")}
                  value={query}
                />
              </div>

              {filteredPlugins.length > 0 ? (
                <CardContent className="flex max-h-56 flex-col gap-0.5 overflow-y-auto p-1 @3xl/staff-form:max-h-[60dvh]">
                  {filteredPlugins.map(plugin => {
                    const isSelected =
                      plugin.pluginId === selectedPlugin?.pluginId;
                    const total = plugin.modules.reduce(
                      (sum, module) => sum + module.permissions.length,
                      0,
                    );
                    const granted = plugin.modules.reduce(
                      (sum, module) =>
                        sum +
                        countGrantedStaffPermissions(
                          module.permissions,
                          checked,
                        ),
                      0,
                    );

                    return (
                      <button
                        aria-pressed={isSelected}
                        className={cn(
                          "focus-visible:outline-ring flex min-h-11 w-full shrink-0 cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-start transition-colors duration-150 outline-none focus-visible:outline-2 focus-visible:-outline-offset-2",
                          isSelected
                            ? "bg-accent text-accent-foreground"
                            : "hover:bg-muted/60",
                        )}
                        key={plugin.pluginId}
                        onClick={() => {
                          setSelectedPluginId(plugin.pluginId);
                        }}
                        type="button"
                      >
                        <span
                          className={cn(
                            "grid size-7 shrink-0 place-items-center rounded-md text-xs font-semibold uppercase",
                            isSelected
                              ? "bg-primary text-primary-foreground"
                              : "bg-muted text-muted-foreground",
                          )}
                          aria-hidden
                        >
                          {plugin.label.charAt(0)}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-sm font-medium">
                          {plugin.label}
                        </span>
                        <span className="text-muted-foreground text-xs tabular-nums">
                          <span className="sr-only">
                            {t("granted", { granted, total })}
                          </span>
                          <span aria-hidden>
                            <SlidingNumber value={granted} />/{total}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </CardContent>
              ) : null}
            </Card>

            <Card className="@container/permissions">
              {selectedPlugin ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <CardIcon>
                        <PuzzlePieceIcon weight="duotone" aria-hidden />
                      </CardIcon>
                      <div className="min-w-0">
                        <CardTitle render={<h2 />}>
                          {selectedPlugin.label}
                        </CardTitle>
                        <CardDescription className="text-xs">
                          {selectedPlugin.pluginId}
                        </CardDescription>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <Button
                        onClick={() => {
                          setKeysChecked(
                            staffPermissionItems([selectedPlugin]).map(
                              item => item.key,
                            ),
                            true,
                          );
                        }}
                        size="sm"
                        variant="ghost"
                      >
                        <ChecksIcon aria-hidden />
                        {t("select_all")}
                      </Button>
                      <Button
                        onClick={() => {
                          setKeysChecked(
                            staffPermissionItems([selectedPlugin]).map(
                              item => item.key,
                            ),
                            false,
                          );
                        }}
                        size="sm"
                        variant="ghost"
                      >
                        <XIcon aria-hidden />
                        {t("clear_all")}
                      </Button>
                    </div>
                  </div>

                  <CardPanel>
                    {selectedPlugin.modules.map(module => {
                      const moduleKey = `${selectedPlugin.pluginId}:${module.module}`;

                      return (
                        <StaffModuleSection
                          checked={checked}
                          issuesByKey={issuesByKey}
                          key={moduleKey}
                          labelByKey={labelByKey}
                          module={module}
                          onEditScope={setEditingScope}
                          onOpenChange={value => {
                            setOpenModules(previous => {
                              const next = new Set(previous);
                              if (value) {
                                next.add(moduleKey);
                              } else {
                                next.delete(moduleKey);
                              }

                              return next;
                            });
                          }}
                          onToggle={onToggle}
                          onToggleModule={(target, value) => {
                            setKeysChecked(
                              target.permissions.map(
                                permission => permission.key,
                              ),
                              value,
                            );
                          }}
                          open={openModules.has(moduleKey)}
                          saved={saved}
                          scopes={scopes}
                          t={t}
                        />
                      );
                    })}
                  </CardPanel>
                </>
              ) : (
                <EmptyMessage
                  illustration="search"
                  icon={
                    <MagnifyingGlassMinusIcon aria-hidden weight="duotone" />
                  }
                  role="status"
                >
                  {t("search_empty", { query: query.trim() })}
                </EmptyMessage>
              )}
            </Card>
          </div>
        )}
      </RevealPanel>

      <div className="flex justify-end">
        <Button
          className="w-full @md/staff-form:w-auto"
          isLoading={isLoading}
          onClick={onSubmit}
        >
          <FloppyDiskIcon aria-hidden weight="duotone" />
          {t("save")}
        </Button>
      </div>

      <Dialog
        onOpenChange={open => {
          if (!open) setEditingScope(null);
        }}
        open={openScope !== null}
      >
        <DialogContent className="sm:max-w-lg">
          {editingScope && editingFamily ? (
            <>
              <DialogHeader>
                <DialogTitle className="text-balance">
                  {t("scope.title", { permission: editingScope.label })}
                </DialogTitle>
                <DialogDescription className="text-pretty">
                  {editingFamily.description ??
                    t("scope.desc", { family: editingFamily.label })}
                </DialogDescription>
              </DialogHeader>
              <React.Suspense
                fallback={
                  <div className="flex flex-col gap-3">
                    <Skeleton className="h-16 w-full" />
                    <Skeleton className="h-16 w-full" />
                  </div>
                }
              >
                <StaffScopeDialogContent
                  family={editingFamily}
                  moduleScopedCount={editingModuleScoped.length}
                  onApply={(scope, applyToModule) => {
                    const keys = applyToModule
                      ? editingModuleScoped.map(item => item.key)
                      : [editingScope.key];
                    setScopes(previous => {
                      const next = { ...previous };
                      for (const key of keys) next[key] = scope;

                      return next;
                    });
                    setServerIssues([]);
                    setEditingScope(null);
                  }}
                  onCancel={() => {
                    setEditingScope(null);
                  }}
                  value={scopes[editingScope.key]}
                />
              </React.Suspense>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
};
