import { describe, expect, it } from "vitest";

import type { ProfileFieldDefinition } from "@/lib/profile-fields/contract";

import {
  core_profile_field_categories,
  core_profile_field_values,
  core_profile_fields,
} from "@/database/profile-fields";
import { core_roles } from "@/database/roles";
import { core_users } from "@/database/users";
import { resolvePersonalInformationFields } from "@/lib/user-personal-information";
import { definitionOf } from "@/tests/profile-fields";
import {
  createSessionWorld,
  fakeSession,
  sessionCookies,
} from "@/tests/sessions";

import {
  myProfileFieldsRoute,
  publicProfileFieldsRoute,
  viewerProfileFieldsRoute,
} from "./profile-fields.route";
import { updateMeRoute } from "./update-me.route";

const LAPTOP = { id: 3, publicId: "laptop" };
const owner = fakeSession(7, LAPTOP);
const member = fakeSession(8, { id: 4, publicId: "phone" });

const fields: ProfileFieldDefinition[] = [
  definitionOf({
    audience: "public",
    id: 1,
    key: "custom.website",
    position: 0,
    type: "url",
  }),
  definitionOf({
    audience: "members",
    id: 2,
    key: "custom.language",
    position: 1,
  }),
  definitionOf({
    audience: "owner",
    id: 3,
    key: "custom.support",
    position: 2,
    required: true,
  }),
  definitionOf({
    audience: "staff",
    editableBy: "staff",
    id: 4,
    key: "custom.note",
    position: 3,
  }),
];

const setup = async ({ allowEdit = true } = {}) => {
  const world = await createSessionWorld({
    extraTables: [
      [
        core_profile_field_categories,
        [
          {
            id: 1,
            label: [{ languageCode: "en", value: "General" }],
            position: 0,
          },
        ],
      ],
      [core_roles, [{ allowEditPersonalInfo: allowEdit, id: 2 }]],
      [core_profile_fields, fields],
      [
        core_profile_field_values,
        [
          {
            audience: "public",
            fieldId: 1,
            userId: owner.userId,
            value: "https://a.example/",
            version: 1,
          },
          {
            audience: "members",
            fieldId: 2,
            userId: owner.userId,
            value: "Rust",
            version: 1,
          },
          {
            audience: "owner",
            fieldId: 3,
            userId: owner.userId,
            value: "SUP-1",
            version: 1,
          },
          {
            audience: "staff",
            fieldId: 4,
            userId: owner.userId,
            value: "VIP",
            version: 1,
          },
        ],
      ],
    ],
    sessions: [owner, member],
    users: { [owner.userId]: { firstName: "Mira" } },
  });
  world.app.use("*", async (c, next) => {
    Object.assign(c.get("core"), {
      personalInformationFields: resolvePersonalInformationFields(),
    });
    await next();
  });
  for (const route of [
    myProfileFieldsRoute,
    publicProfileFieldsRoute,
    viewerProfileFieldsRoute,
    updateMeRoute,
  ]) {
    world.app.openapi(route.route, route.handler);
  }

  const get = async (path: string, as?: typeof owner) => {
    const response = await world.app.request(path, {
      headers: as ? { cookie: sessionCookies(as, "user") } : {},
    });

    return {
      cacheControl: response.headers.get("cache-control"),
      keys: response.ok
        ? ((await response.json()) as { fields: { key: string }[] }).fields.map(
            field => field.key,
          )
        : [],
      status: response.status,
    };
  };
  const patch = async (body: unknown) =>
    await world.app.request("/me", {
      body: JSON.stringify(body),
      headers: {
        "content-type": "application/json",
        cookie: sessionCookies(owner, "user"),
      },
      method: "PATCH",
    });
  const revision = async () =>
    (
      (await (
        await world.app.request("/me/profile-fields", {
          headers: { cookie: sessionCookies(owner, "user") },
        })
      ).json()) as { revision: string }
    ).revision;

  return { ...world, get, patch, revision };
};

describe("custom profile field reads", () => {
  it("serves guests the public answers only, the same for everyone", async () => {
    const { get } = await setup();

    expect(await get(`/profile-fields/${owner.userId}`)).toMatchObject({
      keys: ["custom.website"],
      status: 200,
    });
    expect((await get(`/profile-fields/${owner.userId}`, owner)).keys).toEqual([
      "custom.website",
    ]);
  });

  it("serves signed-in viewers the rest privately, by who they are", async () => {
    const { get } = await setup();

    expect(await get(`/profile-fields/${owner.userId}/viewer`, member)).toEqual(
      {
        cacheControl: "private, no-store",
        keys: ["custom.language"],
        status: 200,
      },
    );
    expect(
      (await get(`/profile-fields/${owner.userId}/viewer`, owner)).keys,
    ).toEqual(["custom.language", "custom.support"]);
    expect((await get(`/profile-fields/${owner.userId}/viewer`)).status).toBe(
      401,
    );
  });

  it("never puts a staff-only field in the member's own form", async () => {
    const { get } = await setup();
    const response = await get("/me/profile-fields", owner);

    expect(response.keys).toEqual([
      "custom.website",
      "custom.language",
      "custom.support",
    ]);
  });
});

describe("PATCH /me with custom answers", () => {
  it("refuses a staff-only field and a bad answer, saving nothing - built-in fields included", async () => {
    const { patch, revision, rows } = await setup();
    const response = await patch({
      firstName: "Changed",
      profileFields: {
        revision: await revision(),
        values: { 1: "ftp://a.example", 4: "self-promoted" },
      },
    });

    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({
      error: "invalid_profile_fields",
      fields: [
        { code: "invalid_url", fieldId: 1 },
        { code: "not_editable", fieldId: 4 },
      ],
    });
    expect(
      rows(core_users).find(row => row.id === owner.userId)?.firstName,
    ).toBe("Mira");
    expect(
      rows(core_profile_field_values).find(row => row.fieldId === 4)?.value,
    ).toBe("VIP");
  });

  it("answers 409 for a stale form and saves nothing", async () => {
    const { patch, rows } = await setup();
    const response = await patch({
      profileFields: {
        revision: "0-00000000",
        values: { 1: "https://b.example" },
      },
    });

    expect(response.status).toBe(409);
    expect(
      rows(core_profile_field_values).find(row => row.fieldId === 1)?.value,
    ).toBe("https://a.example/");
  });

  it("makes every custom field read-only when a role locks personal information", async () => {
    const { patch, revision } = await setup({ allowEdit: false });
    const response = await patch({
      profileFields: {
        revision: await revision(),
        values: { 1: "https://b.example" },
      },
    });

    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({
      fields: [{ code: "not_editable", fieldId: 1 }],
    });
  });
});
