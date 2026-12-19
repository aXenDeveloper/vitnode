import type { AnnouncementTarget } from "@vitnode/api/lib/announcements/const";

import { MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import React from "react";
import { useTranslations } from "use-intl";

import type { ItemAutoFormComponentProps } from "@/components/form/auto-form";

import { AutoFormDesc } from "@/components/form/common/desc";
import { AutoFormLabel } from "@/components/form/common/label";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";

import type { ModcpAnnouncementAccess } from "./announcements-api";

import { placementResourcesQueryOptions } from "./announcements-api";

export interface KnownTarget {
  context: string[];
  label: null | string;
}

const keyOf = (target: Pick<AnnouncementTarget, "family" | "resourceId">) =>
  `${target.family}|${target.resourceId}`;

/**
 * Picks the forums (or other registered resources) a scoped notice shows in.
 * The server lists only resources the moderator may manage notices in, says
 * where they may also publish, and offers "include descendants" only where
 * they hold the subtree.
 */
export const AnnouncementTargetPicker = ({
  access,
  familyLabel,
  field,
  known: initialKnown,
  label,
  description,
  otherProps,
}: ItemAutoFormComponentProps & {
  access: ModcpAnnouncementAccess;
  familyLabel: (family: string) => string;
  known: Record<string, KnownTarget>;
}) => {
  const t = useTranslations("core.moderation.announcements.editor");
  const families = access.families.filter(family => family.manage);
  const [family, setFamily] = React.useState(families[0]?.id ?? "");
  const [search, setSearch] = React.useState("");
  const deferredSearch = React.useDeferredValue(search);
  const [known, setKnown] = React.useState(initialKnown);
  const resources = useQuery({
    ...placementResourcesQueryOptions(family, deferredSearch.trim()),
    enabled: family !== "",
  });

  const value = (
    Array.isArray(field.value) ? field.value : []
  ) as AnnouncementTarget[];
  const selected = new Map(value.map(target => [keyOf(target), target]));

  const toggle = (
    resource: { context: string[]; id: string; label: string },
    checked: boolean,
  ) => {
    setKnown(previous => ({
      ...previous,
      [keyOf({ family, resourceId: resource.id })]: {
        context: resource.context,
        label: resource.label,
      },
    }));
    field.onChange(
      checked
        ? [
            ...value,
            { family, includeDescendants: false, resourceId: resource.id },
          ]
        : value.filter(
            target =>
              keyOf(target) !== keyOf({ family, resourceId: resource.id }),
          ),
    );
  };

  const setDescendants = (
    target: AnnouncementTarget,
    includeDescendants: boolean,
  ) => {
    field.onChange(
      value.map(item =>
        keyOf(item) === keyOf(target) ? { ...item, includeDescendants } : item,
      ),
    );
  };

  const listId = React.useId();

  return (
    <div className="flex flex-col gap-3">
      {label ? (
        <AutoFormLabel isOptional={otherProps.isOptional}>
          {label}
        </AutoFormLabel>
      ) : null}
      {description ? <AutoFormDesc>{description}</AutoFormDesc> : null}

      {value.length > 0 ? (
        <ul aria-label={t("selected_targets")} className="flex flex-wrap gap-2">
          {value.map(target => {
            const info = known[keyOf(target)];

            return (
              <li key={keyOf(target)}>
                <Badge className="h-8 gap-1.5 ps-3 pe-1" variant="secondary">
                  <span className="max-w-56 truncate">
                    {info?.label ?? t("removed_target")}
                    {target.includeDescendants
                      ? ` ${t("with_descendants")}`
                      : ""}
                  </span>
                  <Button
                    aria-label={t("remove_target", {
                      name: info?.label ?? target.resourceId,
                    })}
                    onClick={() => {
                      field.onChange(
                        value.filter(item => keyOf(item) !== keyOf(target)),
                      );
                    }}
                    size="icon-xs"
                    variant="ghost"
                  >
                    <XIcon aria-hidden="true" weight="duotone" />
                  </Button>
                </Badge>
              </li>
            );
          })}
        </ul>
      ) : null}

      <div className="flex flex-col gap-2 sm:flex-row">
        {families.length > 1 ? (
          <Select
            onValueChange={next => {
              if (typeof next === "string") setFamily(next);
            }}
            value={family}
          >
            <SelectTrigger aria-label={t("family")} className="sm:w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {families.map(item => (
                <SelectItem key={item.id} value={item.id}>
                  {familyLabel(item.id)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
        <div className="relative flex-1">
          <MagnifyingGlassIcon
            aria-hidden="true"
            className="text-muted-foreground pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2"
            weight="duotone"
          />
          <Input
            aria-controls={listId}
            aria-label={t("search_targets")}
            className="ps-9"
            onChange={event => {
              setSearch(event.target.value);
            }}
            placeholder={t("search_targets")}
            type="search"
            value={search}
          />
        </div>
      </div>

      <div
        aria-busy={resources.isFetching}
        className="bg-card ring-foreground/10 max-h-72 overflow-y-auto rounded-xl ring-1"
        id={listId}
      >
        {resources.isPending ? (
          <div className="flex flex-col gap-2 p-3">
            {Array.from({ length: 4 }, (_, index) => (
              <Skeleton className="h-11 w-full" key={index} />
            ))}
          </div>
        ) : resources.isError ? (
          <p className="text-destructive p-4 text-sm" role="alert">
            {t("targets_error")}
          </p>
        ) : resources.data.length === 0 ? (
          <p className="text-muted-foreground p-4 text-sm">{t("no_targets")}</p>
        ) : (
          <ul className="divide-border flex flex-col divide-y">
            {resources.data.map(resource => {
              const target = selected.get(
                keyOf({ family, resourceId: resource.id }),
              );
              const checkboxId = `${listId}-${resource.id}`;

              return (
                <li
                  className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2"
                  key={resource.id}
                >
                  <label
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-3"
                    htmlFor={checkboxId}
                  >
                    <Checkbox
                      checked={target !== undefined}
                      id={checkboxId}
                      onCheckedChange={checked => {
                        toggle(resource, checked);
                      }}
                    />
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-sm font-medium">
                        {resource.label}
                      </span>
                      {resource.context.length > 0 ? (
                        <span className="text-muted-foreground truncate text-xs">
                          {resource.context.join(" › ")}
                        </span>
                      ) : null}
                    </span>
                  </label>
                  <span className="flex items-center gap-3">
                    {resource.publish ? null : (
                      <Badge variant="outline">{t("draft_only")}</Badge>
                    )}
                    {target && resource.manageTree ? (
                      <label className="text-muted-foreground flex items-center gap-2 text-xs">
                        <Switch
                          checked={target.includeDescendants}
                          onCheckedChange={checked => {
                            setDescendants(target, checked);
                          }}
                          size="sm"
                        />
                        {t("include_descendants")}
                      </label>
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <FormMessage />
    </div>
  );
};
