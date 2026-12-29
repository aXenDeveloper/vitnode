import { describe, expect, it } from "vitest";

import { core_audit_logs } from "@/database/audit";
import {
  core_profile_field_categories,
  core_profile_field_values,
  core_profile_fields,
} from "@/database/profile-fields";
import { core_roles } from "@/database/roles";
import {
  createImportMembersWorld,
  type ImportTransaction,
  ROLE,
  USER,
} from "@/tests/import-members";

import type { ImportedProfileField } from "./import-field.server";

import { PROFILE_FIELD_LIMITS } from "./contract";
import { insertImportedProfileField } from "./import-field.server";
import { narrowerProfileFieldAudience } from "./policy";
import { projectProfileFields } from "./projection";
import {
  commitProfileFieldPlan,
  insertMissingProfileAnswers,
  readProfileFieldDefinitions,
  readStoredProfileFieldValues,
} from "./service.server";
import { planProfileFieldWrite } from "./write";

const words = (value: string, languageCode = "en") => [{ languageCode, value }];
const choice = (sourceId: string, values: object = {}) => ({
  archived: false,
  label: words(`Choice ${sourceId}`),
  sourceId,
  ...values,
});
const website = {
  audience: "public",
  categoryId: 1,
  editableBy: "member",
  key: "website",
  label: words("Website"),
  required: false,
  roleIds: [],
  status: "active",
  type: "url",
} satisfies ImportedProfileField;

const setUp = (fields: object[] = []) => {
  const world = createImportMembersWorld({
    seed: [
      [
        core_profile_field_categories,
        [{ id: 1, label: words("About"), position: 0 }],
      ],
      [
        core_profile_fields,
        ["firstName", "lastName"]
          .map((key, position) => ({
            categoryId: 1,
            id: position + 1,
            key,
            position,
          }))
          .concat(fields as never[]),
      ],
      [core_profile_field_values, []],
    ],
  });

  return {
    ...world,
    db: world.memory.db as unknown as Parameters<
      typeof readProfileFieldDefinitions
    >[0],
    /** As a script calls it: with values nobody has type-checked. */
    insert: async (tx: ImportTransaction, field: object) =>
      await insertImportedProfileField(
        world.c,
        tx,
        field as ImportedProfileField,
      ),
  };
};

/** Checks one old answer and stores it, as the guide does. */
const answer = async (
  tx: ImportTransaction,
  fieldId: number,
  value: unknown,
  audience: Parameters<typeof narrowerProfileFieldAudience>[1] = "public",
) => {
  const planned = planProfileFieldWrite({
    canRead: () => true,
    canWrite: ({ id }) => id === fieldId,
    definitions: await readProfileFieldDefinitions(tx),
    isRequired: () => false,
    stored: new Map(),
    write: { values: { [fieldId]: value as string } },
    writer: "staff",
  });
  if (!planned.ok) return planned.errors.map(({ code }) => code);

  return await insertMissingProfileAnswers(tx, USER.MEMBER, {
    upserts: planned.plan.upserts.map(row => ({
      ...row,
      audience: narrowerProfileFieldAudience(row.audience, audience),
    })),
  });
};

