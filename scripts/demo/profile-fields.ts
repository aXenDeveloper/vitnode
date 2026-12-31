/**
 * Custom profile fields for the demo community (AdminCP → Core → Users →
 * Profile fields): every field type, audience, editor mode, status, role
 * restriction, required check, per-type limit and an archived choice, with
 * answers filled in for several members through the same member and AdminCP
 * routes the site uses.
 *
 * Members left without answers (`priya`, `leo`, `hana`) show the Missing
 * badge on the required field when you sign in as them and open Edit profile.
 */
import type { Client } from "./lib/client";
import type { DemoMember } from "./types";

import { answerOf, api, CORE_PLUGIN } from "./lib/client";

const PROFILE_FIELDS_ADMIN = api(CORE_PLUGIN, "/admin/profile-fields");
const ADMIN_USERS = api(CORE_PLUGIN, "/admin/users");
const MY_PROFILE_FIELDS = api(CORE_PLUGIN, "/users/me/profile-fields");
const UPDATE_ME = api(CORE_PLUGIN, "/users/me");

type Audience = "members" | "owner" | "public" | "staff";
type Editor = "member" | "staff";
type FieldStatus = "active" | "archived" | "disabled";
type FieldType =
  | "checkbox"
  | "date"
  | "integer"
  | "multiselect"
  | "select"
  | "text"
  | "textarea"
  | "url";
type FieldValue = boolean | number | string | string[];

interface LocalizedText {
  en: string;
  pl?: string;
}

interface DemoProfileFieldOption {
  /**
   * Retired after demo answers are saved, so a member who chose it keeps it
   * while nobody else can pick it anew.
   */
  archivedAfterSeed?: boolean;
  id: string;
  label: LocalizedText;
}

interface DemoProfileFieldSettings {
  maxDate?: null | string;
  maxLength?: number;
  maxSelections?: number;
  maxValue?: null | number;
  minDate?: null | string;
  minValue?: null | number;
  options?: readonly DemoProfileFieldOption[];
}

export interface DemoProfileField {
  audience: Audience;
  description?: LocalizedText;
  editableBy?: Editor;
  /** The part after `custom.`, immutable once created. */
  key: string;
  label: LocalizedText;
  required?: boolean;
  /** Keys of roles in `DEMO_ROLES`; empty means every member. */
  roles?: readonly string[];
  settings?: DemoProfileFieldSettings;
  status?: FieldStatus;
  type: FieldType;
}

/**
 * Custom fields covering every type, audience, editor mode and lifecycle state
 * in AdminCP → Core → Users → Profile fields.
 */
