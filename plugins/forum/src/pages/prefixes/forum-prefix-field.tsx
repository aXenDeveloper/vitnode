import type { ItemAutoFormComponentProps } from "@vitnode/core/components/form/auto-form";

import { DotsSixVerticalIcon, XIcon } from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { useAdminStaffPermission } from "@vitnode/core/components/staff-permission/provider";
import { Button } from "@vitnode/core/components/ui/button";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { useAdminIdentity } from "@vitnode/core/tanstack/admin";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { cn } from "cn";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import type { PrefixLabel } from "@/content/prefix";

import {
  FORUM_PREFIXES_MAX,
  formatForumPrefixIds,
  forumPrefixIds,
  prefixName,
} from "@/content/prefix";
import { staffPermissions } from "@/staff-permissions";

import { PrefixBadge, PrefixSelect } from "../topic-prefix";
import { prefixChoicesQueryOptions } from "./prefixes-api";

// dnd-kit is only downloaded by a forum that has prefixes to order.
const SortablePrefixes = React.lazy(async () => ({
  default: (await import("@vitnode/core/components/table/sortable-list"))
    .default<PrefixLabel>,
}));

/** A list this short needs no scrolling while a prefix is dragged. */
const FITS_ON_SCREEN = 10;

const ROW_CLASS_NAME =
  "bg-popover text-popover-foreground flex min-h-11 min-w-0 items-center gap-1 px-1";

/** In a forum's settings row: the prefixes its topics may have, in order. */
export const ForumPrefixField = ({ field }: ItemAutoFormComponentProps) => {
  const t = useTranslations("@vitnode/forum.admin.prefixes.forum_field");
  const locale = useLocale();
  const canView = useAdminStaffPermission(
    staffPermissions.admin.prefixes.canView,
  );
  const choices = useQuery({
    ...prefixChoicesQueryOptions(useAdminIdentity()),
    enabled: canView,
  });
  const ids = forumPrefixIds(field.value);
  const save = (next: number[]) => field.onChange(formatForumPrefixIds(next));
  /** Puts one prefix in the place of another, which shifts towards its old one. */
  const move = (id: number, place: number) => {
    const next = ids.filter(item => item !== id);
    next.splice(ids.indexOf(place), 0, id);
    save(next);
  };
  if (!canView) {
    return (
      <p className="text-muted-foreground text-sm leading-relaxed">
        {t("no_access")}
      </p>
    );
  }
  const byId = new Map(choices.data?.map(prefix => [prefix.id, prefix]));
  const shown = ids.flatMap(id => byId.get(id) ?? []);
  const used = new Set(ids);
  const unused = choices.data?.filter(prefix => !used.has(prefix.id)) ?? [];

  const renderRow = (prefix: PrefixLabel, handle?: React.ReactNode) => {
    const name = prefixName(prefix, locale);

    return (
      <>
        {handle}
        <span className={cn("min-w-0 flex-1", !handle && "ps-2")}>
          <PrefixBadge prefix={prefix} />
        </span>
        <Button
          aria-label={t("remove", { name })}
          onClick={() => save(ids.filter(id => id !== prefix.id))}
          size="icon-sm"
          type="button"
          variant="ghost"
        >
          <XIcon aria-hidden />
        </Button>
      </>
    );
  };

  return (
    <>
      {choices.isPending ? (
        <Skeleton className="h-10" />
      ) : (
        <div className="flex flex-col gap-2">
          {shown.length > 0 ? (
            <ol className="flex flex-col divide-y overflow-clip rounded-xl border">
              {shown.length > 1 ? (
                <React.Suspense
                  fallback={shown.map(prefix => (
                    <li className={ROW_CLASS_NAME} key={prefix.id}>
                      {renderRow(
                        prefix,
                        <span className="text-muted-foreground flex size-8 shrink-0 items-center justify-center">
                          <DotsSixVerticalIcon
                            aria-hidden
                            className="size-3.5"
                          />
                        </span>,
                      )}
                    </li>
                  ))}
                >
                  <SortablePrefixes
                    autoScroll={shown.length > FITS_ON_SCREEN}
                    itemClassName={ROW_CLASS_NAME}
                    items={shown}
                    labelOf={prefix => prefixName(prefix, locale)}
                    onMove={(id, place) => move(Number(id), Number(place))}
                    renderItem={renderRow}
                  />
                </React.Suspense>
              ) : (
                shown.map(prefix => (
                  <li className={ROW_CLASS_NAME} key={prefix.id}>
                    {renderRow(prefix)}
                  </li>
                ))
              )}
            </ol>
          ) : null}
          {unused.length > 0 && ids.length < FORUM_PREFIXES_MAX ? (
            <PrefixSelect
              className="w-full"
              label={t("add")}
              none={t("add")}
              onChange={prefix => {
                if (prefix) save([...ids, prefix.id]);
              }}
              options={unused}
              value={null}
            />
          ) : null}
          {choices.data?.length === 0 ? (
            <p className="text-muted-foreground text-sm leading-relaxed">
              {t("none")}{" "}
              <HrefLink
                className="text-foreground font-medium underline-offset-4 hover:underline"
                href="/admin/forum/prefixes"
              >
                {t("create")}
              </HrefLink>
            </p>
          ) : null}
        </div>
      )}
    </>
  );
};
