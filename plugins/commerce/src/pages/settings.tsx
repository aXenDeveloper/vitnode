import { useQuery } from "@tanstack/react-query";
import { AutoForm } from "@vitnode/core/components/form/auto-form";
import { AutoFormInput } from "@vitnode/core/components/form/fields/input";
import { AutoFormSelect } from "@vitnode/core/components/form/fields/select";
import { AutoFormSwitch } from "@vitnode/core/components/form/fields/switch";
import { useAdminPermission } from "@vitnode/core/tanstack/admin";
import { fetcher } from "@vitnode/core/tanstack/fetcher";

import { settingsSchema } from "../schemas";
import {
  check,
  plugin,
  RefreshWarning,
  SaveLabel,
  useNav,
  useRefresh,
  useText,
  Waiting,
} from "./shared";
const Settings = () => {
  const edit = useAdminPermission({
      plugin,
      module: "store",
      permission: "can_edit",
    }),
    nav = useNav(),
    refresh = useRefresh(),
    t = useText();
  const query = useQuery({
    queryKey: [plugin, "settings"],
    queryFn: async () =>
      check(
        await fetcher({
          plugin,
          module: "admin",
          method: "get",
          path: "/settings",
        }),
      ),
  });
  if (!query.data || query.error?.message === "403")
    return <Waiting query={query} />;
  const { settings, providers } = query.data;
  return (
    <section
      aria-busy={query.isFetching}
      className="flex max-w-xl flex-col gap-6 p-4"
    >
      <RefreshWarning query={query} />
      <h1 className="text-2xl font-semibold">{nav("settings")}</h1>
      <div className="rounded-xl border p-4">
        <h2 className="font-medium">{t("provider")}</h2>
        <p className="text-muted-foreground text-sm">
          {providers.join(", ") || t("none")}
        </p>
      </div>
      <fieldset disabled={!edit || query.isRefetchError}>
        <AutoForm
          fields={[
            {
              id: "name",
              component: p => <AutoFormInput {...p} label={t("name")} />,
            },
            {
              id: "currency",
              component: p => <AutoFormSelect {...p} label={t("currency")} />,
            },
            {
              id: "timezone",
              component: p => <AutoFormInput {...p} label={t("timezone")} />,
            },
            {
              id: "enabled",
              component: p => <AutoFormSwitch {...p} label={t("enabled")} />,
            },
          ]}
          formSchema={settingsSchema.extend({
            name: settingsSchema.shape.name.default(settings.name),
            currency: settingsSchema.shape.currency.default(settings.currency),
            timezone: settingsSchema.shape.timezone.default(settings.timezone),
            enabled: settingsSchema.shape.enabled.default(settings.enabled),
          })}
          key={JSON.stringify(settings)}
          onSubmit={async values => {
            const saved = await fetcher({
              plugin,
              module: "admin",
              method: "put",
              path: "/settings",
              args: { body: values },
            })
              .then(res => res.ok)
              .catch(() => false);
            await refresh(saved);
          }}
          submitButtonProps={{ children: <SaveLabel /> }}
        />
      </fieldset>
    </section>
  );
};
export default Settings;