export const DEMO_PROFILE_FIELDS: readonly DemoProfileField[] = [
  {
    key: "website",
    type: "url",
    audience: "public",
    label: { en: "Website", pl: "Strona internetowa" },
    description: {
      en: "Blog, roastery or tasting journal.",
      pl: "Blog, palarnia lub dziennik degustacji.",
    },
  },
  {
    key: "brew_method",
    type: "select",
    audience: "public",
    required: true,
    label: { en: "Favorite brew method", pl: "Ulubiona metoda parzenia" },
    description: {
      en: "How you make your daily cup.",
      pl: "Jak parzysz codzienną kawę.",
    },
    settings: {
      options: [
        { id: "espresso", label: { en: "Espresso", pl: "Espresso" } },
        {
          id: "pour_over",
          label: {
            en: "Pour-over (V60 / Chemex)",
            pl: "Przelew (V60 / Chemex)",
          },
        },
        { id: "aeropress", label: { en: "AeroPress", pl: "AeroPress" } },
        { id: "cold_brew", label: { en: "Cold brew", pl: "Cold brew" } },
        { id: "moka_pot", label: { en: "Moka pot", pl: "Kawiarka" } },
        {
          id: "syphon",
          label: { en: "Vacuum syphon", pl: "Syfon próżniowy" },
          archivedAfterSeed: true,
        },
      ],
    },
  },
  {
    key: "equipment",
    type: "multiselect",
    audience: "members",
    label: { en: "Brewing gear", pl: "Sprzęt do parzenia" },
    description: {
      en: "Pick up to four items on your counter.",
      pl: "Wybierz maksymalnie cztery pozycje ze swojego blatu.",
    },
    settings: {
      maxSelections: 4,
      options: [
        {
          id: "espresso_machine",
          label: { en: "Espresso machine", pl: "Ekspres kolbowy" },
        },
        {
          id: "burr_grinder",
          label: { en: "Burr grinder", pl: "Młynek żarnowy" },
        },
        {
          id: "gooseneck_kettle",
          label: { en: "Gooseneck kettle", pl: "Czajnik z gęsią szyjką" },
        },
        {
          id: "precision_scale",
          label: { en: "Precision scale", pl: "Waga precyzyjna" },
        },
        {
          id: "home_roaster",
          label: { en: "Home roaster", pl: "Domowa palarka" },
        },
        {
          id: "milk_pitcher",
          label: { en: "Milk pitcher", pl: "Dzbanek do mleka" },
        },
      ],
    },
  },
  {
    key: "daily_setup",
    type: "text",
    audience: "public",
    label: { en: "Daily setup", pl: "Codzienny zestaw" },
    description: {
      en: "Grinder, brewer or beans you reach for most.",
      pl: "Młynek, zaparzacz lub ziarna po które sięgasz najczęściej.",
    },
    settings: { maxLength: 120 },
  },
  {
    key: "tasting_notes",
    type: "textarea",
    audience: "members",
    label: { en: "Coffee bio", pl: "O mojej kawie" },
    description: {
      en: "Favorite origins, roast profiles or what you are dialing in.",
      pl: "Ulubione regiony, stopnie palenia lub nad czym teraz pracujesz.",
    },
    settings: { maxLength: 400 },
  },
  {
    key: "years_brewing",
    type: "integer",
    audience: "public",
    label: { en: "Years brewing", pl: "Lata parzenia" },
    description: {
      en: "How many years you have been making specialty coffee.",
      pl: "Od ilu lat parzysz kawę specialty.",
    },
    settings: { maxValue: 60, minValue: 0 },
  },
  {
    key: "started_specialty",
    type: "date",
    audience: "members",
    label: { en: "Started specialty coffee", pl: "Początek z kawą specialty" },
    description: {
      en: "The day you pulled your first shot or bought your first grinder.",
      pl: "Dzień pierwszego espresso lub zakupu pierwszego młynka.",
    },
    settings: { maxDate: "2030-12-31", minDate: "1990-01-01" },
  },
  {
    key: "open_to_bean_swaps",
    type: "checkbox",
    audience: "members",
    label: { en: "Open to bean swaps", pl: "Chętny na wymianę ziaren" },
    description: {
      en: "Let other members know you trade small-batch samples.",
      pl: "Poinformuj innych, że wymieniasz się próbkami ziaren.",
    },
  },
  {
    key: "roastery_affiliation",
    type: "text",
    audience: "public",
    roles: ["barista", "roaster", "reviewer"],
    label: { en: "Cafe or roastery", pl: "Kawiarnia lub palarnia" },
    description: {
      en: "Available to baristas, home roasters and gear reviewers.",
      pl: "Dostępne dla baristów, domowych palaczy i recenzentów sprzętu.",
    },
    settings: { maxLength: 100 },
  },
  {
    key: "verified_credential",
    type: "text",
    audience: "public",
    editableBy: "staff",
    label: { en: "Verified credential", pl: "Zweryfikowany certyfikat" },
    description: {
      en: "Assigned by community staff after verification.",
      pl: "Nadawane przez zespół społeczności po weryfikacji.",
    },
    settings: { maxLength: 80 },
  },
  {
    key: "shipping_reference",
    type: "text",
    audience: "owner",
    label: { en: "Sample swap address note", pl: "Notatka do wysyłki próbek" },
    description: {
      en: "Visible only to you and community staff for event mailings.",
      pl: "Widoczne tylko dla Ciebie i zespołu na potrzeby wysyłek.",
    },
    settings: { maxLength: 80 },
  },
  {
    key: "moderation_notes",
    type: "textarea",
    audience: "staff",
    editableBy: "staff",
    label: { en: "Staff account notes", pl: "Notatki zespołu" },
    description: {
      en: "Internal context visible only to admins.",
      pl: "Wewnętrzne informacje widoczne tylko dla administratorów.",
    },
    settings: { maxLength: 500 },
  },
  {
    key: "preferred_roast_legacy",
    type: "select",
    audience: "members",
    status: "disabled",
    label: { en: "Roast level (paused)", pl: "Stopień palenia (wstrzymane)" },
    description: {
      en: "Temporarily hidden while options are being revised.",
      pl: "Tymczasowo ukryte na czas aktualizacji opcji.",
    },
    settings: {
      options: [
        { id: "light", label: { en: "Light", pl: "Jasne" } },
        { id: "medium", label: { en: "Medium", pl: "Średnie" } },
        { id: "dark", label: { en: "Dark", pl: "Ciemne" } },
      ],
    },
  },
  {
    key: "beta_tester_cohort",
    type: "text",
    audience: "owner",
    editableBy: "staff",
    status: "archived",
    label: { en: "Early beta cohort", pl: "Grupa wczesnej bety" },
    description: {
      en: "Retired field from the launch beta.",
      pl: "Wycofane pole z okresu bety.",
    },
    settings: { maxLength: 60 },
  },
];

