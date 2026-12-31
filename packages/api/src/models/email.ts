import type { Context, ContextVariableMap } from "hono";
import type React from "react";

import { HTTPException } from "hono/http-exception";

import type { EnvVitNode } from "@/middlewares/global.middleware";

import { runAfterResponse } from "@/lib/after-response";
import { assertSafeEmailHeaders } from "@/lib/email-headers";
import { describeError } from "@/lib/error-details";
import { processQueueTasksByIds } from "@/modules/queue/lib/process-queue-tasks";
import {
  sealEmail,
  sendEmailQueueTask,
} from "@/modules/queue/tasks/send-email.task";

import type { DefaultTemplateEmailProps } from "../emails/default-template";

import { CONFIG } from "../lib/config";
import { resolveSiteIdentity } from "../lib/site-settings";
import { loadPublicSiteSettings } from "../lib/site-settings.server";

interface EmailModelSendArgsWithUser {
  locale?: never;
  to?: never;
  user: {
    email: string;
    id: number;
    language: string;
    name?: string;
    nameCode?: string;
  };
}

interface EmailModelSendArgsWithEmail {
  locale: string;
  to: string;
  user?: never;
}

/**
 * What an email adapter implements (e.g. `@vitnode/nodemailer`,
 * `@vitnode/resend`); set it as the API config's `email.adapter`.
 */
export interface EmailApiPlugin {
  /**
   * Sends one rendered email. Throw to fail the send: an email sent through
   * `EmailModel.send` is retried by its queue task when that task runs. `idempotencyKey`, when a
   * caller of `deliver` passes one, should reach providers that support it.
   */
  sendEmail: (args: {
    /**
     * Extra message headers, e.g. `List-Unsubscribe` on bulk mail. Pass them
     * to the provider when it supports custom headers; an adapter that
     * ignores them still sends a valid email. Names and values never contain
     * line breaks.
     */
    headers?: Record<string, string>;
    html: string;
    idempotencyKey?: string;
    metadata: ContextVariableMap["core"]["metadata"];
    replyTo?: string;
    subject: string;
    text: string;
    to: string;
    // oxlint-disable-next-line typescript/no-invalid-void-type
  }) => Promise<EmailSendResult | void>;
}

export interface EmailSendResult {
  id?: string;
}

/**
 * One email to send: to a user (in their own language) or to an address with
 * an explicit `locale`.
 */
export type EmailModelSendArgs = {
  /**
   * Returns the email's React tree, called with the recipient's locale and
   * messages plus the site's template props. Wrap it in `DefaultTemplateEmail`
   * yourself to get the standard layout. Ignored when `html` is given.
   */
  content: (
    props: Omit<DefaultTemplateEmailProps, "children"> &
      Pick<EmailModelSendArgs, "user">,
  ) => React.ReactNode;
  /**
   * Extra message headers passed to the adapter, e.g. `List-Unsubscribe`.
   * Names must be RFC 5322 field names and values single-line.
   */
  headers?: Record<string, string>;
  html?: string;
  locale?: string;
  replyTo?: string;
  /** Encrypt the queued message with VITNODE_EMAIL_QUEUE_KEY. Without a key, deliver directly and skip persistence. */
  sensitive?: boolean;
  /** A string, or a function translating it with the recipient's locale and messages. */
  subject:
    | ((props: Pick<DefaultTemplateEmailProps, "i18n">) => string)
    | string;
} & (EmailModelSendArgsWithEmail | EmailModelSendArgsWithUser);

export interface BuiltEmail {
  headers?: Record<string, string>;
  html: string;
  replyTo?: string;
  subject: string;
  text: string;
  to: string;
}

/** Email clients render these; SVG and icons are left to the text fallback. */
const EMAIL_LOGO_MIME_TYPES = new Set(["image/gif", "image/jpeg", "image/png"]);

/**
 * The default email branding after AdminCP → System → General: the effective
 * site name and short name, and the published header logo when the API
 * config sets no `email.logo` of its own. The names are read in the
 * recipient's `locale`. Falls back to the config when the settings cannot be
 * read.
 */
const emailBrandingOf = async (
  c: Context,
  locale: string,
): Promise<{
  logo?: { src: string };
  metadata: { shortTitle: string; title: string };
}> => {
  const settings = await loadPublicSiteSettings(c).catch(() => null);
  const identity = resolveSiteIdentity(c.get("core").metadata, settings, {
    defaultLocale: c.get("i18n").defaultLocale,
    locale,
  });
  const logo = settings?.logo;

  return {
    ...(logo?.mimeType && EMAIL_LOGO_MIME_TYPES.has(logo.mimeType)
      ? { logo: { src: logo.url } }
      : {}),
    metadata: { shortTitle: identity.shortTitle, title: identity.title },
  };
};

/**
 * Renders React Email templates and sends them through the configured email
 * adapter, read in a route as `c.get("email")`.
 *
 * Emails are written in the recipient's language - the user's own, or the
 * `locale` given - falling back to the default locale when it is not offered,
 * never in the language of whoever triggered the send.
 */
