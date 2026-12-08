import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import { diffLegalDocuments } from "@vitnode/api/lib/legal";
import {
  CheckIcon,
  FileTextIcon,
  GitCompareIcon,
  LogOutIcon,
  ShieldIcon,
} from "lucide-react";
import React from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PageTitle } from "@/components/ui/page-title";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsPanels,
  TabsTrigger,
} from "@/components/ui/tabs";
import { formatLegalDate, languageName } from "@/views/legal/format";
import { LegalDiff } from "@/views/legal/legal-diff";
import { LegalDocument } from "@/views/legal/legal-document";
import {
  acceptTerms,
  LEGAL_QUERY_ROOT,
  termsAcceptanceQueryOptions,
} from "@/views/legal/legal-query";

import { useSignOutAction } from "../auth/actions";
import { internalDestination } from "../auth/navigation";
import { sanitizeReturnTo } from "../auth/return-to";
import { invalidateSession } from "../auth/session-query";

const ContinueButton = ({ returnTo }: { returnTo?: string }) => {
  const t = useTranslations("core.legal.accept");

  return (
    <Button
      nativeButton={false}
      render={<Link to={sanitizeReturnTo(returnTo)} />}
    >
      <CheckIcon aria-hidden="true" />
      {t("continue")}
    </Button>
  );
};

/**
 * `/terms/accept`: the one place a member with outstanding Terms can resolve
 * them. Summary, full text and the comparison against the version they last
 * accepted, then Accept vN or Sign out - deliberately no "later". Personal
 * data controls stay one link away, because export and deletion are exempt
 * from the requirement.
 */
export const TermsAcceptScreen = ({ returnTo }: { returnTo?: string }) => {
  const t = useTranslations("core.legal.accept");
  const tLegal = useTranslations("core.legal");
  const locale = useLocale();
  const queryClient = useQueryClient();
  const router = useRouter();
  const signOut = useSignOutAction();
  const { data, refetch } = useSuspenseQuery(
    termsAcceptanceQueryOptions(locale),
  );
  const [pending, setPending] = React.useState<"accept" | "sign-out" | null>(
    null,
  );

  const { effective, lastAccepted, languageMismatch, standing } = data;

  if (!effective || standing.status !== "required") {
    return (
      <div className="container mx-auto flex max-w-3xl flex-col gap-6 p-4">
        <PageTitle desc={t("up_to_date_desc")} h1={t("up_to_date")}>
          <ContinueButton returnTo={returnTo} />
        </PageTitle>
      </div>
    );
  }

  const onAccept = async () => {
    setPending("accept");
    try {
      const result = await acceptTerms({
        languageCode: effective.languageCode,
        version: effective.version,
      });

      if (result.status === "superseded") {
        toast.warning(t("superseded_title"), {
          description: t("superseded_desc"),
        });
        await refetch();

        return;
      }

      if (result.status === "error") {
        toast.error(t("error_title"), { description: t("error_desc") });

        return;
      }

      toast.success(t("accepted_title"), {
        description: t("accepted_desc", { version: effective.version }),
      });
      await Promise.all([
        invalidateSession(queryClient),
        queryClient.invalidateQueries({ queryKey: LEGAL_QUERY_ROOT }),
      ]);
      await router.navigate(internalDestination(sanitizeReturnTo(returnTo)));
    } finally {
      setPending(null);
    }
  };

  const onSignOut = async () => {
    setPending("sign-out");
    try {
      const result = await signOut();
      if (!result.ok) {
        toast.error(t("error_title"), { description: t("error_desc") });
      }
    } finally {
      setPending(null);
    }
  };

  const changes = lastAccepted
    ? diffLegalDocuments(lastAccepted.body, effective.body)
    : null;

  return (
    <div className="container mx-auto flex max-w-3xl flex-col gap-6 p-4">
      <PageTitle
        desc={
          <span className="leading-relaxed">
            {lastAccepted
              ? t("desc_updated", {
                  date: formatLegalDate(effective.effectiveAt, locale),
                  last: lastAccepted.version,
                  version: effective.version,
                })
              : t("desc_first", {
                  date: formatLegalDate(effective.effectiveAt, locale),
                  version: effective.version,
                })}
          </span>
        }
        h1={lastAccepted ? t("title_updated") : t("title_first")}
      />

      {effective.summary ? (
        <section className="bg-muted flex flex-col gap-2 rounded-lg p-4">
          <h2 className="text-base font-semibold">{tLegal("summary")}</h2>
          <p className="text-sm leading-relaxed whitespace-pre-line">
            {effective.summary}
          </p>
        </section>
      ) : null}

      <Tabs className="gap-4" defaultValue={changes ? "changes" : "full"}>
        <TabsList>
          {changes ? (
            <TabsTrigger value="changes">
              <GitCompareIcon aria-hidden="true" />
              {t("tab_changes", { version: lastAccepted?.version ?? 0 })}
            </TabsTrigger>
          ) : null}
          <TabsTrigger value="full">
            <FileTextIcon aria-hidden="true" />
            {t("tab_full")}
          </TabsTrigger>
        </TabsList>
        <TabsPanels>
          {changes ? (
            <TabsContent className="flex flex-col gap-4" value="changes">
              {languageMismatch && lastAccepted ? (
                <Alert variant="warning">
                  <AlertDescription>
                    {tLegal("changes.language_mismatch", {
                      after: languageName(effective.languageCode, locale),
                      before: languageName(lastAccepted.languageCode, locale),
                    })}
                  </AlertDescription>
                </Alert>
              ) : null}
              <LegalDiff blocks={changes} showUnchanged={false} />
            </TabsContent>
          ) : null}
          <TabsContent value="full">
            <div className="rounded-lg border p-4">
              <LegalDocument document={effective} headingLevel={2} />
            </div>
          </TabsContent>
        </TabsPanels>
      </Tabs>

      <section className="flex flex-col gap-4 border-t pt-6">
        {effective.acceptanceLabel ? (
          <p className="leading-relaxed font-medium">
            {effective.acceptanceLabel}
          </p>
        ) : null}
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            disabled={pending === "sign-out"}
            isLoading={pending === "accept"}
            onClick={() => void onAccept()}
          >
            <CheckIcon aria-hidden="true" />
            {t("accept", { version: effective.version })}
          </Button>
          <Button
            disabled={pending === "accept"}
            isLoading={pending === "sign-out"}
            onClick={() => void onSignOut()}
            variant="outline"
          >
            <LogOutIcon aria-hidden="true" />
            {t("sign_out")}
          </Button>
        </div>
        <p className="text-muted-foreground flex flex-wrap items-center gap-2 text-sm leading-relaxed">
          <ShieldIcon aria-hidden="true" className="size-4" />
          {t("personal_data")}{" "}
          <Link
            className="text-foreground font-medium underline-offset-4 hover:underline"
            to="/settings/privacy"
          >
            {t("personal_data_link")}
          </Link>
        </p>
      </section>
    </div>
  );
};