interface MemberProfileAnswers {
  handle: string;
  /** Answers saved by the member via `PATCH /users/me`. */
  member?: Record<string, FieldValue>;
  /** Answers saved by staff via `PATCH /admin/users/{id}/profile-fields`. */
  staff?: Record<string, FieldValue>;
}

/**
 * Answers for a cross-section of demo members. `priya`, `leo` and `hana` are
 * intentionally left without answers so Edit profile shows the Missing badge
 * on the required `Favorite brew method` field.
 */
const DEMO_PROFILE_ANSWERS: readonly MemberProfileAnswers[] = [
  {
    handle: "maya",
    member: {
      brew_method: "espresso",
      daily_setup: "Linea Micra + Niche Zero, washed Kenyan",
      equipment: [
        "espresso_machine",
        "burr_grinder",
        "precision_scale",
        "milk_pitcher",
      ],
      open_to_bean_swaps: true,
      roastery_affiliation: "Harbor & Steam Roasters (former head barista)",
      shipping_reference: "Portland OR — weekday deliveries only",
      started_specialty: "2018-04-12",
      tasting_notes:
        "Chasing syrupy medium-light espresso shots.\nAlways happy to help troubleshoot channeling or grind distribution.",
      website: "https://mayachen.coffee",
      years_brewing: 8,
    },
    staff: {
      beta_tester_cohort: "Cohort A — Spring Launch",
      moderation_notes:
        "Trusted espresso contributor; helped write the grinder buying guide.",
      preferred_roast_legacy: "light",
      verified_credential: "SCA Barista Professional",
    },
  },
  {
    handle: "tomasz",
    member: {
      // Picked before `syphon` is archived, so Tomasz keeps a retired choice.
      brew_method: "syphon",
      daily_setup: "V60 02 glass, Comandante C40, Ethiopian naturals",
      equipment: ["burr_grinder", "gooseneck_kettle", "precision_scale"],
      open_to_bean_swaps: true,
      shipping_reference: "Kraków, Poland — parcel locker preferred",
      started_specialty: "2020-02-08",
      tasting_notes:
        "Filter coffee every morning at 6:30.\nMostly light washed East African lots and the occasional experimental anaerobic.",
      website: "https://dripnotes.pl",
      years_brewing: 6,
    },
    staff: {
      beta_tester_cohort: "Cohort A — Spring Launch",
      preferred_roast_legacy: "light",
    },
  },
  {
    handle: "dev",
    member: {
      brew_method: "pour_over",
      daily_setup: "Bullet R1 v2, Fellow Ode Gen 2",
      equipment: ["burr_grinder", "precision_scale", "home_roaster"],
      open_to_bean_swaps: true,
      roastery_affiliation: "Garage Micro-Roast Lab",
      started_specialty: "2021-06-19",
      tasting_notes:
        "Roasting 1 kg batches every Sunday.\nLogging bean temp curves and airflow tweaks for washed Colombian and Guatemalan lots.",
      website: "https://roastlog.dev",
      years_brewing: 5,
    },
    staff: {
      moderation_notes: "Runs the monthly roast-curve breakdown threads.",
      verified_credential: "Verified Home Roaster Lead",
    },
  },
  {
    handle: "sofia",
    member: {
      brew_method: "espresso",
      daily_setup: "Lelit Mara X + 450 ml competition pitcher",
      equipment: ["espresso_machine", "milk_pitcher"],
      open_to_bean_swaps: false,
      started_specialty: "2023-09-03",
      years_brewing: 3,
    },
  },
  {
    handle: "jonas",
    member: {
      brew_method: "cold_brew",
      daily_setup: "1:8 immersion concentrate, 16 h in the fridge",
      equipment: ["burr_grinder", "precision_scale"],
      open_to_bean_swaps: true,
      years_brewing: 4,
    },
  },
  {
    handle: "oliver",
    member: {
      brew_method: "aeropress",
      daily_setup: "Whatever grinder is on the review bench this month",
      equipment: [
        "espresso_machine",
        "burr_grinder",
        "gooseneck_kettle",
        "precision_scale",
      ],
      open_to_bean_swaps: false,
      roastery_affiliation: "Independent Gear Bench",
      started_specialty: "2015-11-15",
      tasting_notes:
        "Testing burr alignment, retention and thermal stability with actual measurements instead of hype.",
      website: "https://honestgrind.example.com",
      years_brewing: 11,
    },
    staff: {
      moderation_notes:
        "No manufacturer sponsorships; discloses loaner units on every review.",
      verified_credential: "Verified Independent Reviewer",
    },
  },
  {
    handle: "ines",
    member: {
      brew_method: "moka_pot",
      daily_setup: "3-cup Bialetti and a hand grinder",
      open_to_bean_swaps: false,
      years_brewing: 0,
    },
  },
  {
    handle: "nadia",
    member: {
      brew_method: "pour_over",
      daily_setup: "Kalita Wave 185, medium roast Brazilian",
      equipment: ["gooseneck_kettle", "precision_scale"],
      open_to_bean_swaps: true,
      years_brewing: 7,
    },
    staff: {
      verified_credential: "Community Team",
    },
  },
  {
    handle: "deals",
    staff: {
      moderation_notes:
        "Flagged for repeated store promotions outside the marketplace; kept on restricted role.",
    },
  },
];

