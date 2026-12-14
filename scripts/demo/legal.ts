/**
 * The community's Terms of Service and Privacy Policy: a version history with
 * its announcement emails and the members who accepted each Terms version,
 * one Terms version still to take effect and an open Terms draft, for
 * AdminCP → System → Legal documents and the public `/terms` and `/privacy`.
 *
 * Every version's text is saved through the AdminCP draft API, so the
 * server validates it. Announcing through the API would email every account
 * of the install, real ones included, so the versions, their finished email
 * campaigns and the acceptances are written in Postgres by `backdate`, dated
 * along the demo's timeline. Without database access (`--no-backdate`) only
 * the draft is left. A document that already has versions or a saved draft
 * is left alone, and cleanup removes only the versions this run wrote.
 */
import { randomUUID } from "node:crypto";

import type { DemoContext, DemoSql } from "./types";

import { api, CORE_PLUGIN } from "./lib/client";
import { richText } from "./lib/rich-text";
import { defineDemoModule } from "./types";

type Kind = "privacy" | "terms";
type Action = "inform" | "require";

const ADMIN_LEGAL = api(CORE_PLUGIN, "/admin/legal");
const DAY = 86_400_000;

interface Translation {
  acceptanceLabel: string;
  body: Record<string, unknown>;
  languageCode: string;
  summary: string;
  title: string;
}

/** One language of a version: title, change summary and body sections. */
interface Text {
  acceptanceLabel?: string;
  /** Markdown-like sections, see `lib/rich-text.ts`; later versions add to earlier ones. */
  sections: string[];
  summary: string;
  title: string;
}

interface PlannedVersion {
  action: Action;
  /** When it was announced, in days before now (fractions of the timeline below). */
  announced: number;
  /** When it took or takes effect; negative is in the future. */
  effective: number;
  en: Text;
  pl: Text;
  /** Share of members who accept it (Terms that require acceptance only). */
  acceptedBy?: number;
  /** Deliveries that failed after every attempt. */
  failedEmails?: number;
}

interface PlannedDocument {
  /** A draft saved after the last version and never announced. */
  draft?: { action: Action; en: Text; pl: Text };
  kind: Kind;
  versions: PlannedVersion[];
}

const TERMS_BASE_EN = [
  `## Who runs this community
This is a community about making coffee at home, run by its staff. By creating an account you agree to these terms.`,
  `## Your account
Keep your password to yourself. You can export your data or delete your account at any time from your settings.`,
  `## What you post
You keep the rights to what you post. You let us show it on the site, and you post only what you are allowed to share.`,
];
const TERMS_BASE_PL = [
  `## Kto prowadzi społeczność
To społeczność o parzeniu kawy w domu, prowadzona przez jej zespół. Zakładając konto, akceptujesz ten regulamin.`,
  `## Twoje konto
Nie udostępniaj nikomu hasła. W ustawieniach możesz w każdej chwili pobrać swoje dane lub usunąć konto.`,
  `## Co publikujesz
Zachowujesz prawa do swoich wpisów. Pozwalasz nam pokazywać je w serwisie i publikujesz tylko to, czym możesz się dzielić.`,
];
const MARKETPLACE_EN = `## Marketplace threads
- One active listing per member.
- Put the price and the condition in the first post.
- No shops: sell your own gear only.`;
const MARKETPLACE_PL = `## Wątki sprzedażowe
- Jedno aktywne ogłoszenie na osobę.
- Cenę i stan sprzętu podaj w pierwszym wpisie.
- Bez sklepów: sprzedajesz tylko własny sprzęt.`;
const SUPPORTER_EN = `## Supporter membership
The optional supporter membership costs 4 EUR a month and renews until you cancel it. Cancel from your settings; we refund the current month if you cancel within 14 days.`;
const SUPPORTER_PL = `## Wsparcie społeczności
Opcjonalne wsparcie kosztuje 4 EUR miesięcznie i odnawia się, dopóki go nie anulujesz. Anulujesz je w ustawieniach; zwracamy opłatę za bieżący miesiąc, jeśli zrezygnujesz w ciągu 14 dni.`;
const GUIDELINES_EN = `## Community guidelines
Be kind, stay on topic and do not advertise. Moderators warn members who break these rules, and repeated warnings can suspend an account.`;
const GUIDELINES_PL = `## Zasady społeczności
Bądź życzliwy, trzymaj się tematu i nie reklamuj się. Moderatorzy ostrzegają osoby łamiące zasady, a kolejne ostrzeżenia mogą zawiesić konto.`;
const DELETION_EN = `## Deleting your account
When you delete your account, your posts stay in their threads under "Deleted user", so conversations still make sense.`;
const DELETION_PL = `## Usuwanie konta
Po usunięciu konta Twoje wpisy zostają w wątkach jako „Usunięty użytkownik”, żeby rozmowy nadal miały sens.`;
const ACCEPT_EN = "I accept the Terms of Service";
const ACCEPT_PL = "Akceptuję regulamin";