export class EmailModel {
  constructor(c: Context) {
    this.c = c;
  }

  protected readonly c: Context;
  private readonly queued: number[] = [];

  private requireProvider() {
    const provider = this.c.get("core").email?.adapter;
    if (!provider) {
      throw new HTTPException(500, {
        message: "Email provider not found",
      });
    }

    return provider;
  }

  /**
   * Renders an email to HTML and plain text without sending it.
   *
   * @throws `HTTPException(400)` when there is no recipient address, or a
   * header has a line break or an invalid name.
   */
  async build({
    headers,
    html,
    replyTo,
    subject,
    to,
    user,
    content,
    locale: localeFromArgs,
  }: EmailModelSendArgs): Promise<BuiltEmail> {
    const core = this.c.get("core");
    const i18n = this.c.get("i18n");
    if (headers) assertSafeEmailHeaders(headers);

    // The recipient's own language decides, never the language of whoever
    // triggered the send - so this deliberately does not fall back to the
    // request. A language the app no longer ships lands on `defaultLocale`.
    const locale = i18n.resolveSupportedLocale(
      localeFromArgs ?? user?.language,
    );
    const [messages, branding] = await Promise.all([
      i18n.getMessages(locale),
      emailBrandingOf(this.c, locale),
    ]);

    const htmlContent =
      html ??
      content({
        i18n: {
          locale,
          messages,
        },
        templateProps: {
          metadata: {
            ...core.metadata,
            ...branding.metadata,
            url: CONFIG.web.href,
          },
          logo: core.email?.logo ?? branding.logo,
          tailwindConfig: core.email?.tailwindConfig,
        },
        user,
      });

    const emailTo = user?.email ?? to;
    if (!emailTo) {
      throw new HTTPException(400, {
        message: "Email address is required",
      });
    }

    // One React render: the plain-text part is the same conversion `render`
    // runs for `{ plainText: true }`, applied to the HTML we already have.
    const { render, toPlainText } = await import("@react-email/render");
    const renderedHtml = await render(htmlContent);

    return {
      to: emailTo,
      subject:
        typeof subject === "function"
          ? subject({ i18n: { locale, messages } })
          : subject,
      html: renderedHtml,
      text: toPlainText(renderedHtml),
      replyTo,
      ...(headers && Object.keys(headers).length > 0 ? { headers } : {}),
    };
  }

  /**
   * Sends an already built email right away, through the adapter.
   *
   * @throws `HTTPException(500)` when no email adapter is configured, and
   * `HTTPException(400)` when a header has a line break or an invalid name.
   */
  async deliver(
    email: BuiltEmail,
    { idempotencyKey }: { idempotencyKey?: string } = {},
  ): Promise<EmailSendResult> {
    const provider = this.requireProvider();
    if (email.headers) assertSafeEmailHeaders(email.headers);

    const sendResult = await provider.sendEmail({
      ...(email.headers ? { headers: email.headers } : {}),
      html: email.html,
      idempotencyKey,
      to: email.to,
      subject: email.subject,
      replyTo: email.replyTo,
      metadata: this.c.get("core").metadata,
      text: email.text,
    });

    return sendResult ?? {};
  }

  /**
   * Deliver what this request queued right after the response, so a
   * verification or password-reset email doesn't wait for the next queue
   * cron tick. The queue row stays the durable fallback if this run fails.
   */
  flushAfterResponse(): void {
    const ids = this.queued.splice(0);
    if (ids.length === 0) return;

    runAfterResponse(
      this.c,
      processQueueTasksByIds(this.c as Context<EnvVitNode>, ids).catch(
        async (error: unknown) => {
          await this.c
            .get("log")
            .warn(
              `[Email] Immediate delivery deferred to the queue: ${describeError(error)}`,
            );
        },
      ),
    );
  }

  /**
   * Renders the email now and queues core's `send-email` task (always under
   * `@vitnode/core`, so plugin routes work too) - the request does not wait
   * for the provider. Delivery is attempted right after the response, and the
   * queue retries it if that fails.
   *
   * Sensitive mail without a queue key waits for the provider and has no durable retries.
   * @throws `HTTPException(500)` when no email adapter is configured, and
   * `HTTPException(400)` when there is no recipient address.
   */
  async send(args: EmailModelSendArgs): Promise<void> {
    this.requireProvider();
    const email = await this.build(args);

    if (args.sensitive && !process.env.VITNODE_EMAIL_QUEUE_KEY) {
      try {
        await this.deliver(email);
      } catch {
        throw new Error("Sensitive email delivery failed.");
      }
      return;
    }
    const payload = args.sensitive ? await sealEmail(email) : email;
    const { id } = await this.c
      .get("queue")
      .dispatch(sendEmailQueueTask, payload);
    if (id !== null) this.queued.push(id);
  }
}
