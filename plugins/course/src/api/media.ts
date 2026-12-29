import type { ContentDatabase } from "@vitnode/api/content/server";
import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import {
  checkStaffPermission,
  getUserRoleIds,
} from "@vitnode/api/lib/check-staff-permission";
import { and, eq, inArray, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import {
  course_attempts,
  course_courses,
  course_enrollments,
  course_releases,
} from "@/database/courses";
import { course_materials as files } from "@/database/media";
import { type Library, MAX_MATERIAL_SIZE } from "@/media-contract";
import { staffPermissions } from "@/staff-permissions";

import { accessTo } from "./access";
import { buildModule, buildRoute } from "./builders";
import { assertCategory } from "./discovery";
import { courseChangedEvent } from "./event-definitions";
import { assignedPermissions, canEditCourse } from "./instructors";
import { outlineOf } from "./lesson";
import { matchesFileType, materialRange } from "./media-rules";

const metadata = {
  id: files.id,
  name: files.name,
  mime: files.mime,
  size: files.size,
  lessonId: files.lessonId,
};
type Mode = "admin" | "instructor" | "learner";
const privateHeaders = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};
const identifier = z.number().int().positive().max(2147483647);
const asId = z
  .string()
  .regex(/^[1-9]\d{0,9}$/)
  .transform(Number)
  .pipe(identifier);
const libraryInput = z.object({
  courseId: identifier,
  version: identifier.optional(),
  edit: z.boolean(),
  remove: identifier.optional(),
});
const uploadInput = z.object({
  courseId: asId,
  version: asId,
  lessonId: z.string().min(1).max(80),
  file: z.instanceof(File).openapi({ type: "string", format: "binary" }),
});

// Resolve edition and available lessons afresh for every request, including seeks.
// A client-supplied "edit" selects an authentication path, never a permission.
async function entitlement(
  c: Context,
  mode: Mode,
  courseId: number,
  edition?: number,
) {
  const db = c.get("db");
  const user = c.get("user");
  const actorId = mode === "admin" ? c.get("admin")?.user.id : user?.id;
  if (!actorId) throw new HTTPException(401);
  const [course] = await db
    .select({
      authorId: course_courses.authorId,
      latest: course_courses.publishedVersion,
    })
    .from(course_courses)
    .where(eq(course_courses.id, courseId));
  if (!course?.latest) throw new HTTPException(404);
  const release = async (version: number) => {
    const [row] = await db
      .select({ content: course_releases.content })
      .from(course_releases)
      .where(
        and(
          eq(course_releases.courseId, courseId),
          eq(course_releases.version, version),
        ),
      );
    if (!row) throw new HTTPException(404);
    return row.content;
  };
  if (mode === "learner") {
    if (!user) throw new HTTPException(401);
    const viewer = { id: user.id, roles: await getUserRoleIds(c, user) };
    const [member] = await db
      .select()
      .from(course_enrollments)
      .where(
        and(
          eq(course_enrollments.courseId, courseId),
          eq(course_enrollments.userId, viewer.id),
        ),
      );
    if (!member || (edition !== undefined && edition !== member.version))
      throw new HTTPException(404);
    const policy = await release(course.latest);
    if (!accessTo(policy, viewer, member).enrolled)
      throw new HTTPException(404);
    await assertCategory(db, policy.categoryId, viewer);
    const [busy] = await db
      .select({ id: course_attempts.id })
      .from(course_attempts)
      .where(
        and(
          eq(course_attempts.enrollmentId, member.id),
          eq(course_attempts.active, true),
        ),
      )
      .limit(1);
    if (busy) throw new HTTPException(403);
    const content =
      member.version === course.latest ? policy : await release(member.version);
    const lessons = outlineOf(
      content,
      member.progress,
      member.extraSeconds,
      true,
    )
      .flatMap(s => s.items)
      .filter(i => i.type === "lesson" && !i.locked)
      .map(({ id, title }) => ({ id, title }));
    return {
      actorId,
      version: member.version,
      latest: member.version,
      lessons,
    };
  }
  if (mode === "instructor") {
    if (!(await canEditCourse(c, courseId))) throw new HTTPException(403);
  } else if (course.authorId !== actorId) {
    const { plugin, module, permission } = staffPermissions.admin.courses.all;
    if (
      !(await checkStaffPermission(c, {
        type: "admin",
        plugin,
        module,
        permission,
      }))
    )
      throw new HTTPException(403);
  }
  const version = edition ?? course.latest;
  const content = await release(version);
  const lessons = content.sections
    .flatMap(s => s.items)
    .filter(i => i.type === "lesson")
    .map(({ id, title }) => ({ id, title }));
  return { actorId, version, latest: course.latest, lessons };
}

