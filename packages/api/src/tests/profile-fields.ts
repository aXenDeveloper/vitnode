import type { ProfileFieldDefinition } from "@/lib/profile-fields/contract";

/** A definition with sensible defaults, for tests. */
export const definitionOf = (
  overrides: Partial<ProfileFieldDefinition> = {},
): ProfileFieldDefinition => ({
  audience: "owner",
  categoryId: 1,
  description: [],
  editableBy: "member",
  id: 1,
  key: "custom.website",
  label: [{ languageCode: "en", value: "Website" }],
  position: 0,
  required: false,
  roleIds: [],
  settings: {},
  status: "active",
  type: "text",
  version: 1,
  ...overrides,
});

export const choices = (
  ...items: { archived?: boolean; id: string }[]
): ProfileFieldDefinition["settings"] => ({
  options: items.map(item => ({
    archived: item.archived ?? false,
    id: item.id,
    label: [{ languageCode: "en", value: item.id.toUpperCase() }],
  })),
});