const PRIVACY_BASE_EN = [
  `## What we collect
Your email address, your profile and what you post. We never sell it.`,
  `## Your rights
Download a copy of your data or delete your account from your settings at any time.`,
];
const PRIVACY_BASE_PL = [
  `## Jakie dane zbieramy
Adres e-mail, profil i to, co publikujesz. Nigdy ich nie sprzedajemy.`,
  `## Twoje prawa
W ustawieniach możesz w każdej chwili pobrać kopię swoich danych lub usunąć konto.`,
];
const ANALYTICS_EN = `## Analytics and processors
We count page views without cookies. These companies process data for us:

| Company | Why |
|---|---|
| Email provider | Sends account and announcement emails |
| Hosting provider | Runs the site and its database |`;
const ANALYTICS_PL = `## Analityka i podmioty przetwarzające
Liczymy odsłony bez plików cookie. Te firmy przetwarzają dane w naszym imieniu:

| Firma | Po co |
|---|---|
| Dostawca e-maili | Wysyła e-maile o koncie i ogłoszenia |
| Dostawca hostingu | Utrzymuje serwis i bazę danych |`;

/** Days before now, as a share of the demo timeline (`--days`). */
const ago = (share: number) => (days: number) => share * days;

const planOf = (days: number): PlannedDocument[] => [
  {
    kind: "terms",
    versions: [
      {
        action: "require",
        announced: days,
        effective: days,
        acceptedBy: 1,
        en: {
          acceptanceLabel: ACCEPT_EN,
          sections: TERMS_BASE_EN,
          summary:
            "The first Terms of Service: who runs the community, your account and what you post.",
          title: "Terms of Service",
        },
        pl: {
          acceptanceLabel: ACCEPT_PL,
          sections: TERMS_BASE_PL,
          summary:
            "Pierwszy regulamin: kto prowadzi społeczność, Twoje konto i Twoje wpisy.",
          title: "Regulamin",
        },
      },
      {
        action: "inform",
        announced: ago(0.62)(days),
        effective: ago(0.55)(days),
        failedEmails: 3,
        en: {
          acceptanceLabel: ACCEPT_EN,
          sections: [...TERMS_BASE_EN, MARKETPLACE_EN],
          summary:
            "Selling gear in the marketplace threads now has its own rules: one listing per member, the price up front, no shops.",
          title: "Terms of Service - marketplace threads",
        },
        pl: {
          acceptanceLabel: ACCEPT_PL,
          sections: [...TERMS_BASE_PL, MARKETPLACE_PL],
          summary:
            "Sprzedaż sprzętu w wątkach sprzedażowych ma teraz własne zasady: jedno ogłoszenie, cena od razu, bez sklepów.",
          title: "Regulamin - wątki sprzedażowe",
        },
      },
      {
        action: "require",
        announced: ago(0.3)(days),
        effective: ago(0.2)(days),
        acceptedBy: 0.75,
        en: {
          acceptanceLabel: ACCEPT_EN,
          sections: [...TERMS_BASE_EN, MARKETPLACE_EN, SUPPORTER_EN],
          summary:
            "Adds the optional supporter membership: what it costs, how it renews and how to cancel and get a refund.",
          title: "Terms of Service - supporter membership",
        },
        pl: {
          acceptanceLabel: ACCEPT_PL,
          sections: [...TERMS_BASE_PL, MARKETPLACE_PL, SUPPORTER_PL],
          summary:
            "Dodaje opcjonalne wsparcie społeczności: ile kosztuje, jak się odnawia oraz jak je anulować i odzyskać pieniądze.",
          title: "Regulamin - wsparcie społeczności",
        },
      },
      {
        action: "require",
        announced: 2,
        effective: -12,
        en: {
          acceptanceLabel: ACCEPT_EN,
          sections: [
            ...TERMS_BASE_EN,
            MARKETPLACE_EN,
            SUPPORTER_EN,
            GUIDELINES_EN,
          ],
          summary:
            "The community guidelines become part of the Terms, so warnings and suspensions point to one document.",
          title: "Terms of Service - community guidelines",
        },
        pl: {
          acceptanceLabel: ACCEPT_PL,
          sections: [
            ...TERMS_BASE_PL,
            MARKETPLACE_PL,
            SUPPORTER_PL,
            GUIDELINES_PL,
          ],
          summary:
            "Zasady społeczności stają się częścią regulaminu, więc ostrzeżenia i zawieszenia odwołują się do jednego dokumentu.",
          title: "Regulamin - zasady społeczności",
        },
      },
    ],
    draft: {
      action: "inform",
      en: {
        acceptanceLabel: ACCEPT_EN,
        sections: [
          ...TERMS_BASE_EN,
          MARKETPLACE_EN,
          SUPPORTER_EN,
          GUIDELINES_EN,
          DELETION_EN,
        ],
        summary:
          "Explains what happens to your posts when you delete your account.",
        title: "Terms of Service - deleting your account",
      },
      pl: {
        acceptanceLabel: ACCEPT_PL,
        sections: [
          ...TERMS_BASE_PL,
          MARKETPLACE_PL,
          SUPPORTER_PL,
          GUIDELINES_PL,
          DELETION_PL,
        ],
        summary: "Wyjaśnia, co dzieje się z Twoimi wpisami po usunięciu konta.",
        title: "Regulamin - usuwanie konta",
      },
    },
  },
  {
    kind: "privacy",
    versions: [
      {
        action: "inform",
        announced: days,
        effective: days,
        en: {
          sections: PRIVACY_BASE_EN,
          summary:
            "What we collect, why, and how to get a copy of your data or delete it.",
          title: "Privacy Policy",
        },
        pl: {
          sections: PRIVACY_BASE_PL,
          summary:
            "Jakie dane zbieramy, po co i jak pobrać ich kopię lub je usunąć.",
          title: "Polityka prywatności",
        },
      },
      {
        action: "inform",
        announced: ago(0.4)(days),
        effective: ago(0.35)(days),
        en: {
          sections: [...PRIVACY_BASE_EN, ANALYTICS_EN],
          summary:
            "We now count page views without cookies and list every company that processes data for us.",
          title: "Privacy Policy - analytics and processors",
        },
        pl: {
          sections: [...PRIVACY_BASE_PL, ANALYTICS_PL],
          summary:
            "Liczymy odsłony bez plików cookie i wymieniamy każdą firmę, która przetwarza dla nas dane.",
          title: "Polityka prywatności - analityka i podmioty przetwarzające",
        },
      },
    ],
  },
];

