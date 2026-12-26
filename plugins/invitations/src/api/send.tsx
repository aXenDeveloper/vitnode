import type { Context } from "hono";

import { Link, Text } from "@vitnode/api/emails/components";
import DefaultTemplateEmail from "@vitnode/api/emails/default-template";
import { CONFIG } from "@vitnode/api/lib/config";

import english from "@/locales/en.json" with { type: "json" };
import polish from "@/locales/pl.json" with { type: "json" };

/** Only the intended inbox receives a targeted link. The normal sensitive mail policy applies. */
export const sendInvitation = async (
  c: Context,
  email: string,
  token: string,
  expiresAt: Date,
) => {
  const locale = c.get("i18n").defaultLocale;
  const copy = (locale === "pl" ? polish : english)["@vitnode/invitations"]
    .email;
  const link = new URL("/invite#" + token, CONFIG.web).href;

  await c.get("email").send({
    sensitive: true,
    to: email,
    locale,
    subject: copy.subject,
    content: props => (
      <DefaultTemplateEmail {...props}>
        <Text>{copy.explanation}</Text>
        <Link href={link}>{copy.open}</Link>
        <Text>
          {copy.expiry} {expiresAt.toLocaleString(locale, { timeZone: "UTC" })}{" "}
          UTC
        </Text>
      </DefaultTemplateEmail>
    ),
  });
};
