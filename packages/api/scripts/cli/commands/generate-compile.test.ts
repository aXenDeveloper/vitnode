import { OpenAPIHono } from "@hono/zod-openapi";
import { createJiti } from "jiti";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { AnyContentTypeDefinition } from "../../../src/content/types";
import type { BuildPluginApiReturn } from "../../../src/lib/plugin";

import { VitNodeAPI } from "../../../src/config";
import { contentModeratorPermissionEntries } from "../../../src/content/registry";
import { createMemoryDb } from "../../../src/tests/memory-db";
import {
  API_ROOT,
  CREATOR_ROOT,
  linkWorkspaceModules,
  missingBuildOutput,
} from "../../../src/tests/workspace-modules";
import { buildApiConfig } from "../../../src/vitnode.config";
import { writePluginApiRegistry } from "../../write-plugin-api-registry";
import { writePluginManifest } from "../../write-plugin-manifest";
import { runCli } from "../index";
import { createFakeRuntime } from "../testing";

interface TasksModule {
  hono: {
    request: (path: string, init?: RequestInit) => Promise<Response>;
  };
}

let root: string;
let tasksModule: TasksModule;
let jiti: ReturnType<typeof createJiti>;
let listings: AnyContentTypeDefinition;
let comments: AnyContentTypeDefinition;
let deskModule: TasksModule;

const write = (path: string, content: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
};

const generate = async (...argv: string[]) => {
  const runtime = createFakeRuntime({ cwd: root });
  const code = await runCli(["g", ...argv, "--plain"], runtime);
  if (code !== 0) {
    throw new Error(`vitnode g ${argv.join(" ")} failed:\n${runtime.errors()}`);
  }
};

/**
 * Calls the generated routes through the plugin's real API, the way an app
 * would type them: arguments the routes declare are required and checked.
 */
const FETCHER_CALLS = `import { fetcher } from "@vitnode/core/tanstack/fetcher";

export const showNote = async () => {
  const response = await fetcher({
    plugin: "@acme/notes",
    method: "get",
    module: "notes",
    path: "/{noteId}",
    args: { params: { noteId: "1" } },
  });
  const body = await response.json();
  const noteId: string = body.noteId;

  return noteId;
};

export const createTask = async () =>
  fetcher({
    plugin: "@acme/notes",
    method: "post",
    module: "tasks",
    path: "/",
    args: { body: { rank: 1, title: "Write tests" } },
  });

export const createTaskWithWrongBody = async () =>
  fetcher({
    plugin: "@acme/notes",
    method: "post",
    module: "tasks",
    path: "/",
    // @ts-expect-error title is a string
    args: { body: { rank: 1, title: 1 } },
  });

export const showNoteWithoutParams = async () =>
  // @ts-expect-error the route declares {noteId}
  fetcher({
    plugin: "@acme/notes",
    method: "get",
    module: "notes",
    path: "/{noteId}",
  });
`;

/** The refs `--declare-permission` declared, typed: an undeclared one is not there. */
const PERMISSION_REFS = `import type { AdminStaffPermissionRef } from "@vitnode/core/lib/staff-permissions";

import { staffPermissions } from "@/staff-permissions";

export const declared: AdminStaffPermissionRef[] = [
  staffPermissions.admin.notes.canView,
  staffPermissions.admin.notes.canDelete,
  staffPermissions.admin.notes.canPublish,
];

// @ts-expect-error notes.can_archive was never declared
export const undeclared = staffPermissions.admin.notes.canArchive;
`;

