import type { LegalVersionDetail } from "@vitnode/api/lib/legal";

import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { diffLegalDocuments } from "@vitnode/api/lib/legal";
import {
  CheckIcon,
  ChevronDownIcon,
  FileTextIcon,
  LogOutIcon,
} from "lucide-react";
import React from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";

import { useLogo } from "@/components/logo-context";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Dialog, DialogTrigger } from "@/components/ui/dialog";
import {
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { languageName } from "@/views/legal/format";
import { groupLegalChanges } from "@/views/legal/legal-change-sections";
import {
  LegalChangeBadge,
  LegalChangeSectionBody,
  LegalMarkedDocument,
} from "@/views/legal/legal-changes";
import { LegalFallbackNotice } from "@/views/legal/legal-fallback-notice";
import {
  acceptTerms,
  LEGAL_QUERY_ROOT,
  termsAcceptanceQueryOptions,
} from "@/views/legal/legal-query";

import { useSignOutAction } from "../auth/actions";
import { internalDestination } from "../auth/navigation";
import { sanitizeReturnTo } from "../auth/return-to";
import { invalidateSession } from "../auth/session-query";

/** The page frame: one column, the logo and the way out on one header row. */
const Shell = ({
  action,
  children,
}: {
  action?: React.ReactNode;
  children: React.ReactNode;
}) => {
  const logo = useLogo();

  return (
    <div className="flex min-h-dvh justify-center px-5 pt-6 pb-16 sm:pt-10">
      <div className="flex w-full max-w-lg flex-col gap-14">
        <header className="flex min-h-10 items-center justify-between gap-4">
          <div
            aria-hidden="true"
            className="h-10 [&_svg]:h-full [&_svg]:w-auto"
          >
            {logo}
          </div>
          {action}
        </header>
        {children}
      </div>
    </div>
  );
};

const FullTextSheet = ({
  blocks,
  document,
  marked,
}: {
  blocks: ReturnType<typeof diffLegalDocuments>;
  document: LegalVersionDetail;
  marked: boolean;
}) => {
  const t = useTranslations("core.legal.accept");

  return (
    <Dialog>
      <DialogTrigger
        render={<Button className="-me-2" size="sm" variant="ghost" />}
      >
        <FileTextIcon aria-hidden="true" />
        {t("full_text")}
      </DialogTrigger>
      <SheetContent
        className="gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-2xl"
        side="right"
      >
        <SheetHeader className="border-b px-6 pe-12 pt-5 pb-4">
          <SheetTitle className="text-balance">{document.title}</SheetTitle>
          <SheetDescription>
            {marked
              ? t("full_text_marked", { version: document.version })
              : t("full_text_desc", { version: document.version })}
          </SheetDescription>
        </SheetHeader>
        <div
          className="min-h-0 flex-1 overflow-y-auto px-6 py-5 ps-10"
          lang={document.languageCode}
        >
          <LegalMarkedDocument blocks={blocks} className="max-w-prose" />
        </div>
      </SheetContent>
    </Dialog>
  );
};

/**
 * `/terms/accept`, rendered without site chrome: the one place a member with
 * outstanding Terms can resolve them. What changed since the version they
 * last accepted (each section opens on demand), the full text in a side
 * sheet, one consent tick, then "Accept and continue" or "Sign out" -
 * deliberately no "later" and no way into the rest of the site. Members with
 * nothing to accept never see it: the route sends them on to `returnTo`.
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
  const [agreed, setAgreed] = React.useState(false);

  const { effective, lastAccepted, languageMismatch, standing } = data;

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

  const signOutButton = (
    <Button
      disabled={pending !== null}
      isLoading={pending === "sign-out"}
      onClick={() => void onSignOut()}
      size="sm"
      variant="ghost"
    >
      <LogOutIcon aria-hidden="true" />
      {t("sign_out")}
    </Button>
  );

  // The route sends members with nothing to accept straight on; this only
  // guards the types while the screen is mounted.
  if (!effective || standing.status !== "required") return null;

  const onAccept = async () => {
    setPending("accept");
    const result = await acceptTerms({
      languageCode: effective.languageCode,
      version: effective.version,
    });

    if (result.status === "superseded") {
      toast.warning(t("superseded_title"), {
        description: t("superseded_desc"),
      });
      setAgreed(false);
      await refetch();
      setPending(null);

      return;
    }

    if (result.status === "error") {
      toast.error(t("error_title"), { description: t("error_desc") });
      setPending(null);

      return;
    }

    // Accepted: the button stays loading until the page is left. The session
    // must be fresh before navigating (the layout would send the member back
    // here otherwise); this screen's own data is only marked stale, so it
    // does not re-render as "nothing to accept" on the way out.
    await Promise.all([
      invalidateSession(queryClient),
      queryClient.invalidateQueries({
        queryKey: LEGAL_QUERY_ROOT,
        refetchType: "none",
      }),
    ]);
    toast.success(t("accepted_title"), {
      description: t("accepted_desc", { version: effective.version }),
    });
    await router.navigate({
      ...internalDestination(sanitizeReturnTo(returnTo)),
      replace: true,
    });
  };

  // First acceptance: compared with nothing, every section reads as part of
  // the text, so the list is the document's outline without badges.
  const blocks = diffLegalDocuments(lastAccepted?.body, effective.body);
  const sections = groupLegalChanges(blocks, t("introduction"));
  const label =
    effective.acceptanceLabel || t("consent", { version: effective.version });

  return (
    <Shell action={signOutButton}>
      <main className="flex flex-col gap-8" lang={effective.languageCode}>
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl leading-tight font-semibold tracking-tight text-balance">
            {lastAccepted ? t("title_updated") : t("title_first")}
          </h1>
          {effective.summary ? (
            <p className="text-muted-foreground leading-relaxed text-pretty">
              {effective.summary}
            </p>
          ) : null}
        </div>

        {effective.isFallback ? (
          <LegalFallbackNotice languageCode={effective.languageCode} />
        ) : null}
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

        <section
          aria-labelledby="terms-sections"
          className="flex flex-col gap-2"
        >
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-muted-foreground text-sm" id="terms-sections">
              {lastAccepted
                ? t("whats_new", { version: effective.version })
                : t("contents", { version: effective.version })}
            </h2>
            <FullTextSheet
              blocks={blocks}
              document={effective}
              marked={!!lastAccepted}
            />
          </div>

          {sections.length > 0 ? (
            <ul className="divide-y overflow-hidden rounded-xl border">
              {sections.map(section => (
                <li key={section.title}>
                  <Collapsible>
                    <CollapsibleTrigger className="group hover:bg-muted/40 flex min-h-13 w-full cursor-pointer items-center gap-3 px-4 text-start transition-colors duration-150">
                      <span className="min-w-0 flex-1 font-medium">
                        {section.title}
                      </span>
                      {lastAccepted ? (
                        <LegalChangeBadge kind={section.kind} />
                      ) : null}
                      <ChevronDownIcon
                        aria-hidden="true"
                        className="text-muted-foreground ease-fluid size-4 shrink-0 transition-transform duration-250 group-data-panel-open:rotate-180 motion-reduce:transition-none"
                      />
                    </CollapsibleTrigger>
                    <CollapsibleContent className="ease-fluid h-(--collapsible-panel-height) overflow-hidden transition-[height,opacity] duration-250 data-ending-style:h-0 data-ending-style:opacity-0 data-ending-style:duration-180 data-starting-style:h-0 data-starting-style:opacity-0 motion-reduce:transition-[opacity]">
                      <div className="px-4 pt-1 pb-5">
                        <LegalChangeSectionBody section={section} />
                      </div>
                    </CollapsibleContent>
                  </Collapsible>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground rounded-xl border px-4 py-3 text-sm leading-relaxed">
              {tLegal("diff.no_changes")}
            </p>
          )}
        </section>

        <div className="flex flex-col gap-4">
          {/* The whole line is the hit area. */}
          <label className="-mx-2 flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2">
            <Checkbox
              checked={agreed}
              disabled={pending !== null}
              onCheckedChange={checked => {
                setAgreed(checked);
              }}
            />
            <span className="leading-snug">{label}</span>
          </label>
          <Button
            className="w-full"
            disabled={!agreed || pending === "sign-out"}
            isLoading={pending === "accept"}
            onClick={() => void onAccept()}
            size="lg"
          >
            <CheckIcon aria-hidden="true" />
            {t("accept")}
          </Button>
        </div>
      </main>
    </Shell>
  );
};