// Prevent an instructor assignment from being revoked in the middle of a write.
async function lockEditor(
  tx: ContentDatabase,
  actorId: number,
  courseId: number,
) {
  const permissions = await assignedPermissions(
    tx,
    actorId,
    { type: "edit", courseId },
    true,
  );
  if (!permissions.includes("manage")) throw new HTTPException(403);
}

const changed = async (
  c: Context,
  actorId: number,
  courseId: number,
  admin: boolean,
) => {
  await c.get("audit").record({
    action: "course.updated",
    area: admin ? "admin" : "public",
    target: { id: courseId, type: "course" },
  });

  await c
    .get("events")
    .emit(courseChangedEvent, { actorId, courseId, change: "updated" });
};

const listOrRemove = async (
  c: Context,
  admin: boolean,
  input: z.output<typeof libraryInput>,
): Promise<Library> => {
  const { courseId, edit, remove } = input;
  const mode = admin ? "admin" : edit ? "instructor" : "learner";
  if (remove !== undefined && mode === "learner") throw new HTTPException(403);
  const { actorId, lessons, version, latest } = await entitlement(
    c,
    mode,
    courseId,
    input.version,
  );
  const match = and(
    eq(files.courseId, courseId),
    eq(files.version, version),
    inArray(
      files.lessonId,
      lessons.map(item => item.id),
    ),
  );
  const db = c.get("db");
  if (remove !== undefined) {
    const [removed] = await db.transaction(async tx => {
      if (!admin) await lockEditor(tx, actorId, courseId);
      return tx
        .delete(files)
        .where(and(match, eq(files.id, remove)))
        .returning({ id: files.id });
    });
    if (!removed) throw new HTTPException(404);
    await changed(c, actorId, courseId, admin);
  }
  return {
    version,
    latest,
    lessons,
    files: lessons.length
      ? await db.select(metadata).from(files).where(match).orderBy(files.id)
      : [],
  };
};

async function upload(
  c: Context,
  admin: boolean,
  { courseId, version, lessonId, file }: z.output<typeof uploadInput>,
) {
  const grant = await entitlement(
    c,
    admin ? "admin" : "instructor",
    courseId,
    version,
  );
  if (!grant.lessons.some(lesson => lesson.id === lessonId))
    throw new HTTPException(404);
  if (file.size > MAX_MATERIAL_SIZE) throw new HTTPException(413);
  const payload = new Uint8Array(await file.arrayBuffer());
  if (!matchesFileType(payload, file.type, file.name))
    throw new HTTPException(400);
  const row = await c.get("db").transaction(async tx => {
    if (!admin) await lockEditor(tx, grant.actorId, courseId);
    // Serialize quota checks against the edition, not the entire media library.
    await tx
      .select({ id: course_releases.courseId })
      .from(course_releases)
      .where(
        and(
          eq(course_releases.courseId, courseId),
          eq(course_releases.version, version),
        ),
      )
      .for("update");
    const [usage] = await tx
      .select({
        bytes: sql<number>`coalesce(sum(${files.size}),0)`.mapWith(Number),
        count: sql<number>`count(*)`.mapWith(Number),
      })
      .from(files)
      .where(and(eq(files.courseId, courseId), eq(files.version, version)));
    if (usage.bytes + file.size > 64 * 1024 * 1024 || usage.count >= 100)
      throw new HTTPException(413);
    const [created] = await tx
      .insert(files)
      .values({
        courseId,
        version,
        lessonId,
        name: file.name,
        mime: file.type,
        size: file.size,
        payload,
      })
      .returning({ id: files.id });
    return created;
  });
  await changed(c, grant.actorId, courseId, admin);
  return row;
}