beforeAll(async () => {
  const missing = missingBuildOutput();
  if (missing !== null) throw new Error(missing);

  root = realpathSync(mkdtempSync(join(tmpdir(), "vitnode-generate-compile-")));
  linkWorkspaceModules(join(root, "node_modules"));
  const { pluginPackageExports, pluginRouteScaffold } = (await import(
    pathToFileURL(
      join(CREATOR_ROOT, "src", "plugin", "create", "route-templates.ts"),
    ).href
  )) as {
    pluginPackageExports: () => Record<string, unknown>;
    pluginRouteScaffold: (name: string) => Record<string, string>;
  };
  cpSync(join(CREATOR_ROOT, "copy-of-vitnode-plugin", "root"), root, {
    recursive: true,
  });
  for (const [file, content] of Object.entries(
    pluginRouteScaffold("@acme/notes"),
  )) {
    write(file, content);
  }
  write(
    "package.json",
    JSON.stringify({
      dependencies: {
        "@vitnode/api": "workspace:*",
        "@vitnode/core": "workspace:*",
      },
      exports: pluginPackageExports(),
      name: "@acme/notes",
      type: "module",
      version: "0.1.0",
    }),
  );
  writePluginManifest(root);
  writePluginApiRegistry(root);

  await generate("module", "notes");
  await generate("route", "notes/show", "--path", "/{noteId}");
  await generate(
    "route",
    "notes/archive",
    "--method",
    "post",
    "--path",
    "/{noteId}/archive",
    "--id-type",
    "number",
  );
  await generate("service", "notes");
  await generate(
    "resource",
    "tasks",
    "--kind",
    "api",
    "--fields",
    "title:string,done?:boolean,rank:int",
  );
  await generate(
    "resource",
    "notes",
    "--kind",
    "api",
    "--admin",
    "--id-type",
    "number",
    "--permission-module",
    "notes",
    "--declare-permission",
    "--parents",
  );
  await generate(
    "route",
    "admin/notes/publish",
    "--method",
    "post",
    "--path",
    "/{id}/publish",
    "--permission",
    "notes.can_publish",
    "--declare-permission",
  );
  await generate(
    "resource",
    "articles",
    "--kind",
    "content",
    "--fields",
    "title:text,body:richText,pinned?:boolean",
  );
  write(
    "workflows.yaml",
    "name: notes\nworkflows: { visits: bookings, library: courses, desk: support }\n",
  );
  await generate("--from", "workflows.yaml");
  await generate(
    "resource",
    "listings",
    "--kind",
    "content",
    "--fields",
    "title:text,price:number,description:richText,images?:file[]",
    "--ownership",
    "--approval",
    "--search",
    "title",
    "--sort",
    "price",
    "--comments",
    "--reactions",
    "--pages",
    "crud",
  );
  await generate(
    "resource",
    "reviews",
    "--kind",
    "content",
    "--fields",
    "subject:text,slug:slug,summary?:textarea",
    "--id-type",
    "uuid",
    "--public-api",
    "--search",
    "subject",
  );
  await generate(
    "resource",
    "posts",
    "--kind",
    "content",
    "--fields",
    "title:text,body:richText",
    "--pages",
    "feed",
  );
  write("src/fetcher-calls.ts", FETCHER_CALLS);
  write("src/permission-refs.ts", PERMISSION_REFS);

  jiti = createJiti(import.meta.url, {
    alias: { "@/": `${join(root, "src")}/` },
    interopDefault: false,
    moduleCache: false,
  });
  ({ listingsContentType: listings } = await jiti.import<{
    listingsContentType: AnyContentTypeDefinition;
  }>(join(root, "src/content/listings.ts")));
  ({ listingsCommentsContentType: comments } = await jiti.import<{
    listingsCommentsContentType: AnyContentTypeDefinition;
  }>(join(root, "src/content/listings-comments.ts")));
  ({ tasksModule } = await jiti.import<{ tasksModule: TasksModule }>(
    join(root, "src/api/modules/tasks/tasks.module.ts"),
  ));
  ({ deskModule } = await jiti.import<{ deskModule: TasksModule }>(
    join(root, "src/api/modules/desk/desk.module.ts"),
  ));
}, 120_000);

afterAll(() => {
  if (root !== undefined) rmSync(root, { force: true, recursive: true });
});