export interface CreatedProfileField {
  id: number;
  key: string;
}

/** Made when the install has no category yet; fields go into the first one. */
const DEMO_PROFILE_CATEGORY: LocalizedText = {
  en: "Coffee profile",
  pl: "Profil kawowy",
};

interface AdminFieldEdge {
  id: number;
  key: string;
  status: FieldStatus;
}

interface FormFieldEdge {
  access: "editable" | "readonly";
  id: number;
  key: string;
  settings: {
    options?: { archived: boolean; id: string }[];
  };
  type: FieldType;
}

interface ProfileFieldForm {
  fields: FormFieldEdge[];
  revision: string;
}

const toMultiLang = (text?: LocalizedText) => {
  if (!text) return [];

  return [
    { languageCode: "en", value: text.en },
    ...(text.pl ? [{ languageCode: "pl", value: text.pl }] : []),
  ];
};

const buildSettingsPayload = (
  settings: DemoProfileFieldSettings | undefined,
  { archiveRetiredOptions }: { archiveRetiredOptions: boolean },
) => {
  if (!settings) return {};

  return {
    ...(settings.maxDate !== undefined ? { maxDate: settings.maxDate } : {}),
    ...(settings.maxLength !== undefined
      ? { maxLength: settings.maxLength }
      : {}),
    ...(settings.maxSelections !== undefined
      ? { maxSelections: settings.maxSelections }
      : {}),
    ...(settings.maxValue !== undefined ? { maxValue: settings.maxValue } : {}),
    ...(settings.minDate !== undefined ? { minDate: settings.minDate } : {}),
    ...(settings.minValue !== undefined ? { minValue: settings.minValue } : {}),
    ...(settings.options
      ? {
          options: settings.options.map(option => ({
            archived: archiveRetiredOptions
              ? (option.archivedAfterSeed ?? false)
              : false,
            id: option.id,
            label: toMultiLang(option.label),
          })),
        }
      : {}),
  };
};

