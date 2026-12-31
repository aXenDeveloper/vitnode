import type {
  PermissionsStaffArgs,
  PermissionStaffScope,
  PermissionStaffType,
} from "@vitnode/api/lib/permission-staff";

import {
  MagnifyingGlassMinusIcon,
  ShieldIcon,
  FloppyDiskIcon,
  ShieldCheckIcon,
  SparkleIcon,
} from "@phosphor-icons/react/ssr";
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
} from "@/components/ui/card";
import { EmptyMessage } from "@/components/ui/empty";
import { isAdminConfirmationCancelled } from "@/views/admin/views/core/shared/admin-mutation";
import {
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
import { StaffPluginHeader, StaffPluginNav } from "./staff-plugin-nav";
import { StaffScopeDialog } from "./staff-scope-dialog";

export type { StaffRowIssue } from "./staff-module-section";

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

/** What to show on each permission's row, without the same issue twice. */
const rowIssuesByKey = (issues: readonly StaffScopeIssue[]) => {
  const map = new Map<string, StaffRowIssue[]>();
  for (const issue of issues) {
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

type StaffMode = "restricted" | "unrestricted";

const StaffModeCard = ({
  disabled,
  mode,
  onModeChange,
}: {
  disabled: boolean;
  mode: StaffMode;
  onModeChange: (mode: StaffMode) => void;
}) => {
  const t = useTranslations("admin.staff.edit");

  return (
    <Card>
      <CardHeader>
        <CardIcon>
          <ShieldIcon aria-hidden weight="duotone" />
        </CardIcon>
        <CardTitle render={<h2 />}>{t("mode.label")}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-2 p-2 @3xl/staff-form:grid-cols-2">
        <SelectableCard
          disabled={disabled}
          description={t("mode.unrestricted.desc")}
          icon={
            <span className="bg-warn/10 text-warn flex size-8 shrink-0 items-center justify-center rounded-lg">
              <SparkleIcon aria-hidden className="size-4" weight="duotone" />
            </span>
          }
          onSelect={() => {
            onModeChange("unrestricted");
          }}
          selected={mode === "unrestricted"}
          title={t("mode.unrestricted.label")}
        />
        <SelectableCard
          disabled={disabled}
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
            onModeChange("restricted");
          }}
          selected={mode === "restricted"}
          title={t("mode.restricted.label")}
        />
      </CardContent>
    </Card>
  );
};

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
  const [mode, setMode] = React.useState<StaffMode>(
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
  const [editingScope, setEditingScope] =
    React.useState<null | StaffPermissionItem>(null);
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
  const issuesByKey = React.useMemo(
    () => rowIssuesByKey([...(showIssues ? scopeIssues : []), ...serverIssues]),
    [scopeIssues, serverIssues, showIssues],
  );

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
      // Stays on after a success, until the list opens; `onSave` never rejects.
      // react-doctor-disable-next-line react-doctor/no-loading-flag-reset-outside-finally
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
      <StaffModeCard disabled={isLoading} mode={mode} onModeChange={setMode} />

      <RevealPanel id={panelId} open={mode === "restricted"}>
        {plugins.length === 0 ? (
          <p className="text-muted-foreground">{t("no_permissions")}</p>
        ) : (
          <div className="grid grid-cols-1 items-start gap-4 @3xl/staff-form:grid-cols-[15rem_minmax(0,1fr)] @5xl/staff-form:grid-cols-[18rem_minmax(0,1fr)]">
            <StaffPluginNav
              checked={checked}
              onQueryChange={setQuery}
              onSelect={setSelectedPluginId}
              plugins={filteredPlugins}
              query={query}
              selectedPluginId={selectedPlugin?.pluginId}
            />

            <Card className="@container/permissions">
              {selectedPlugin ? (
                <>
                  <StaffPluginHeader
                    onCheckAll={value => {
                      setKeysChecked(
                        staffPermissionItems([selectedPlugin]).map(
                          item => item.key,
                        ),
                        value,
                      );
                    }}
                    plugin={selectedPlugin}
                  />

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

      <StaffScopeDialog
        families={families}
        items={allItems}
        onApply={(keys, scope) => {
          setScopes(previous => {
            const next = { ...previous };
            for (const key of keys) next[key] = scope;

            return next;
          });
          setServerIssues([]);
          setEditingScope(null);
        }}
        onClose={() => {
          setEditingScope(null);
        }}
        permission={editingScope}
        scopes={scopes}
      />
    </div>
  );
};