describe("a profile field of another system", () => {
  it("is added at the end, with an entry in Activity Logs and no event", async () => {
    const world = setUp();

    const result = await world.transaction(
      async tx =>
        await world.insert(tx, {
          ...website,
          audience: "members",
          description: words("Which ones?"),
          key: "platforms",
          label: [...words("Platforms"), ...words("Platformy", "pl")],
          required: true,
          roleIds: [ROLE.WRITER, ROLE.READER],
          settings: {
            maxSelections: 1,
            options: [choice("pc"), choice("amiga", { archived: true })],
          },
          type: "multiselect",
        }),
    );

    const [pc, amiga] = result.options;
    expect(result).toEqual({
      fieldId: 3,
      key: "custom.platforms",
      options: [
        { optionId: expect.any(String), sourceId: "pc" },
        { optionId: expect.any(String), sourceId: "amiga" },
      ],
    });
    const stored = world.rows(core_profile_fields).at(-1);
    expect(stored).toMatchObject({
      audience: "members",
      position: 2,
      required: true,
      roleIds: [ROLE.READER, ROLE.WRITER],
      settings: {
        maxSelections: 1,
        options: [
          { archived: false, id: pc.optionId },
          { archived: true, id: amiga.optionId },
        ],
      },
      status: "active",
      version: 1,
    });
    expect(JSON.stringify(stored)).not.toContain("sourceId");
    expect(world.rows(core_audit_logs)).toMatchObject([
      {
        action: "profile_field.created",
        actorType: "system",
        area: "system",
        metadata: { imported: true },
      },
    ]);
    expect(world.emitted).toEqual([]);
  });

  it.each<[string, object | undefined]>([
    ["text", { maxLength: 255 }],
    ["textarea", { maxLength: 2000 }],
    ["integer", { maxValue: 9, minValue: null }],
    ["date", { maxDate: null, minDate: "2000-01-01" }],
    ["checkbox", undefined],
    ["url", {}],
    ["select", { options: [choice("a")] }],
  ])("can be of the type %s", async (type, settings) => {
    const world = setUp();

    await world.transaction(
      async tx => await world.insert(tx, { ...website, settings, type }),
    );

    expect(world.rows(core_profile_fields).at(-1)).toMatchObject({ type });
  });

  const select = (options: unknown) => ({
    settings: { options },
    type: "select",
  });
  it.each<[string, string, null | string, object]>([
    // Nothing about access has a default.
    ...(
      [
        "audience",
        "categoryId",
        "editableBy",
        "key",
        "label",
        "required",
        "roleIds",
        "status",
        "type",
      ] as const
    ).map(
      key =>
        [`without ${key}`, "setting_required", key, { [key]: undefined }] as [
          string,
          string,
          string,
          object,
        ],
    ),
    [
      "without a length",
      "setting_required",
      "settings.maxLength",
      { settings: {}, type: "text" },
    ],
    [
      "without a lower bound",
      "setting_required",
      "settings.minValue",
      { settings: { maxValue: 1 }, type: "integer" },
    ],
    [
      "without a number of choices",
      "setting_required",
      "settings.maxSelections",
      { settings: { options: [choice("a")] }, type: "multiselect" },
    ],
    [
      "without a word on a retired choice",
      "setting_required",
      "settings.options.0.archived",
      select([choice("a", { archived: undefined })]),
    ],
    ["of a type we lack", "type_unsupported", "type", { type: "editor" }],
    ["that is searched", "not_allowed", "searchable", { searchable: true }],
    [
      "that sign-up asks for",
      "not_allowed",
      "showAtSignUp",
      { showAtSignUp: false },
    ],
    [
      "with a pattern",
      "not_allowed",
      "settings.pattern",
      { settings: { maxLength: 5, pattern: "x" }, type: "text" },
    ],
    [
      "with a limit of another type",
      "not_allowed",
      "settings.maxLength",
      { settings: { maxLength: 5 } },
    ],
    [
      "that is too long",
      "invalid",
      "settings.maxLength",
      { settings: { maxLength: 256 }, type: "text" },
    ],
    [
      "with bounds turned round",
      "invalid",
      "settings",
      { settings: { maxValue: 1, minValue: 3 }, type: "integer" },
    ],
    [
      "from a day that isn't one",
      "invalid",
      "settings.minDate",
      { settings: { maxDate: null, minDate: "2000-02-30" }, type: "date" },
    ],
    ["without a choice", "invalid", "settings.options", select([])],
    [
      "with retired choices only",
      "invalid",
      "settings.options",
      select([choice("a", { archived: true })]),
    ],
    [
      "with a choice named twice",
      "invalid",
      "settings.options",
      select([choice("a"), choice("a")]),
    ],
    [
      "with 51 choices",
      "invalid",
      "settings.options",
      select(
        Array.from({ length: PROFILE_FIELD_LIMITS.maxOptions + 1 }, (_, i) =>
          choice(String(i)),
        ),
      ),
    ],
    [
      "members fill in and can't see",
      "incompatible",
      "editableBy",
      { audience: "staff" },
    ],
    [
      "members must fill in and can't",
      "incompatible",
      "required",
      { editableBy: "staff", required: true },
    ],
    ["that shadows the email", "key_reserved", "key", { key: "e_mail" }],
    ["with a full key", "invalid", "key", { key: "custom.website" }],
    ["with a taken key", "key_taken", "key", { key: "taken" }],
    [
      "in a language we lack",
      "language_unknown",
      "label.0.languageCode",
      { label: words("Site", "fr") },
    ],
    [
      "in a language that is off",
      "language_disabled",
      "settings.options.0.label.0.languageCode",
      select([choice("a", { label: words("A", "de") })]),
    ],
    [
      "with a language twice",
      "invalid",
      "description",
      { description: [...words("A"), ...words("B")] },
    ],
    [
      "for a role that is gone, and not for everybody",
      "role_unknown",
      "roleIds",
      { roleIds: [ROLE.READER, 999] },
    ],
    ["in no category", "category_unknown", "categoryId", { categoryId: 99 }],
  ])("is refused %s", async (_label, code, field, wrong) => {
    const world = setUp([
      { categoryId: 1, id: 4, key: "custom.taken", position: 2 },
    ]);
    const before = world.snapshot();

    await world.transaction(async tx => {
      await expect(
        world.insert(tx, { ...website, ...wrong }),
      ).rejects.toMatchObject({
        code,
        field,
        ...(code === "key_taken" ? { fieldId: 4 } : {}),
        ...(code === "role_unknown" ? { roleIds: [999] } : {}),
      });
      expect(world.snapshot()).toEqual(before);
      await world.insert(tx, website);
    });
  });

  it("is refused once the site has 50 of its own, or without a transaction", async () => {
    const world = setUp(
      Array.from({ length: PROFILE_FIELD_LIMITS.maxFields }, (_, index) => ({
        categoryId: 1,
        id: index + 3,
        key: `custom.field_${index}`,
        position: index + 2,
      })),
    );

    await expect(
      world.transaction(async tx => await world.insert(tx, website)),
    ).rejects.toMatchObject({ code: "limit_reached" });
    await expect(world.insert(world.db, website)).rejects.toMatchObject({
      code: "transaction_required",
    });
  });

  it("can belong to a role of the same transaction", async () => {
    const world = setUp();

    await world.transaction(async tx => {
      const [role] = await tx
        .insert(core_roles)
        .values({})
        .returning({ id: core_roles.id });
      await world.insert(tx, { ...website, roleIds: [role.id] });

      expect(world.rows(core_profile_fields).at(-1)?.roleIds).toEqual([
        role.id,
      ]);
    });
  });
});

