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

/** Exercise a disposable record using actual staff and reader transports. */
export interface ContentLifecycleProbe<Id> {
  createDraft: () => Promise<Id>;
  deleteRecord: (id: Id) => Promise<void>;
  publish: (id: Id) => Promise<void>;
  readAsGuest: (id: Id) => Promise<boolean>;
  readAsStaff: (id: Id) => Promise<boolean>;
  tryUnauthorizedEdit: (id: Id) => Promise<"denied" | "saved">;
  unpublish: (id: Id) => Promise<void>;
}

export const checkContentLifecycle = async <Id>(
  probe: ContentLifecycleProbe<Id>,
) => {
  const issues: string[] = [];
  const id = await probe.createDraft();
  try {
    if (!(await probe.readAsStaff(id))) issues.push("Staff cannot see draft");
    if (await probe.readAsGuest(id)) issues.push("Draft visible to guests");
    if ((await probe.tryUnauthorizedEdit(id)) !== "denied")
      issues.push("Unauthorized edit succeeded");
    await probe.publish(id);
    if (!(await probe.readAsGuest(id)))
      issues.push("Published record invisible to guests");
    await probe.unpublish(id);
    if (await probe.readAsGuest(id))
      issues.push("Unpublished record still visible");
  } finally {
    await probe.deleteRecord(id);
  }
  if (await probe.readAsStaff(id)) issues.push("Deleted record still visible");
  return issues;
};
