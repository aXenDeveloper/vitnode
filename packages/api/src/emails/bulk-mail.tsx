import { Link, Section, Text } from "react-email";
import { createTranslator } from "use-intl";

import type { BulkMailKind } from "@/lib/bulk-mail/const";

import DefaultTemplateEmail, {
  type DefaultTemplateEmailProps,
} from "./default-template";

export interface BulkMailEmailProps extends DefaultTemplateEmailProps {
  /**
   * The message as sanitized HTML, from `richTextToHtml`, with placeholders
   * already replaced and escaped.
   */
  bodyHtml: string;
  kind: BulkMailKind;
  /** The site name in the recipient's language. */
  siteName: string;
  /** The one-click unsubscribe page; newsletters only. */
  unsubscribeUrl: null | string;
}

BulkMailEmailTemplate.PreviewProps = {
  ...DefaultTemplateEmail.PreviewProps,
  bodyHtml:
    "<h2>What's new this month</h2><p>Hello Jane, here is what happened in the community.</p>",
  i18n: {
    ...DefaultTemplateEmail.PreviewProps.i18n,
    messages: {
      core: {
        bulk_mail: {
          email: {
            newsletter_footer:
              "You're receiving this because you subscribed to the {site} newsletter.",
            unsubscribe: "Unsubscribe",
            notice_footer:
              "This is an account notice from {site}. It's sent to members whatever their newsletter choice, because it concerns your account.",
          },
        },
      },
    },
  },
  kind: "newsletter",
  siteName: "VitNode",
  unsubscribeUrl: "https://example.com/newsletter/unsubscribe?token=abc",
} satisfies BulkMailEmailProps;

/**
 * A newsletter or account notice from AdminCP → Users → Bulk mail: the
 * message, then a footer saying why the member got it - with an unsubscribe
 * link on newsletters, and none on notices, which are not marketing.
 */
export default function BulkMailEmailTemplate({
  bodyHtml,
  i18n,
  kind,
  siteName,
  unsubscribeUrl,
  ...props
}: BulkMailEmailProps) {
  const t = createTranslator({ ...i18n, namespace: "core.bulk_mail.email" });

  return (
    <DefaultTemplateEmail i18n={i18n} {...props}>
      <Section className="bg-card text-card-foreground rounded-lg px-6 py-2 leading-relaxed">
        {/* Rendered by `richTextToHtml`: escaped text, sanitized links. */}
        {/* oxlint-disable-next-line react/no-danger */}
        <div dangerouslySetInnerHTML={{ __html: bodyHtml }} />
      </Section>

      <Text className="text-muted-foreground px-6 text-center text-xs">
        {kind === "newsletter"
          ? t("newsletter_footer", { site: siteName })
          : t("notice_footer", { site: siteName })}
        {kind === "newsletter" && unsubscribeUrl ? (
          <>
            {" "}
            <Link
              className="text-muted-foreground underline"
              href={unsubscribeUrl}
            >
              {t("unsubscribe")}
            </Link>
          </>
        ) : null}
      </Text>
    </DefaultTemplateEmail>
  );
}
