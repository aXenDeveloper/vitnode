import type { AnyContentTypeDefinition } from "./types";

/** Keep this dependency-free so plugins can use Vitest or node:test. */
export const checkContentContract = (
  definition: AnyContentTypeDefinition,
  expected: {
    publicFields: readonly string[];
    create?: unknown;
    invalid?: readonly unknown[];
    permissionModule?: string;
  },
) => {
  const issues: string[] = [];
  const fields = definition.publicApi.enabled
    ? [...definition.publicApi.fields]
    : [];
  if (
    expected.publicFields.length !== fields.length ||
    fields.some(key => !expected.publicFields.includes(key))
  )
    issues.push("Public projection changed");
  if (
    expected.permissionModule !== undefined &&
    expected.permissionModule !== definition.permissionModule
  )
    issues.push("Permission module changed");
  if (definition.publicApi.enabled && !definition.publication.enabled)
    issues.push("Publication disabled");
  if (
    expected.create !== undefined &&
    !definition.schemas.create.safeParse(expected.create).success
  )
    issues.push("Fixture rejected");
  for (const [index, input] of (expected.invalid ?? []).entries())
    if (definition.schemas.create.safeParse(input).success)
      issues.push("Invalid fixture accepted at index " + String(index));
  return issues;
};
