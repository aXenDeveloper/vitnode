import { Hr, Link, Section, Text } from "react-email";
import { createTranslator } from "use-intl";

import DefaultTemplateEmail, {
  type DefaultTemplateEmailProps,
} from "./default-template";
import { EmailButton } from "./ui/button";
import {
  EmailCard,
  EmailCardContent,
  EmailCardDescription,
  EmailCardFooter,
  EmailCardHeader,
  EmailCardTitle,
} from "./ui/card";

export interface LegalAnnouncementEmailTemplateProps extends DefaultTemplateEmailProps {
  /** Absolute link to the comparison with the preceding version, if there is one. */
  changesUrl: null | string;
  /** Absolute, permanent link to this version's full text. */
  documentUrl: string;
  /** When the version takes effect. */
  effectiveAt: Date;
  /** Whether it is effective already when the email is built. */
  isEffective: boolean;
  kind: "privacy" | "terms";
  /** Whether the member must accept it (Terms marked "Require renewed acceptance"). */
  requiresAcceptance: boolean;
  /** The staff-written change summary, from the published snapshot. */
  summary: string;
  /** IANA zone the effective date is shown in: the member's, else UTC. */
  timeZone?: null | string;
  /** The version's title in the recipient's language (or the frozen fallback). */
  title: string;
  version: number;
}

LegalAnnouncementEmailTemplate.PreviewProps = {
  ...DefaultTemplateEmail.PreviewProps,
  changesUrl: "https://example.com/terms/versions/3/changes",
  documentUrl: "https://example.com/terms/versions/3",
  effectiveAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
  isEffective: false,
  kind: "terms",
  requiresAcceptance: true,
  summary:
    "We clarified how account suspensions work and added a section on paid features.",
  title: "Terms of Service",
  version: 3,
  user: {
    id: 1,
    name: "John Doe",
    email: "john@example.com",
    language: "en",
    nameCode: "john-doe",
  },
  i18n: {
    ...DefaultTemplateEmail.PreviewProps.i18n,
    messages: {
      core: {
        legal: {
          email: {
            subject_terms: "We're updating our Terms of Service",
            subject_privacy: "We're updating our Privacy Policy",
            heading: "{title} - version {version}",
            effective_future: "These changes take effect on {date}.",
            effective_now: "These changes took effect on {date}.",
            summary_heading: "What's changing",
            action_required:
              "You'll be asked to accept this version the next time you use member features on or after that date.",
            action_none:
              "There's nothing you need to do. Continuing to use the site after that date means these terms apply to you.",
            action_privacy:
              "There's nothing you need to do. Please read the updated policy to understand how we handle your data.",
            read_full: "Read the full text",
            see_changes: "See what changed",
            footer:
              "You're receiving this email because you have an account. Notices about our legal documents are sent to every member and can't be turned off.",
          },
        },
      },
    },
  },
} satisfies LegalAnnouncementEmailTemplateProps;

/**
 * The mandatory notice of a new Terms of Service or Privacy Policy version.
 * Holds the material content (name, version, effective date, change
 * summary, whether action is required) so the member can keep it, plus
 * permanent links to the full text and the comparison.
 */
export default function LegalAnnouncementEmailTemplate({
  changesUrl,
  documentUrl,
  effectiveAt,
  i18n,
  isEffective,
  kind,
  requiresAcceptance,
  summary,
  timeZone,
  title,
  user,
  version,
  ...props
}: LegalAnnouncementEmailTemplateProps) {
  const t = createTranslator({ ...i18n, namespace: "core.legal.email" });
  const date = effectiveAt.toLocaleString(i18n.locale, {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: timeZone ?? "UTC",
    timeZoneName: "short",
  });
  let action: string;
  if (kind === "privacy") {
    action = t("action_privacy");
  } else {
    action = requiresAcceptance ? t("action_required") : t("action_none");
  }

  return (
    <DefaultTemplateEmail
      i18n={i18n}
      templateProps={{
        ...props.templateProps,
        previewText: t(kind === "terms" ? "subject_terms" : "subject_privacy"),
      }}
      user={user}
    >
      <EmailCard>
        <EmailCardHeader>
          <EmailCardTitle>
            {t("heading", { title, version: String(version) })}
          </EmailCardTitle>
          <EmailCardDescription>
            {isEffective
              ? t("effective_now", { date })
              : t("effective_future", { date })}
          </EmailCardDescription>
        </EmailCardHeader>

        <EmailCardContent>
          <Text className="m-0 text-base font-semibold">
            {t("summary_heading")}
          </Text>
          <Text className="mt-2 text-base leading-relaxed whitespace-pre-line">
            {summary}
          </Text>
          <Text className="text-base leading-relaxed font-medium">
            {action}
          </Text>

          <Section className="mt-6 text-center">
            <EmailButton className="min-w-[200px]" href={documentUrl} size="lg">
              {t("read_full")}
            </EmailButton>
          </Section>
          {changesUrl ? (
            <Text className="mt-4 text-center text-sm">
              <Link className="text-primary underline" href={changesUrl}>
                {t("see_changes")}
              </Link>
            </Text>
          ) : null}
        </EmailCardContent>

        <EmailCardFooter>
          <Hr className="border-border my-4 w-full border-t border-solid" />
          <Text className="text-muted-foreground m-0 text-sm leading-relaxed">
            {t("footer")}
          </Text>
        </EmailCardFooter>
      </EmailCard>
    </DefaultTemplateEmail>
  );
}
