import type { Context } from "hono";

import { createElement } from "react";
import { createTranslator } from "use-intl";

import type { RichTextDocument } from "@/content/rich-text/document";
import type { BuiltEmail } from "@/models/email";

import { escapeRichTextHtml, richTextToHtml } from "@/content/rich-text/html";
import BulkMailEmailTemplate from "@/emails/bulk-mail";
import { CONFIG } from "@/lib/config";
import { loadApiSiteIdentity } from "@/lib/site-settings.server";

import type { BulkMailRecipient } from "./audience";
import type { BulkMailKind } from "./const";

import { BULK_MAIL_PLACEHOLDER_KEYS } from "./const";
import {
  newsletterUnsubscribeHeaders,
  newsletterUnsubscribeLinks,
} from "./newsletter";

/** The written part of a mail. */
export interface BulkMailContent {
  body: { languageCode: string; value: RichTextDocument }[];
  kind: BulkMailKind;
  subject: { languageCode: string; value: string }[];
}

/**
 * `send` signs the member's own unsubscribe links; `test` does too (the
 * admin is the recipient) and marks the subject; `preview` links nowhere.
 */
export type BulkMailRenderMode = "preview" | "send" | "test";

type PlaceholderValues = Record<
  (typeof BULK_MAIL_PLACEHOLDER_KEYS)[number],
  string
>;

const PLACEHOLDER = new RegExp(
  `\\{(${BULK_MAIL_PLACEHOLDER_KEYS.join("|")})\\}`,
  "g",
);

/**
 * Replaces the fixed placeholders. `escape` is applied to each value - HTML
 * escaping for the body, nothing for the subject - so a member named
 * `<b>` stays text. Unknown braces are left alone.
 */
export const replaceBulkMailPlaceholders = (
  text: string,
  values: PlaceholderValues,
  escape: (value: string) => string = value => value,
): string =>
  text.replace(PLACEHOLDER, (_, key: keyof PlaceholderValues) =>
    escape(values[key]),
  );

/**
 * The language a member reads the mail in: theirs when the mail has a
 * subject in it, else the default language, else the first one written.
 */
export const pickBulkMailLanguage = (
  subject: BulkMailContent["subject"],
  language: string,
  defaultLocale: string,
): string => {
  const filled = subject.filter(item => item.value.trim() !== "");
  const codes = new Set(filled.map(item => item.languageCode));
  if (codes.has(language)) return language;
  if (codes.has(defaultLocale)) return defaultLocale;

  return filled[0]?.languageCode ?? defaultLocale;
};

/** Links and images written as site paths point at the site from an inbox. */
const absolutizeSitePaths = (html: string): string => {
  const origin = CONFIG.web.origin.replace(/\/$/, "");

  return html.replace(/\b(href|src)="\/(?![/\\])/g, `$1="${origin}/`);
};

/**
 * Renders one member's copy of a mail with the standard email template, in
 * their language, with placeholders filled in. A newsletter gets the
 * member's unsubscribe link in its footer and `List-Unsubscribe` headers.
 */
export const buildBulkMailEmail = async (
  c: Context,
  {
    mail,
    mode,
    recipient,
  }: {
    mail: BulkMailContent;
    mode: BulkMailRenderMode;
    recipient: BulkMailRecipient;
  },
): Promise<BuiltEmail> => {
  const locale = pickBulkMailLanguage(
    mail.subject,
    recipient.language,
    c.get("i18n").defaultLocale,
  );
  const subject =
    mail.subject.find(item => item.languageCode === locale)?.value ?? "";
  const body = mail.body.find(item => item.languageCode === locale)?.value;

  const links =
    mail.kind === "newsletter" && mode !== "preview"
      ? await newsletterUnsubscribeLinks(c, recipient.id)
      : null;
  const unsubscribeUrl =
    mail.kind === "newsletter"
      ? (links?.pageUrl ?? new URL("/settings/notifications", CONFIG.web).href)
      : "";
  const values: PlaceholderValues = {
    name: recipient.name,
    nameCode: `@${recipient.nameCode}`,
    siteName: (await loadApiSiteIdentity(c, locale)).title,
    unsubscribeUrl,
  };

  const bodyHtml = replaceBulkMailPlaceholders(
    absolutizeSitePaths(richTextToHtml(body)),
    values,
    escapeRichTextHtml,
  );
  const filledSubject = replaceBulkMailPlaceholders(subject, values);

  return await c.get("email").build({
    content: props =>
      createElement(BulkMailEmailTemplate, {
        ...props,
        bodyHtml,
        kind: mail.kind,
        siteName: values.siteName,
        unsubscribeUrl: mail.kind === "newsletter" ? unsubscribeUrl : null,
      }),
    ...(links
      ? { headers: newsletterUnsubscribeHeaders(links.oneClickUrl) }
      : {}),
    locale,
    subject:
      mode === "test"
        ? ({ i18n }) =>
            createTranslator({ ...i18n, namespace: "core.bulk_mail.email" })(
              "test_subject",
              { subject: filledSubject },
            )
        : filledSubject,
    to: recipient.email,
  });
};