const translationsOf = (kind: Kind, en: Text, pl: Text): Translation[] =>
  [
    { languageCode: "en", text: en },
    { languageCode: "pl", text: pl },
  ].map(({ languageCode, text }) => ({
    acceptanceLabel: kind === "terms" ? (text.acceptanceLabel ?? "") : "",
    body: richText(
      text.sections
        .join("\n\n")
        // `lib/rich-text.ts` reads a heading only as a block of its own.
        .replaceAll(/^(#{2,3} [^\n]+)\n(?!\n)/gm, "$1\n\n"),
    ),
    languageCode,
    summary: text.summary,
    title: text.title,
  }));

/** One recipient's delivery of an announcement. */
interface Delivery {
  at: string;
  status: "accepted" | "failed" | "skipped";
  userId: number;
}

interface SeededVersion {
  acceptances: { at: string; userId: number }[];
  action: Action;
  announcedAt: string;
  deliveries: Delivery[];
  draftRevision: number;
  effectiveAt: string;
  /** Marks the row as this run's, for cleanup. */
  requestKey: string;
  translations: Translation[];
  version: number;
}

interface SeededDocument {
  draftUpdatedAt: string;
  hasOpenDraft: boolean;
  kind: Kind;
  versions: SeededVersion[];
}

interface LegalState {
  documents: SeededDocument[];
  staffId: null | number;
}

interface OverviewDocument {
  draft: { revision: number };
  kind: Kind;
  versions: unknown[];
}

const isoAt = (context: DemoContext, daysAgo: number) =>
  new Date(context.now.getTime() - daysAgo * DAY).toISOString();

/** A time between `from` and `to` days ago, from the seeded random. */
const between = (context: DemoContext, from: number, to: number) =>
  isoAt(context, from - context.random() * (from - to));

const saveDraft = async (
  context: DemoContext,
  kind: Kind,
  body: {
    effectiveAt: null;
    revision: number;
    sourceVersion: null | number;
    termsAction: Action;
    translations: Translation[];
  },
): Promise<number> =>
  (
    await context.admin.send<{ revision: number }>(
      `${ADMIN_LEGAL}/${kind}/draft`,
      { body, method: "PUT" },
    )
  ).revision;

const plannedRows = (
  context: DemoContext,
  planned: PlannedVersion,
  next: PlannedVersion | undefined,
) => {
  const recipients = context.members.map(member => member.id);
  const staffId = context.member("staff").id;
  const deliveredBy = Math.max(planned.announced - 0.1, 0);
  let failed = planned.failedEmails ?? 0;
  const deliveries = recipients.map((userId, index): Delivery => {
    const at = between(context, planned.announced, deliveredBy);
    // A couple of members never verified their address; a few addresses bounce.
    if (index % 11 === 5) return { at, status: "skipped", userId };
    if (failed > 0 && userId !== staffId && index % 4 === 1) {
      failed--;

      return { at, status: "failed", userId };
    }

    return { at, status: "accepted", userId };
  });

  // Members accept before the next version takes effect, and never in the future.
  const acceptUntil = Math.max(next ? next.effective : 0, 0);
  const acceptances =
    planned.action === "require" && planned.effective > 0
      ? recipients
          .filter(
            userId =>
              userId === staffId ||
              context.random() < (planned.acceptedBy ?? 0),
          )
          .map(userId => ({
            at: between(context, planned.effective, acceptUntil),
            userId,
          }))
      : [];

  return { acceptances, deliveries };
};

export const legalDemo = defineDemoModule<LegalState>({
  id: "legal",
  description:
    "Terms of Service and Privacy Policy versions, emails and acceptances",
  path: "/admin/core/system/legal",
  initialState: () => ({ documents: [], staffId: null }),

  seed: async (context, state) => {
    const overview = await context.admin.request<{
      documents: OverviewDocument[];
    }>(ADMIN_LEGAL);
    if (!overview.ok) {
      context.log(
        `legal documents: ${String(overview.status)} ${JSON.stringify(overview.data).slice(0, 200)}; skipping`,
      );

      return;
    }
    state.staffId = context.member("staff").id;

    for (const plan of planOf(context.days)) {
      const current = overview.data.documents.find(
        document => document.kind === plan.kind,
      );
      if (
        !current ||
        current.versions.length > 0 ||
        current.draft.revision > 0
      ) {
        context.log(
          `${plan.kind}: already has a draft or versions, left alone`,
        );
        continue;
      }

      let revision = 0;
      const versions: SeededVersion[] = [];
      for (const [index, planned] of plan.versions.entries()) {
        const translations = translationsOf(plan.kind, planned.en, planned.pl);
        revision = await saveDraft(context, plan.kind, {
          effectiveAt: null,
          revision,
          sourceVersion: index === 0 ? null : index,
          termsAction: planned.action,
          translations,
        });
        versions.push({
          ...plannedRows(context, planned, plan.versions[index + 1]),
          action: planned.action,
          announcedAt: isoAt(context, planned.announced),
          draftRevision: revision,
          effectiveAt: isoAt(context, planned.effective),
          requestKey: randomUUID(),
          translations,
          version: index + 1,
        });
      }
      if (plan.draft) {
        await saveDraft(context, plan.kind, {
          effectiveAt: null,
          revision,
          sourceVersion: plan.versions.length,
          termsAction: plan.draft.action,
          translations: translationsOf(plan.kind, plan.draft.en, plan.draft.pl),
        });
      }
      state.documents.push({
        draftUpdatedAt: isoAt(context, 0.12),
        hasOpenDraft: !!plan.draft,
        kind: plan.kind,
        versions,
      });
      await context.save();
      const accepted = versions.reduce(
        (sum, version) => sum + version.acceptances.length,
        0,
      );
      context.log(
        `${plan.kind}: ${String(versions.length)} versions${plan.draft ? " and a draft" : ""}, ${String(accepted)} acceptances (written when backdating)`,
      );
    }
  },

  backdate: async (sql: DemoSql, { documents, staffId }) => {
    for (const document of documents) {
      // Only a document nobody announced in the meantime.
      const [control] = await sql(
        `select "lastVersion" from core_legal_documents where kind = $1 for update`,
        [document.kind],
      );
      if (Number(control?.lastVersion ?? 0) !== 0) continue;

      for (const version of document.versions) {
        const [row] = await sql(
          `insert into core_legal_versions
             (kind, version, "defaultLanguageCode", translations, action,
              "announcedAt", "effectiveAt", "publishedById", "requestKey", "draftRevision")
           values ($1, $2, 'en', ($3::text)::jsonb, $4, $5::timestamptz, $6::timestamptz, $7, $8::uuid, $9)
           returning id`,
          [
            document.kind,
            version.version,
            JSON.stringify(version.translations),
            version.action,
            version.announcedAt,
            version.effectiveAt,
            staffId,
            version.requestKey,
            version.draftRevision,
          ],
        );
        const versionId = Number(row?.id);
        const lastDelivery = version.deliveries.reduce(
          (latest, delivery) => (delivery.at > latest ? delivery.at : latest),
          version.announcedAt,
        );
        await sql(
          `insert into core_legal_email_campaigns
             ("versionId", status, "boundaryUserId", "cursorUserId", "createdAt", "completedAt")
           values ($1, 'done', (select coalesce(max(id), 0) from core_users), (select coalesce(max(id), 0) from core_users), $2::timestamptz, $3::timestamptz)`,
          [versionId, version.announcedAt, lastDelivery],
        );
        for (const delivery of version.deliveries) {
          await sql(
            `insert into core_legal_email_deliveries
               ("versionId", "userId", status, attempts, "nextAttemptAt", "skipReason", "providerMessageId", "lastError", "updatedAt")
             values ($1, $2, $3, $4, $5::timestamptz, $6, $7, $8, $5::timestamptz)
             on conflict do nothing`,
            [
              versionId,
              delivery.userId,
              delivery.status,
              delivery.status === "failed"
                ? 5
                : delivery.status === "accepted"
                  ? 1
                  : 0,
              delivery.at,
              delivery.status === "skipped" ? "unverified_email" : null,
              delivery.status === "accepted" ? `demo-${randomUUID()}` : null,
              delivery.status === "failed"
                ? "The provider did not answer after 5 attempts."
                : null,
            ],
          );
        }
        for (const acceptance of version.acceptances) {
          await sql(
            `insert into core_legal_acceptances ("userId", "versionId", "languageCode", source, "acceptedAt")
             values ($1, $2, 'en', 'prompt', $3::timestamptz)
             on conflict do nothing`,
            [acceptance.userId, versionId, acceptance.at],
          );
        }
      }

      const last = document.versions.at(-1);
      await sql(
        `update core_legal_documents set "lastVersion" = $2, "updatedAt" = $3::timestamptz where kind = $1`,
        [document.kind, last?.version ?? 0, last?.announcedAt ?? null],
      );
      // An announced draft stays linked to the version it produced; the
      // Terms keep an open draft on top of the scheduled version.
      await sql(
        `update core_legal_drafts
           set "announcedVersion" = $2, "updatedById" = $3, "updatedAt" = $4::timestamptz
         where kind = $1`,
        [
          document.kind,
          document.hasOpenDraft ? null : (last?.version ?? null),
          staffId,
          document.hasOpenDraft
            ? document.draftUpdatedAt
            : (last?.announcedAt ?? document.draftUpdatedAt),
        ],
      );
    }
  },

  // Announced versions cannot be withdrawn through the API.
  cleanup: async (_admin, { documents }, log) => {
    if (documents.length > 0) {
      log("legal versions: removed in the database step (needs POSTGRES_URL)");
    }
  },

  cleanupDatabase: async (sql, { documents }) => {
    const keys = JSON.stringify(
      documents.flatMap(document =>
        document.versions.map(version => version.requestKey),
      ),
    );
    const ours = `select id from core_legal_versions where "requestKey"::text in (select jsonb_array_elements_text(($1::text)::jsonb))`;
    await sql(
      `delete from core_legal_acceptances where "versionId" in (${ours})`,
      [keys],
    );
    await sql(
      `delete from core_legal_notice_dismissals where "versionId" in (${ours})`,
      [keys],
    );
    // Campaigns and deliveries go with their version.
    await sql(
      `delete from core_legal_versions where "requestKey"::text in (select jsonb_array_elements_text(($1::text)::jsonb))`,
      [keys],
    );
    for (const { kind } of documents) {
      const [left] = await sql(
        `select coalesce(max(version), 0) as "lastVersion" from core_legal_versions where kind = $1`,
        [kind],
      );
      const lastVersion = Number(left?.lastVersion ?? 0);
      await sql(
        `update core_legal_documents set "lastVersion" = $2, "updatedAt" = now() where kind = $1`,
        [kind, lastVersion],
      );
      if (lastVersion === 0) {
        await sql(
          `update core_legal_drafts
             set revision = 0, "sourceVersion" = null, translations = '[]'::jsonb,
                 "effectiveAt" = null, "termsAction" = 'inform', "announcedVersion" = null,
                 "updatedById" = null, "updatedAt" = now()
           where kind = $1`,
          [kind],
        );
      }
    }
  },
});
