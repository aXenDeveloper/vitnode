import type { ResolvedFeatures } from "./content-features";
import type { ContentField, ContentResourceOptions } from "./content-resource";
import type { GenerateContext } from "./generators";

import { camelCase } from "./names";

const sample = (field: ContentField) => {
  switch (field.type) {
    case "boolean":
      return true;
    case "int":
    case "number":
      return 10;
    case "richText":
      return {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "Example" }] },
        ],
      };
    default:
      return "Example";
  }
};

/** Exercise the generated definition and its strict request schemas in the plugin. */
export const planContentTests = (
  ctx: GenerateContext,
  name: string,
  options: ContentResourceOptions,
  features: ResolvedFeatures,
): void => {
  const camel = camelCase(name);
  const imports = [
    `import { ${camel}ContentType as resource } from "./${name}";`,
  ];
  const checks = [
    `it("keeps the public read and write boundaries explicit", () => {
  expect(resource.publication.enabled).toBe(${features.publication});
  expect(resource.publicApi.enabled).toBe(${features.publicApi});
  expect(resource.publicApi.fields).toEqual(${JSON.stringify(features.publicApi ? features.readable : [])});
  expect(resource.publicWrite.create.enabled).toBe(${features.create});
  expect(resource.publicWrite.update.enabled).toBe(${features.update});
});`,
  ];

  const values = Object.fromEntries(
    options.fields
      .filter(field => features.writable.includes(field.name))
      .map(field => [field.name, sample(field)]),
  );
  if (features.create) {
    checks.push(`it("accepts member input and rejects forged ownership and publication", () => {
  const values = ${JSON.stringify(options.approval ? { ...values, section: 1 } : values)};
  const { create } = resource.schemas.publicWrite;
  expect(create.safeParse(values).success).toBe(true);
  expect(create.safeParse({ ...values, author: 42 }).success).toBe(false);
  expect(create.safeParse({ ...values, status: "published" }).success).toBe(false);
  expect(create.safeParse({ ...values, slug: "chosen" }).success).toBe(false);
});`);
  }
  if (features.update) {
    checks.push(`it("requires a version and prevents changing the owner", () => {
  const values = ${JSON.stringify(values)};
  const { updateBody } = resource.schemas.publicWrite;
  expect(updateBody.safeParse({ values, expectedVersion: 1 }).success).toBe(true);
  expect(updateBody.safeParse({ values }).success).toBe(false);
  expect(updateBody.safeParse({ values: { ...values, author: 42 }, expectedVersion: 1 }).success).toBe(false);
});`);
  }
  if (options.approval) {
    imports.push(
      `import { ${camel}Sections as sections } from "./${name}-sections";`,
    );
    checks.push(`it("requires a section and defaults both actions to approval", () => {
  expect(sections.policies.defaults).toMatchObject({ publish: "approve", edits: "approve" });
  expect(resource.schemas.publicWrite.create.safeParse(${JSON.stringify(
    values,
  )}).success).toBe(false);
  expect(resource.publicWrite.update.fields).not.toContain("section");
});`);
  }
  if (options.comments) {
    imports.push(
      `import { ${camel}CommentsContentType as comments } from "./${name}-comments";`,
    );
    checks.push(`it("prevents moving a comment to a different thread", () => {
  const body = ${JSON.stringify(
    sample({ name: "body", optional: false, type: "richText" }),
  )};
  const { update } = comments.schemas.publicWrite;
  expect(update.safeParse({ body }).success).toBe(true);
  expect(update.safeParse({ body, root: 1 }).success).toBe(false);
  expect(update.safeParse({ body, parent: 1 }).success).toBe(false);
});`);
  }

  ctx.plan.create(
    `src/content/${name}.test.ts`,
    `import { expect, it } from "vitest";

${imports.join("\n")}

${checks.join("\n\n")}
`,
    `content and permission tests for ${name}`,
  );
};
