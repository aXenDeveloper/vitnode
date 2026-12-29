import { MagnifyingGlassIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";

import { AutoForm, AutoFormSubmitButton } from "@/components/form/auto-form";
import { AutoFormInput } from "@/components/form/fields/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";

import type { AdminBanCheck } from "./bans-api";

import { checkAdminBan } from "./bans-api";

const STAGES = ["signUp", "signIn", "write"] as const;

/**
 * The "Test" field: runs an email address or an IP through the active ban
 * list and shows which entry, if any, blocks each stage.
 */
export const BanCheck = () => {
  const t = useTranslations("admin.bans.check");
  const [result, setResult] = React.useState<AdminBanCheck | null>(null);

  const formSchema = z.object({
    subject: z.string().trim().min(1).max(320).default(""),
  });

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async ({ subject }) => {
    const response = await checkAdminBan(
      subject.includes("@") ? { email: subject } : { ip: subject },
    );
    if ("error" in response) {
      toast.error(t("error"), { description: t("error_desc") });

      return;
    }
    setResult(response.data);
  };

  return (
    <Card render={<section aria-labelledby="ban-check-title" />}>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2
            className="text-foreground text-sm font-semibold text-balance"
            id="ban-check-title"
          >
            {t("title")}
          </h2>
          <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
            {t("desc")}
          </p>
        </div>
        <AutoForm
          className="flex flex-col gap-3 sm:flex-row sm:items-start"
          fields={[
            {
              id: "subject",
              component: props => (
                <AutoFormInput
                  {...props}
                  aria-label={t("label")}
                  placeholder={t("placeholder")}
                />
              ),
            },
          ]}
          formSchema={formSchema}
          layout={rendered => (
            <>
              <div className="min-w-0 flex-1">{rendered.subject}</div>
              <AutoFormSubmitButton variant="outline">
                <MagnifyingGlassIcon aria-hidden="true" />
                {t("submit")}
              </AutoFormSubmitButton>
            </>
          )}
          onSubmit={onSubmit}
        />
        <dl aria-live="polite" className="grid min-h-16 gap-2 sm:grid-cols-3">
          {STAGES.map(stage => {
            const match = result?.[stage];

            return (
              <div className="flex flex-col gap-1" key={stage}>
                <dt className="text-muted-foreground text-xs">
                  {t(`stages.${stage}`)}
                </dt>
                <dd className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
                  {result === null ? (
                    <span className="text-muted-foreground">-</span>
                  ) : match ? (
                    <>
                      <Badge variant="destructive">{t("blocked")}</Badge>
                      <span className="text-muted-foreground break-all">
                        {match.value}
                      </span>
                    </>
                  ) : (
                    <Badge variant="success">{t("allowed")}</Badge>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
      </CardContent>
    </Card>
  );
};
