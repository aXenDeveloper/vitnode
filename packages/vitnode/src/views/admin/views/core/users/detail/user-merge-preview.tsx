import {
  ArrowCounterClockwiseIcon,
  ScalesIcon,
} from "@phosphor-icons/react/ssr";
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
import { MergeRecords } from "@/components/ui/merge-records";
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

const AccountChecks = ({ account }: { account: Preview["source"] }) => {
  const t = useTranslations("admin.user.show.mergePreview");
  const checks = [
    !account.verified && t("unverified"),
    account.staff && t("staff"),
    account.held && t("held"),
    account.sanctions && t("sanctions"),
    account.payments && t("payments"),
    account.pendingDeletion && t("deletion"),
  ].filter(Boolean);

  if (!checks.length) return null;

  return (
    <ul className="flex list-disc flex-col gap-1 border-t p-3 ps-7">
      {checks.map(label => (
        <li key={String(label)}>{label}</li>
      ))}
    </ul>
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
      <CardContent className="flex flex-col gap-4">
        {preview ? (
          <div aria-live="polite" className="flex flex-col items-start gap-4">
            <MergeRecords
              fields={counts.map(key => ({
                id: key,
                label: t(key),
                source: preview.source[key],
                target: preview.target[key],
                different: preview.source[key] !== preview.target[key],
              }))}
              source={{
                label: t("source"),
                name: `${preview.source.name} · #${preview.source.id}`,
                notes: <AccountChecks account={preview.source} />,
              }}
              target={{
                label: t("target"),
                name: `${preview.target.name} · #${preview.target.id}`,
                notes: <AccountChecks account={preview.target} />,
              }}
            />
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
              <ArrowCounterClockwiseIcon aria-hidden="true" />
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
              submitButtonProps={{
                children: (
                  <>
                    <ScalesIcon aria-hidden="true" weight="duotone" />
                    {t("compare")}
                  </>
                ),
              }}
            />
          </>
        )}
      </CardContent>
    </Card>
  );
};