const listAdminProfileFields = async (
  admin: Client,
): Promise<Map<string, AdminFieldEdge> | null> => {
  const byKey = new Map<string, AdminFieldEdge>();
  for (const view of ["current", "archived"] as const) {
    const listed = await admin.request<{ edges: AdminFieldEdge[] }>(
      `${PROFILE_FIELDS_ADMIN}?view=${view}&pageSize=100`,
    );
    if (!listed.ok) return null;
    for (const edge of listed.data.edges) {
      byKey.set(edge.key, edge);
    }
  }

  return byKey;
};

/**
 * Keeps only values that are valid for the form right now: editable, and for
 * choice fields, options still available to this writer (so re-running against
 * an install where a choice was already archived never fails).
 */
const filterAnswersForForm = (
  answers: Record<string, FieldValue>,
  formFields: readonly FormFieldEdge[],
): Record<string, FieldValue> => {
  const byKey = new Map(formFields.map(field => [field.key, field]));
  const values: Record<string, FieldValue> = {};

  for (const [slug, raw] of Object.entries(answers)) {
    const field = byKey.get(`custom.${slug}`);
    if (field?.access !== "editable") continue;

    if (field.type === "select" && typeof raw === "string") {
      const allowed = new Set(field.settings.options?.map(o => o.id) ?? []);
      if (allowed.has(raw)) {
        values[String(field.id)] = raw;
      } else {
        const fallback = field.settings.options?.find(o => !o.archived)?.id;
        if (fallback) values[String(field.id)] = fallback;
      }
      continue;
    }

    if (field.type === "multiselect" && Array.isArray(raw)) {
      const allowed = new Set(field.settings.options?.map(o => o.id) ?? []);
      const filtered = raw.filter(id => allowed.has(id));
      if (filtered.length > 0) values[String(field.id)] = filtered;
      continue;
    }

    values[String(field.id)] = raw;
  }

  return values;
};

/** A field needs a category, and a fresh install has none. */
const ensureProfileCategory = async (
  admin: Client,
  onCreated: (id: number) => Promise<void>,
): Promise<void> => {
  const { categories } = await admin.send<{ categories: { id: number }[] }>(
    `${PROFILE_FIELDS_ADMIN}?pageSize=1`,
  );
  if (categories.length > 0) return;

  const { id } = await admin.send<{ id: number }>(
    `${PROFILE_FIELDS_ADMIN}/categories`,
    { body: { label: toMultiLang(DEMO_PROFILE_CATEGORY) }, method: "POST" },
  );
  await onCreated(id);
};

/**
 * Creates the custom profile fields in {@link DEMO_PROFILE_FIELDS} (reusing
 * any whose `custom.<key>` already exists), fills answers for several demo
 * members through both the member and AdminCP routes, then retires marked
 * choices and archives fields that start archived.
 */