describe("an old answer", () => {
  it.each([
    ["public", ["guest", "member", "owner", "staff"]],
    ["members", ["member", "owner", "staff"]],
    ["owner", ["owner", "staff"]],
    ["staff", ["staff"]],
  ] as const)(
    "that was for %s is seen by nobody else, whatever its field allows",
    async (audience, readers) => {
      const world = setUp();
      await world.transaction(async tx => {
        const { fieldId } = await world.insert(tx, website);
        await answer(tx, fieldId, "https://example.com", audience);
      });

      const definitions = await readProfileFieldDefinitions(world.db);
      const stored = await readStoredProfileFieldValues(world.db, USER.MEMBER);
      expect(
        (["guest", "member", "owner", "staff"] as const).filter(
          viewer =>
            projectProfileFields({
              definitions,
              memberRoleIds: [ROLE.MEMBER],
              stored,
              viewer,
            }).length > 0,
        ),
      ).toEqual(readers);
    },
  );

  it("goes away with its field when the transaction fails", async () => {
    const world = setUp();
    const before = world.snapshot();

    await expect(
      world.transaction(async tx => {
        const { fieldId } = await world.insert(tx, website);
        await expect(
          answer(tx, fieldId, "https://example.com"),
        ).resolves.toEqual([fieldId]);
        throw new Error("the host failed");
      }),
    ).rejects.toThrow("the host failed");

    expect(world.snapshot()).toEqual(before);
  });

  it("never replaces what the member saved, and is replaced by what they save", async () => {
    const world = setUp();
    const { fieldId } = await world.transaction(
      async tx => await world.insert(tx, website),
    );
    const save = async (value: string) => {
      const definitions = await readProfileFieldDefinitions(world.db);
      const planned = planProfileFieldWrite({
        canRead: () => true,
        canWrite: () => true,
        definitions: definitions.filter(({ id }) => id === fieldId),
        isRequired: () => false,
        stored: await readStoredProfileFieldValues(world.db, USER.MEMBER),
        write: { values: { [fieldId]: value } },
        writer: "member",
      });
      if (!planned.ok) throw new Error("Refused.");
      await world.transaction(async tx => {
        await commitProfileFieldPlan(tx as never, USER.MEMBER, planned.plan);
      });
    };
    const value = () => world.rows(core_profile_field_values).at(0)?.value;

    await save("https://mine.example/");
    const mine = world.rows(core_profile_field_values);
    await expect(
      world.transaction(
        async tx => await answer(tx, fieldId, "https://old.example/", "owner"),
      ),
    ).resolves.toEqual([]);
    expect(world.rows(core_profile_field_values)).toEqual(mine);

    await world.db.delete(core_profile_field_values);
    await world.transaction(
      async tx => await answer(tx, fieldId, "https://old.example/"),
    );
    expect(value()).toBe("https://old.example/");
    await save("https://new.example/");
    expect(value()).toBe("https://new.example/");
  });

  it("is checked like any other", async () => {
    const world = setUp();

    await world.transaction(async tx => {
      const site = await world.insert(tx, website);
      const { fieldId, options } = await world.insert(tx, {
        ...website,
        ...select([choice("pc"), choice("amiga", { archived: true })]),
        key: "platform",
      });
      const [pc, amiga] = options;

      await expect(
        answer(tx, site.fieldId, "javascript:alert(1)"),
      ).resolves.toEqual(["invalid_url"]);
      for (const wrong of ["pc", amiga.optionId]) {
        const [code] = await answer(tx, fieldId, wrong);
        expect(code).toBeTypeOf("string");
      }
      await expect(answer(tx, fieldId, pc.optionId)).resolves.toEqual([
        fieldId,
      ]);
    });
  });

  const select = (options: object[]) => ({
    settings: { options },
    type: "select",
  });
});
