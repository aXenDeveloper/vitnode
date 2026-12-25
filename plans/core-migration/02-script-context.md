# 02 — Run server services from a standalone script

Read `AGENTS.md` and `plans/core-migration/README.md` first. Execute only job 02 in this session. Follow the shared verification and handoff rules.

**Dependencies** — None.

## Goal

A Bun or Node process using a host's API configuration can access registered server services and release resources even when work throws. It must not need a listening HTTP application, signed-in member, fake administrator or request cookie.

## Implementation

1. Trace `packages/api/src/config.ts`, `middlewares/global.middleware.ts`, `lib/postgres-database.ts`, plugin configuration, existing queue or cron contexts and `apps/api/src/vitnode.api.config.ts`. Identify which registries and factories are shared, which resources are process-owned, and which are request-only. Check the real public package export and build setup.
2. Extract only the reusable bootstrap needed for standalone work. Reuse validation and registration of plugins, models, content types, containers, relations, storage, cache, queue dispatch, logging and required policy services. Preserve HTTP initialization order, optional-provider behavior, lazy imports and startup checks. Avoid duplicating hundreds of middleware lines or calling HTTP routes internally.
3. Provide a narrow typed server entry, for example a callback-scoped `withServerContext(config, work)`. Accept host configuration explicitly. Do not import a host app into the package. Make the real transaction and registered model APIs usable in the callback. Ensure server-only imports stay out of browser-facing barrels. Keep dependency direction one-way. Do not export a global mutable context or forge a full request with unchecked casts.
4. Give privileged work an explicit system actor only at the supported write boundary. No implicit root role, fabricated session, authentication bypass, queue consumer, automatic cron, socket bridge, listener, or background processing. Reject request-only operations clearly. Check the actual side effects of plugin setup and optional connectors.
5. Define resource ownership. Dispose newly opened resources exactly once in reverse acquisition order on success, callback failure and partial startup. Leave injected clients and host-owned shared resources usable. Preserve the original error when cleanup also fails. Cover repeated calls, a missing Redis configuration, both supported database drivers at their provider boundary, and two independent contexts. Avoid hanging processes.

## Acceptance

Show how a separate consumer imports the built public entry, resolves the Forum topic and comment models, opens a caller transaction and returns a typed result. Use synthetic providers and no real services. Verify HTTP startup imports have not gained script dependencies. Record the actual import paths, service limitations, cleanup behavior and unresolved lifecycle cases for jobs 05 and 09.
