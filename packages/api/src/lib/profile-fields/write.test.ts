import { describe, expect, it } from "vitest";

import { choices, definitionOf } from "@/tests/profile-fields";

import type { ProfileFieldDefinition, ProfileFieldsWrite } from "./contract";
import type { StoredProfileFieldValue } from "./write";

import { planProfileFieldWrite } from "./write";

const website = definitionOf({ audience: "public", id: 1, type: "url" });
const support = definitionOf({ id: 2, required: true });
const staffNote = definitionOf({
  audience: "staff",
  editableBy: "staff",
  id: 3,
});
const language = definitionOf({
  audience: "members",
  id: 4,
  settings: choices({ id: "ts" }, { id: "rust" }),
  type: "select",
});
const definitions = [website, support, staffNote, language];

const memberWrite = (
  values: ProfileFieldsWrite["values"],
  stored: [number, StoredProfileFieldValue][] = [
    [2, { audience: "owner", value: "SUP-1" }],
  ],
  confirmAudience?: number[],
) =>
  planProfileFieldWrite({
    canRead: definition => definition.audience !== "staff",
    canWrite: (definition: ProfileFieldDefinition) =>
      definition.audience !== "staff",
    definitions,
    isRequired: definition => definition.required,
    stored: new Map(stored),
    write: { confirmAudience, values },
    writer: "member",
  });

describe("planProfileFieldWrite", () => {
  it("keeps omitted answers and stores new ones under the field's audience", () => {
    const result = memberWrite({ 1: "https://example.com" });

    expect(result).toEqual({
      ok: true,
      plan: {
        changedFieldIds: [1],
        deletes: [],
        upserts: [
          { audience: "public", fieldId: 1, value: "https://example.com/" },
        ],
      },
    });
  });

  it("refuses the whole write when any answer fails, with one error per field", () => {
    const result = memberWrite({
      1: "javascript:alert(1)",
      3: "set by me",
      4: "cobol",
      99: "x",
    });

    expect(result).toEqual({
      errors: [
        { code: "invalid_url", fieldId: 1 },
        { code: "not_editable", fieldId: 3 },
        { code: "unknown_option", fieldId: 4 },
        { code: "unknown_field", fieldId: 99 },
      ],
      ok: false,
    });
  });

  it("never lets a member clear a required answer or leave it missing", () => {
    expect(memberWrite({ 2: null })).toMatchObject({
      errors: [{ code: "required", fieldId: 2 }],
    });
    expect(memberWrite({ 1: "https://example.com" }, [])).toMatchObject({
      errors: [{ code: "required", fieldId: 2 }],
    });
  });

  it("clears an optional answer with null", () => {
    const result = memberWrite({ 4: null }, [
      [2, { audience: "owner", value: "SUP-1" }],
      [4, { audience: "members", value: "ts" }],
    ]);

    expect(result).toMatchObject({ plan: { deletes: [4], upserts: [] } });
  });

  it("changes nothing for an unchanged answer", () => {
    expect(memberWrite({ 2: "SUP-1" })).toMatchObject({
      plan: { changedFieldIds: [], upserts: [] },
    });
  });

  it("lets the member confirm a widened audience without retyping", () => {
    const result = memberWrite(
      {},
      [
        [2, { audience: "owner", value: "SUP-1" }],
        [1, { audience: "owner", value: "https://a.example/" }],
      ],
      [1],
    );

    expect(result).toMatchObject({
      plan: {
        upserts: [
          { audience: "public", fieldId: 1, value: "https://a.example/" },
        ],
      },
    });
    expect(memberWrite({}, undefined, [1, 1])).toMatchObject({
      errors: [{ code: "duplicate_field", fieldId: 1 }],
    });
  });

  it("lets staff fill staff-only fields, without widening what the member agreed to", () => {
    const result = planProfileFieldWrite({
      canRead: () => true,
      canWrite: () => true,
      definitions,
      isRequired: () => false,
      stored: new Map([
        [1, { audience: "owner", value: "https://a.example/" }],
      ]),
      write: {
        confirmAudience: [],
        values: { 1: "https://b.example", 3: "VIP" },
      },
      writer: "staff",
    });

    expect(result).toMatchObject({
      plan: {
        upserts: [
          { audience: "owner", fieldId: 1, value: "https://b.example/" },
          { audience: "staff", fieldId: 3, value: "VIP" },
        ],
      },
    });
    expect(
      planProfileFieldWrite({
        canRead: () => true,
        canWrite: () => true,
        definitions,
        isRequired: () => false,
        stored: new Map(),
        write: { confirmAudience: [1], values: {} },
        writer: "staff",
      }),
    ).toMatchObject({ errors: [{ code: "not_editable", fieldId: 1 }] });
  });
});