export const seedDemoProfileFields = async ({
  admin,
  log,
  members,
  onCategoryCreated,
  onCreated,
  roleIds,
}: {
  admin: Client;
  log: (line: string) => void;
  members: readonly DemoMember[];
  /** Called when the install had no category and one was made. */
  onCategoryCreated: (id: number) => Promise<void>;
  /** Called after each new field, so an interrupted run can still clean it up. */
  onCreated: (field: CreatedProfileField) => Promise<void>;
  roleIds: ReadonlyMap<string, number>;
}): Promise<void> => {
  const existing = await listAdminProfileFields(admin);
  if (!existing) {
    log("profile fields: AdminCP endpoint unavailable; skipping");

    return;
  }
  await ensureProfileCategory(admin, onCategoryCreated);

  const createdBySlug = new Map<string, CreatedProfileField>();
  const resolvedRoleIds = (roles?: readonly string[]): number[] =>
    (roles ?? []).flatMap(key => {
      const id = roleIds.get(key);

      return id === undefined ? [] : [id];
    });

  let reused = 0;
  let skipped = 0;
  for (const field of DEMO_PROFILE_FIELDS) {
    const fullKey = `custom.${field.key}`;
    if (existing.has(fullKey)) {
      reused++;
      continue;
    }

    // Fields meant to end up `archived` are created `active` first so staff
    // can seed their historical answers before archiving them.
    const initialStatus: "active" | "disabled" =
      field.status === "disabled" ? "disabled" : "active";

    const result = await admin.request<CreatedProfileField>(
      `${PROFILE_FIELDS_ADMIN}/create`,
      {
        body: {
          audience: field.audience,
          description: toMultiLang(field.description),
          editableBy: field.editableBy ?? "member",
          key: field.key,
          label: toMultiLang(field.label),
          required: field.required ?? false,
          roleIds: resolvedRoleIds(field.roles),
          settings: buildSettingsPayload(field.settings, {
            archiveRetiredOptions: false,
          }),
          status: initialStatus,
          type: field.type,
        },
        method: "POST",
      },
    );
    if (!result.ok) {
      skipped++;
      log(`profile field "${field.key}": ${answerOf(result)}`);
      continue;
    }

    createdBySlug.set(field.key, result.data);
    await onCreated(result.data);
  }

  const byHandle = new Map(members.map(member => [member.handle, member]));
  let membersFilled = 0;
  let staffFilled = 0;

  for (const entry of DEMO_PROFILE_ANSWERS) {
    const member = byHandle.get(entry.handle);
    if (!member) continue;

    if (entry.member && Object.keys(entry.member).length > 0) {
      const formRes =
        await member.client.request<ProfileFieldForm>(MY_PROFILE_FIELDS);
      if (formRes.ok) {
        const values = filterAnswersForForm(entry.member, formRes.data.fields);
        if (Object.keys(values).length > 0) {
          const saved = await member.client.request(UPDATE_ME, {
            body: {
              profileFields: {
                revision: formRes.data.revision,
                values,
              },
            },
            method: "PATCH",
          });
          if (saved.ok) {
            membersFilled++;
          } else {
            log(`profile fields for ${entry.handle}: ${answerOf(saved)}`);
          }
        }
      } else {
        log(`profile fields for ${entry.handle}: ${answerOf(formRes)}`);
      }
    }

    if (entry.staff && Object.keys(entry.staff).length > 0) {
      const path = `${ADMIN_USERS}/${String(member.id)}/profile-fields`;
      const formRes = await admin.request<ProfileFieldForm>(path);
      if (formRes.ok) {
        const values = filterAnswersForForm(entry.staff, formRes.data.fields);
        if (Object.keys(values).length > 0) {
          const saved = await admin.request(path, {
            body: {
              revision: formRes.data.revision,
              values,
            },
            method: "PATCH",
          });
          if (saved.ok) {
            staffFilled++;
          } else {
            log(`staff profile fields for ${entry.handle}: ${answerOf(saved)}`);
          }
        }
      } else {
        log(`staff profile fields for ${entry.handle}: ${answerOf(formRes)}`);
      }
    }
  }

  // Finalize newly created fields: retire marked choices and archive fields
  // meant to live in the Archived tab (leaving pre-existing fields untouched).
  for (const field of DEMO_PROFILE_FIELDS) {
    const created = createdBySlug.get(field.key);
    if (!created) continue;

    const hasRetiredOptions = field.settings?.options?.some(
      option => option.archivedAfterSeed,
    );
    if (hasRetiredOptions) {
      const updated = await admin.request(
        `${PROFILE_FIELDS_ADMIN}/${String(created.id)}`,
        {
          body: {
            audience: field.audience,
            description: toMultiLang(field.description),
            editableBy: field.editableBy ?? "member",
            label: toMultiLang(field.label),
            required: field.required ?? false,
            roleIds: resolvedRoleIds(field.roles),
            settings: buildSettingsPayload(field.settings, {
              archiveRetiredOptions: true,
            }),
            status: field.status === "disabled" ? "disabled" : "active",
          },
          method: "PATCH",
        },
      );
      if (!updated.ok) {
        log(
          `profile field "${field.key}" option archive: ${answerOf(updated)}`,
        );
      }
    }

    if (field.status === "archived") {
      const archived = await admin.request(
        `${PROFILE_FIELDS_ADMIN}/${String(created.id)}/archive`,
        { method: "POST" },
      );
      if (!archived.ok && archived.status !== 409) {
        log(`profile field "${field.key}" archive: ${answerOf(archived)}`);
      }
    }
  }

  log(
    `profile fields: ${String(createdBySlug.size)} created${reused > 0 ? `, ${String(reused)} already existed` : ""}${skipped > 0 ? `, ${String(skipped)} skipped` : ""}; answers saved for ${String(membersFilled)} members (${String(staffFilled)} with staff entries)`,
  );
};

