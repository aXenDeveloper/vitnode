import { describe, expect, it } from "vitest";

import type { PluginRoute } from "./routing";

import { routes } from "./routes";
import { compilePluginRouteTrees, routeMatchKey } from "./routing";

const compiled = compilePluginRouteTrees([
  { pluginId: "@vitnode/core", routes },
]);
const manifest = compiled.manifest;

const pathsIn = (area: PluginRoute["area"]) =>
  manifest.filter(route => route.area === area).map(route => route.path);

/**
 * Core's route tree, held to the promises its hand-built route modules used to
 * make in three separate directories.
 *
 * Asserted against the *compiled manifest* rather than the file's text, which is
 * what the directory this replaced could not do: a grep for `path:` can tell you
 * a string appears, and this can tell you which URLs are actually claimed, by
 * which shell, behind which guard.
 */
describe("core's route tree", () => {
  it("compiles", () => {
    expect(manifest.length).toBeGreaterThan(20);
  });

  /**
   * The check the old `admin-routes.test.ts` made by reading source text: every
   * AdminCP screen spells its full public URL, so a reader can take the URL from
   * the address bar and grep their way to the route that answers it.
   */
  it("spells every admin route's full path", () => {
    for (const path of pathsIn("admin")) {
      expect(path.startsWith("/admin/")).toBe(true);
    }
  });

  /**
   * `/admin/core` is the AdminCP's landing page and belongs to the application -
   * the one admin URL core deliberately does not claim, so an app decides what
   * its own dashboard says.
   */
  it("leaves /admin/core to the application", () => {
    expect(pathsIn("admin")).not.toContain("/admin/core");
  });

  /**
   * The AdminCP's sign-in page is the one core screen outside every shell: it is
   * where somebody lands *because* they have no admin session, so it cannot
   * render inside the shell that requires one.
   */
  it("puts only the AdminCP sign-in, the Terms acceptance and the two-factor setup screens outside every shell", () => {
    // These screens are chrome-free on purpose: the account can only do what
    // is asked of it, or sign out there.
    expect(pathsIn("blank").toSorted()).toEqual([
      "/admin",
      "/admin/two-factor",
      "/terms/accept",
      "/two-factor/setup",
    ]);
    expect(manifest.find(route => route.path === "/admin")?.requires).toBe(
      "admin-guest",
    );
  });

  it("claims each URL exactly once", () => {
    const keys = manifest.map(
      route => `${route.kind} ${routeMatchKey(route.segments)}`,
    );

    expect(new Set(keys).size).toBe(keys.length);
  });

  it("declares only the Content Engine's catch-alls", () => {
    const splats = manifest.filter(route =>
      route.segments.some(segment => segment.kind === "splat"),
    );

    expect(splats.map(route => route.path).sort()).toEqual([
      "/admin/:section/*",
    ]);
  });

  /**
   * No admin route declares `requires`: the AdminCP has its own session, and a
   * route in that area already renders behind the shell's guard. Per-screen
   * staff permissions are checked in each loader instead, where the tuple lives.
   */
  it("leaves the admin area's session to the AdminCP shell", () => {
    for (const route of manifest) {
      if (route.area === "admin") expect(route.requires).toBeNull();
    }
  });

  /**
   * A route whose page reads `search` has to declare one: with neither a
   * declared `search` nor a `parseSearch` on the module, the runtime hands the
   * loader `{}` and every paginated, sorted or filtered URL quietly loads the
   * default view.
   *
   * The Content Engine's splat is the one that cannot normalise in `search` -
   * the query string arrives without the path params, so nothing there knows
   * which content type the URL is for - and it is exactly the route where
   * forgetting to carry it through costs the most.
   */
  it("carries the query string through on every route that reads it", () => {
    const declared = new Set(compiled.searchValidators.keys());

    expect(declared).toContain("@vitnode/core:page#/admin/:section/*");

    for (const path of [
      "/admin/core/ai",
      "/admin/core/debug/ai",
      "/admin/core/debug/cron",
      "/admin/core/debug/logs",
      "/admin/core/debug/queue",
      "/admin/core/debug/search",
      "/admin/core/system/files",
      "/admin/core/users",
      "/admin/core/users/roles",
      "/files",
      "/login",
      "/search",
    ]) {
      expect(declared).toContain(`@vitnode/core:page#${path}`);
    }
  });
});