describe("a plugin grown by vitnode generate", () => {
  it("starts the API with the generated plugin and its public URL definitions", async () => {
    const { notesApiPlugin } = await jiti.import<{
      notesApiPlugin: () => BuildPluginApiReturn;
    }>(join(root, "src/config.api.ts"));
    const plugin = notesApiPlugin();
    const file = join(root, "src/content.ts");
    const contentModules = existsSync(file)
      ? { [plugin.pluginId]: await jiti.import(file) }
      : {};
    const app = new OpenAPIHono().basePath("/api");
    VitNodeAPI({
      app,
      vitNodeApiConfig: buildApiConfig({
        contentModules,
        dbProvider: createMemoryDb().db as never,
        metadata: { title: "Generated plugin" },
        plugins: [plugin],
      }),
    });
    // Reportable types add hiding through the moderation registry.
    expect(plugin.permissionStaff?.moderator?.posts).toContainEqual({
      dependsOn: ["can_view_hidden"],
      permission: "can_hide",
    });
    const paths = app.routes.map(route => route.path);
    for (const resource of ["listings", "reviews", "posts", "posts-comments"]) {
      expect(paths).toContain(`/api/@acme/notes/content/${resource}`);
    }
  }, 30_000);

  it("creates a member feed with moderated posts and threaded replies", async () => {
    const { postsContentType: posts } = await jiti.import<{
      postsContentType: AnyContentTypeDefinition;
    }>(join(root, "src/content/posts.ts"));

    expect(posts.publicApi.listFields).toContain("body");
    expect(posts.publicApi.people).toEqual(["author"]);
    expect(posts.publicWrite.ownerField).toBe("author");
    expect(posts.reactions.enabled).toBe(true);
    expect(posts.reports.enabled).toBe(true);
    expect(posts.publicWrite.create.fields).toEqual(["title", "body"]);
    expect(posts.visibility.enabled).toBe(true);
  });

  it("scopes review to the same sections for listings and their comments", () => {
    for (const definition of [listings, comments]) {
      expect(contentModeratorPermissionEntries(definition)).toContainEqual({
        permission: "can_approve",
        scope: "notes.listings-sections",
      });
      expect(definition.publicWrite.ownerField).toBe("author");
      expect(definition.publicWrite.update.own).toBe(true);
    }
    expect(listings.publicApi.fields).not.toContain("images");
    expect(listings.publicApi.searchableFields).toEqual(["title"]);
    expect(listings.publicApi.listFields).not.toContain("description");
    expect(listings.publicWrite.create.fields).toEqual([
      "title",
      "price",
      "description",
      "section",
    ]);
    const update = listings.schemas.publicWrite.update;
    expect(update.safeParse({ price: 10 }).success).toBe(true);
    for (const key of ["author", "status", "images", "section", "slug"]) {
      expect(update.safeParse({ price: 10, [key]: 1 }).success).toBe(false);
    }
  });

  it("type checks, typed staff permission refs and fetcher calls included", () => {
    const result = spawnSync(
      join(API_ROOT, "node_modules", ".bin", "tsc"),
      [
        "--noEmit",
        "-p",
        "tsconfig.build.json",
        "--declaration",
        "false",
        "--declarationMap",
        "false",
        "--emitDeclarationOnly",
        "false",
      ],
      { cwd: root, encoding: "utf8" },
    );

    expect({ output: result.stdout, status: result.status }).toEqual({
      output: "",
      status: 0,
    });
  }, 120_000);

  it.each([
    ["get", "/"],
    ["get", "/1"],
    ["post", "/"],
    ["patch", "/1"],
    ["delete", "/1"],
  ])(
    "answers %s %s of a generated resource with 501 until implemented",
    async (method, path) => {
      const response = await tasksModule.hono.request(path, {
        body:
          method === "post" || method === "patch"
            ? JSON.stringify({ rank: 1, title: "Write tests" })
            : undefined,
        headers: { "content-type": "application/json" },
        method: method.toUpperCase(),
      });

      expect(response.status).toBe(501);
      await expect(response.json()).resolves.toEqual({
        error: "not_implemented",
        message: expect.stringContaining("is not implemented yet") as string,
      });
    },
  );

  it.each(["GET", "POST"])(
    "rejects guest %s on a membership workflow",
    async method => {
      const response = await deskModule.hono.request("/", {
        body:
          method === "POST"
            ? JSON.stringify({ op: "add", title: "Test" })
            : undefined,
        headers: { "content-type": "application/json" },
        method,
      });
      expect(response.status).toBe(401);
      expect(response.headers.get("cache-control")).toContain("no-store");
    },
  );
});