async function download(
  c: Context,
  mode: Mode,
  courseId: number,
  version: number,
  id: number,
) {
  const { lessons } = await entitlement(c, mode, courseId, version);
  const match = and(
    eq(files.courseId, courseId),
    eq(files.version, version),
    eq(files.id, id),
    inArray(
      files.lessonId,
      lessons.map(item => item.id),
    ),
  );
  const db = c.get("db");
  const [file] = await db.select(metadata).from(files).where(match);
  if (!file) throw new HTTPException(404);
  const header = c.req.header("Range");
  const range = materialRange(header, file.size);
  const headers = new Headers({
    ...privateHeaders,
    "Accept-Ranges": "bytes",
    "Content-Security-Policy": "sandbox; default-src 'none'",
  });
  if (!range) {
    headers.set("Content-Range", `bytes */${file.size}`);
    return new Response(null, { status: 416, headers });
  }
  const length = range.end - range.start + 1;
  // PostgreSQL slices bytea on the server. A small seek only sends those bytes over the wire.
  const [row] = await db
    .select({
      bytes:
        sql<Uint8Array>`substring(${files.payload} from ${range.start + 1}::int for ${length}::int)`.mapWith(
          files.payload,
        ),
    })
    .from(files)
    .where(match);
  if (!row) throw new HTTPException(404);
  const inline =
    c.req.query("inline") === "1" && file.mime !== "application/pdf";
  headers.set("Content-Type", file.mime);
  headers.set("Content-Length", String(length));
  headers.set(
    "Content-Disposition",
    `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
  );
  if (header !== undefined)
    headers.set(
      "Content-Range",
      `bytes ${range.start}-${range.end}/${file.size}`,
    );
  return new Response(new Uint8Array(row.bytes), {
    status: header === undefined ? 200 : 206,
    headers,
  });
}

const mediaRoutes = (admin: boolean) => {
  const permission = admin
    ? { adminStaffPermission: staffPermissions.admin.courses.manage }
    : {};
  const errors = {
    400: { description: "Unsupported material" },
    401: { description: "Sign in" },
    403: { description: "Access denied" },
    404: { description: "Material or lesson unavailable" },
    413: { description: "File or edition quota exceeded" },
  };
  return [
    buildRoute({
      ...permission,
      route: {
        method: "post",
        path: "/library",
        description:
          "Read the eligible lesson materials or remove a resource as an editor.",
        request: {
          body: {
            required: true,
            content: { "application/json": { schema: libraryInput } },
          },
        },
        responses: {
          ...errors,
          200: {
            description: "Authorized library metadata",
            content: {
              "application/json": {
                schema: z.custom<Library>().openapi({ type: "object" }),
              },
            },
          },
        },
      },
      handler: async c =>
        c.json(
          await listOrRemove(c, admin, c.req.valid("json")),
          200,
          privateHeaders,
        ),
    }),
    buildRoute({
      ...permission,
      rateLimit: "contentWrite",
      route: {
        method: "post",
        path: "/upload",
        description: "Add a private file to a published lesson.",
        request: {
          body: {
            required: true,
            content: { "multipart/form-data": { schema: uploadInput } },
          },
        },
        responses: {
          ...errors,
          200: {
            description: "Uploaded resource ID",
            content: {
              "application/json": { schema: z.object({ id: identifier }) },
            },
          },
        },
      },
      handler: async c =>
        c.json(
          await upload(c, admin, c.req.valid("form")),
          200,
          privateHeaders,
        ),
    }),
    buildRoute({
      ...permission,
      termsAcceptance: "enforce",
      route: {
        method: "get",
        path: "/{courseId}/{version}/{id}",
        description: "Read a protected material or a byte range.",
        request: {
          params: z.object({ courseId: asId, version: asId, id: asId }),
        },
        responses: {
          ...errors,
          200: { description: "Complete resource" },
          206: { description: "Requested range" },
          416: { description: "Unsatisfiable range" },
        },
      },
      handler: async c => {
        const { courseId, version, id } = c.req.valid("param");
        return await download(
          c,
          admin
            ? "admin"
            : c.req.query("edit") === "1"
              ? "instructor"
              : "learner",
          courseId,
          version,
          id,
        );
      },
    }),
  ] as const;
};

/** Learners and instructors always authenticate with their own member session. */
export const mediaModule = buildModule({
  name: "media",
  routes: [...mediaRoutes(false)],
});
/** The AdminCP variant runs behind the usual admin session and permission guard. */
export const adminMediaModule = buildModule({
  name: "media",
  routes: [...mediaRoutes(true)],
});
