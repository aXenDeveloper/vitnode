import { manifest } from "@vitnode/api/manifest";
import { useState } from "react";
import { useTranslations } from "use-intl";
import { z } from "zod";

import { AutoForm } from "@/components/form/auto-form";
import { AutoFormInput } from "@/components/form/fields/input";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { setFormFieldError } from "@/components/ui/form";
import { fetcherClient } from "@/lib/fetcher-client";

import {
  isAdminConfirmationCancelled,
  runAdminJsonAction,
} from "../../shared/admin-mutation";

const compareAccounts = async (id: number, targetId: number) =>
  await runAdminJsonAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body: { targetId }, params: { id: String(id) } },
        method: "post",
        module: "admin/users",
        path: "/{id}/merge-preview",
      }),
  );

type Preview = Extract<
  Awaited<ReturnType<typeof compareAccounts>>,
  { data: unknown }
>["data"];

const counts = [
  "files",
  "reactions",
  "followers",
  "following",
  "connections",
] as const;

const MergeMember = ({
  account,
  direction,
}: {
  account: Preview["source"];
  direction: "source" | "target";
}) => {
  const t = useTranslations("admin.user.show.mergePreview");
  const checks = [
    !account.verified && t("unverified"),
    account.staff && t("staff"),
    account.held && t("held"),
    account.sanctions && t("sanctions"),
    account.payments && t("payments"),
    account.pendingDeletion && t("deletion"),
  ].filter(Boolean);

  return (
    <section className="min-w-0 rounded-lg border p-4">
      <h3 className="text-muted-foreground text-xs">{t(direction)}</h3>
      <p className="mb-3 font-medium wrap-anywhere">
        {account.name} · #{account.id}
      </p>
      <dl className="space-y-1 text-sm">
        {counts.map(key => (
          <div className="flex justify-between gap-2" key={key}>
            <dt className="text-muted-foreground">{t(key)}</dt>
            <dd className="tabular-nums">{account[key]}</dd>
          </div>
        ))}
      </dl>
      {checks.length > 0 && (
        <ul className="mt-3 list-disc space-y-1 border-t pt-3 pl-4 text-sm">
          {checks.map(label => (
            <li key={String(label)}>{label}</li>
          ))}
        </ul>
      )}
    </section>
  );
};

export const UserMergePreview = ({
  source,
}: {
  source: { id: number; name: string };
}) => {
  const t = useTranslations("admin.user.show.mergePreview");
  const [preview, setPreview] = useState<null | Preview>(null);
  const schema = z.object({
    targetId: z
      .string()
      .trim()
      .regex(/^[1-9]\d{0,9}$/, t("invalid"))
      .refine(
        value => Number(value) <= 2_147_483_647 && Number(value) !== source.id,
        t("invalid"),
      )
      .default(""),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="@container space-y-4">
        {preview ? (
          <div aria-live="polite" className="space-y-4">
            <div className="grid gap-3 @lg:grid-cols-2">
              <MergeMember account={preview.source} direction="source" />
              <MergeMember account={preview.target} direction="target" />
            </div>
            {preview.reports.map(report => (
              <div className="text-sm" key={report.pluginId}>
                <p className="font-medium">{report.pluginId}</p>
                <p>
                  {t("report", {
                    records: report.records,
                    conflicts: report.conflicts,
                  })}
                </p>
              </div>
            ))}
            <p className="text-muted-foreground text-sm">{t("limits")}</p>
            <Button onClick={() => setPreview(null)} variant="outline">
              {t("reset")}
            </Button>
          </div>
        ) : (
          <>
            <p className="text-sm">
              {t("source")} · {source.name} (#{source.id})
            </p>
            <AutoForm
              fields={[
                {
                  id: "targetId",
                  component: props => (
                    <AutoFormInput
                      autoComplete="off"
                      label={t("targetId")}
                      {...props}
                    />
                  ),
                },
              ]}
              formSchema={schema}
              onSubmit={async ({ targetId }, form) => {
                const result = await compareAccounts(
                  source.id,
                  Number(targetId),
                );
                if ("data" in result) {
                  setPreview(result.data);
                } else if (!isAdminConfirmationCancelled(result.error)) {
                  setFormFieldError(form, "targetId", t("failed"));
                }
              }}
              submitButtonProps={{ children: t("compare") }}
            />
          </>
        )}
      </CardContent>
    </Card>
  );
};
