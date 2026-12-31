import type { GenerateContext } from "./generators";

import { UserError } from "../errors";
import { editableProperty, specifierFor } from "./api-tree";
import { addNamedImport, addProperty, applyEdits, objectValue } from "./ast";
import {
  assertFreeName,
  locatePermissionStaff,
  planModule,
  planRoute,
  STAFF_PERMISSIONS,
} from "./generators";
import { assertSegment } from "./names";
import { API_BUILDERS, API_CONFIG } from "./project";
import { planWorkflowPage } from "./workflow-page";

const kinds = {
  bookings: {
    factory: "createBookings",
    row: "slot: z.string(), booked: z.boolean(), mine: z.boolean()",
    tables: ["slots"],
  },
  courses: {
    factory: "createCourses",
    row: "title: z.string(), body: z.string().optional(), enrolled: z.boolean(), completed: z.boolean()",
    tables: ["courses", "enrollments"],
  },
  support: {
    factory: "createSupport",
    row: "title: z.string(), closed: z.boolean(), replies: z.array(z.object({ body: z.string(), staff: z.boolean() }))",
    tables: ["tickets", "replies"],
  },
};

export interface Workflow {
  kind: keyof typeof kinds;
  name: string;
  path: string;
  prefix: string;
}

/** Only bundled factories may be selected. No executable expressions in a spec. */
export const parseWorkflow = (
  plugin: string,
  name: string,
  kind: unknown,
): Workflow => {
  assertSegment(name, "workflow name");
  if (name === "admin" || name === "content") {
    throw new UserError(`Reserved workflow module "${name}".`);
  }
  if (kind !== "bookings" && kind !== "courses" && kind !== "support") {
    throw new UserError(
      `workflows.${name} must be bookings, courses or support.`,
    );
  }
  // Double underscore distinguishes the plugin boundary from a hyphen.
  const prefix = `${plugin}__${name}`.replaceAll("-", "_");
  if (prefix.length > 24)
    throw new UserError(
      `Use a shorter workflow name. ${prefix} exceeds the 24-character table prefix limit.`,
    );
  return { kind, name, path: `/${plugin}/${name}`, prefix };
};

const grant = (ctx: GenerateContext, module: string) => {
  const { plan, project } = ctx;
  const location = locatePermissionStaff(ctx);
  if (location.kind === "unresolved") throw new UserError(location.reason);
  const { parsed } = location;
  const entry = `"${module}": ["can_manage"]`;
  if (location.kind === "absent") {
    const name = "staffPermissions";
    assertFreeName(parsed, name);
    const manifest = specifierFor(
      project,
      STAFF_PERMISSIONS,
      "src/manifest.gen.ts",
      true,
    );
    plan.create(
      STAFF_PERMISSIONS,
      `import { defineStaffPermissions } from "@vitnode/api/lib/staff-permissions";
import { manifest } from "${manifest}";

export const staffPermissions = defineStaffPermissions(manifest, {
  moderator: { ${entry} },
});
`,
      "workflow moderator permissions",
    );
    plan.update(
      API_CONFIG,
      applyEdits(parsed.source, [
        ...addNamedImport(
          parsed,
          specifierFor(project, API_CONFIG, STAFF_PERMISSIONS, true),
          name,
        ),
        ...addProperty(
          parsed.source,
          location.holder,
          `permissionStaff: ${name}`,
        ),
      ]),
      "register workflow permissions",
    );
    return { file: STAFF_PERMISSIONS, name };
  }
  const property = editableProperty(
    parsed,
    location.staff,
    "moderator",
    "defineStaffPermissions",
  );
  const moderator = objectValue(property);
  if (property && !moderator)
    throw new UserError(
      "Declare moderator permissions with an object literal.",
    );
  if (moderator && editableProperty(parsed, moderator, module, "moderator")) {
    throw new UserError(
      `Moderator module ${module} already exists. Choose a different workflow name.`,
    );
  }
  const edits = addProperty(
    parsed.source,
    moderator ?? location.staff,
    moderator ? entry : `moderator: { ${entry} }`,
  );
  plan.update(
    location.file,
    applyEdits(parsed.source, edits),
    `declare moderator permission ${module}.can_manage`,
  );
  return { file: location.file, name: location.exportName };
};

/** Reuse the normal registration and collision checks for both typed routes. */
export const planWorkflow = (ctx: GenerateContext, flow: Workflow) => {
  const { plan, project } = ctx;
  const { name, prefix, kind } = flow;
  const { factory, tables, row } = kinds[kind];
  const db = `src/database/${name}.ts`;
  plan.create(
    db,
    `import { ${factory} } from "@vitnode/api/lib/member-workflows";

export const workflow = ${factory}("${prefix}");
${tables
  .map(key => `export const ${prefix}_${key} = workflow.${key};`)
  .join("\n")}
`,
    `${kind} tables`,
  );
  const module = `workflow-${name}`;
  const permission = grant(ctx, module);
  planModule(ctx, [name], { parents: false });
  for (const method of ["get", "post"] as const) {
    const read = method === "get";
    const { file, identifier } = planRoute(ctx, [name], {
      method,
      name: read ? "list" : "apply",
      paramType: "number",
      parents: false,
      path: "/",
    });
    const from = (to: string) => specifierFor(project, file, to, true);
    const contract = read
      ? `request: { query: z.object({ after: z.string().regex(/^[1-9]\\d*$/).refine(v => Number(v) <= 2147483647).optional() }) },
    responses: {
      401: { description: "Sign in" },
      200: { description: "Visible records", content: { "application/json": {
        schema: z.object({ manage: z.boolean(), items: z.array(z.object({ id: z.number(), ${row} })) }),
      } } },
    },`
      : `request: { body: { required: true, content: { "application/json": { schema: workflow.action } } } },
    responses: {
      401: { description: "Sign in" },
      204: { description: "Saved" },
      409: { description: "Action unavailable" },
    },`;
    const action = read
      ? `const { after } = c.req.valid("query");
    const items = await service.list(after === undefined ? undefined : Number(after));

    return c.json({ manage, items }, 200);`
      : `const saved = await service.apply(c.req.valid("json"));
    if (!saved) return c.body(null, 409);

    return c.body(null, 204);`;
    plan.replaceContent(
      file,
      `${read ? 'import { z } from "@hono/zod-openapi";' : ""}
import { checkStaffPermission } from "@vitnode/api/lib/check-staff-permission";
import { staffPermissionArgs } from "@vitnode/api/lib/staff-permissions";

import { buildRoute } from "${from(API_BUILDERS)}";
import { workflow } from "${from(db)}";
import { ${permission.name} as grants } from "${from(permission.file)}";

export const ${identifier} = buildRoute({
  route: {
    method: "${method}", path: "/",
    ${contract}
  },
  handler: async c => {
    c.header("Cache-Control", "private, no-store");
    const user = c.get("user");
    if (!user) return c.body(null, 401);
    const manage = await checkStaffPermission(c, {
      type: "moderator",
      ...staffPermissionArgs(grants.moderator["${module}"].canManage),
    });
    const service = workflow.forUser(c.get("db"), { id: user.id, manage });
    ${action}
  },
});
`,
    );
  }
  planWorkflowPage(ctx, flow, module);
  ctx.notes.push(
    `${flow.path} requires a member session. Grant ${module}.can_manage only to trusted moderators.`,
  );
};
