import { useQuery } from "@tanstack/react-query";
import { WEBHOOK_ALL_EVENTS_SUFFIX } from "@vitnode/api/lib/webhooks/const";
import { useTranslations } from "use-intl";

import type { ItemAutoFormComponentProps } from "@/components/form/auto-form";

import { AutoFormDesc } from "@/components/form/common/desc";
import { AutoFormLabel } from "@/components/form/common/label";
import { Checkbox } from "@/components/ui/checkbox";
import { FormMessage } from "@/components/ui/form";
import { Skeleton } from "@/components/ui/skeleton";
import { useAdminIdentity } from "@/tanstack/admin/identity";

import { useWebhookEventLabels } from "./webhook-labels";
import { adminWebhookEventsQueryOptions } from "./webhooks-query";

/**
 * The event picker of a webhook: one group per plugin, each with "All events"
 * (stored as `"<pluginId>:*"`, which also covers events added later) and its
 * events. Personal fields are named next to the events that have them.
 */
export const WebhookEventsField = ({
  description,
  field,
  label,
}: ItemAutoFormComponentProps) => {
  const t = useTranslations("admin.webhooks.form");
  const labels = useWebhookEventLabels();
  const query = useQuery(adminWebhookEventsQueryOptions(useAdminIdentity()));
  const value = (Array.isArray(field.value) ? field.value : []) as string[];
  const selected = new Set(value);

  const toggle = (entry: string, checked: boolean) => {
    field.onChange(
      checked ? [...value, entry] : value.filter(item => item !== entry),
    );
  };

  return (
    <div className="flex flex-col gap-2">
      {label ? <AutoFormLabel>{label}</AutoFormLabel> : null}
      {description ? <AutoFormDesc>{description}</AutoFormDesc> : null}
      {query.isPending ? (
        <div aria-busy="true" className="flex flex-col gap-2">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : query.isError ? (
        <p className="text-destructive text-sm leading-relaxed" role="alert">
          {t("events_load_error")}
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {query.data.map(group => {
            const all = `${group.pluginId}${WEBHOOK_ALL_EVENTS_SUFFIX}`;
            const allChecked = selected.has(all);
            const pluginName = labels.plugin(group.pluginId);
            const count = allChecked
              ? group.events.length
              : group.events.filter(event => selected.has(event.name)).length;

            return (
              <fieldset className="rounded-lg border" key={group.pluginId}>
                <legend className="sr-only">{pluginName}</legend>
                <div className="bg-muted/40 flex flex-wrap items-center justify-between gap-2 border-b p-3">
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <Checkbox
                      checked={allChecked}
                      onCheckedChange={checked => {
                        toggle(all, checked);
                      }}
                    />
                    <span>
                      {pluginName}: {t("events_all")}
                    </span>
                  </label>
                  <span className="text-muted-foreground text-sm">
                    {t("events_selected", { count })}
                  </span>
                </div>
                <ul className="grid gap-1 p-3 sm:grid-cols-2">
                  {group.events.map(event => (
                    <li key={event.name}>
                      <label className="flex items-start gap-2 rounded-md p-1 text-sm">
                        <Checkbox
                          checked={allChecked || selected.has(event.name)}
                          className="mt-0.5"
                          disabled={allChecked}
                          onCheckedChange={checked => {
                            toggle(event.name, checked);
                          }}
                        />
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <span className="leading-relaxed">
                            {labels.event(group.pluginId, event)}
                          </span>
                          <code className="text-muted-foreground text-xs break-all">
                            {event.name}
                          </code>
                          {event.personalFields.length > 0 ? (
                            <span className="text-muted-foreground text-xs leading-relaxed">
                              {t("events_personal", {
                                fields: event.personalFields.join(", "),
                              })}
                            </span>
                          ) : null}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </fieldset>
            );
          })}
        </div>
      )}
      <FormMessage />
    </div>
  );
};