/**
 * Archives and permanently deletes the custom profile fields a run created,
 * removing every stored answer to them along with the definitions.
 */
export const cleanupDemoProfileFields = async (
  admin: Client,
  fields: readonly CreatedProfileField[],
  log: (line: string) => void,
  refuse: (line: string) => void,
): Promise<void> => {
  if (fields.length === 0) return;

  let deleted = 0;
  for (const field of fields) {
    const archive = await admin.request(
      `${PROFILE_FIELDS_ADMIN}/${String(field.id)}/archive`,
      { method: "POST" },
    );
    if (!archive.ok && archive.status !== 404 && archive.status !== 409) {
      refuse(`profile field ${field.key} archive: ${answerOf(archive)}`);
      continue;
    }

    const removed = await admin.request(
      `${PROFILE_FIELDS_ADMIN}/${String(field.id)}?confirmKey=${encodeURIComponent(field.key)}`,
      { method: "DELETE" },
    );
    if (removed.ok || removed.status === 404) {
      deleted++;
    } else {
      refuse(`profile field ${field.key} delete: ${answerOf(removed)}`);
    }
  }

  log(`profile fields deleted: ${String(deleted)}/${String(fields.length)}`);
};

/** Deletes the category a run made. Kept when it holds a field somebody added. */
export const cleanupDemoProfileCategory = async (
  admin: Client,
  id: number | undefined,
  log: (line: string) => void,
  refuse: (line: string) => void,
): Promise<void> => {
  if (id === undefined) return;
  const removed = await admin.request(
    `${PROFILE_FIELDS_ADMIN}/categories/${String(id)}`,
    { method: "DELETE" },
  );
  if (removed.ok || removed.status === 404) return;
  if (removed.status === 409) {
    log("profile field category kept: it has other fields");
  } else refuse(`profile field category: ${answerOf(removed)}`);
};
