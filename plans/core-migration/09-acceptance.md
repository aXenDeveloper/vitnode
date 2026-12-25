# 09 — Verify the public API from a consumer and report readiness

Read `AGENTS.md` and `plans/core-migration/README.md` first. Execute only job 09 in this session. Follow the shared verification and handoff rules.

**Dependencies** — Check all available stages, even after a blocked job.

## Goal

Run a fresh regression and acceptance session. Prove what a consumer of the built packages can actually do. Review every previous handoff against the source. Finish small in-scope corrections and produce a morning report even when earlier jobs were blocked.

## A. Regression coverage for 06–08

Use the repository's Vitest conventions and synthetic dependencies. Search for existing coverage first. Test behavior at the owning layer. Include these failure modes.

- The second write of a multi-item unit fails. Content, bindings, attribution, mapping and pending operations stay atomic. A retry succeeds once and a repeated submission creates no duplicates.
- A crash occurs after commit and before dispatch. The persisted work can be recovered for a previously mapped object without rewriting content or overwriting a subsequent edit.
- One rebuild succeeds and another fails. Replaying only unfinished work succeeds. Replaying an already completed action after a lost acknowledgement is safe. Stale claims recover without two workers both completing a newer generation.
- A previous search rebuild is running before the last batch commits. Deduplication must never claim completion of the later batch. All necessary work can eventually be observed as complete or explicitly unresolved. Confirm queue transaction propagation and failure reporting.
- Forum counts, freshness, private-file permissions and historical mentions behave correctly after recovery. Recounting twice never doubles points. Exercise uneven batch sizes, bounded retention, cancellation between commits and ordinary live behavior after the import.

## B. External consumer proof

Use a repository-style isolated consumer fixture or temporary local consumer outside the package source directories. Register build and child-process tests in the appropriate integration project. Use local built artifacts and public package exports without network publication, source aliases, generated-code edits or imports from another checkout. Avoid adding a dependency from API to Forum in production or test packaging. Locate the proof at the host or plugin boundary.

1. Compile the guide's standalone host scenario with real public types. Resolve registered topic and comment models, construct the server context, perform historical writes and close the scope. Verify module resolution and exports at runtime with fake services where practical.
2. Exercise a synthetic topic and guest reply with original dates, a private attachment owned by another user, a historical mention and an interrupted finalization. Verify a permitted reader, a denied reader and the first ordinary edit. A mock receipt alone does not establish a successful rebuild.
3. Verify that route input cannot enable the privileged path. Confirm web-facing exports do not pull server-only bootstrap or optional connectors into the client. Check the package build and normal HTTP startup path for regressions.
4. Record any gaps the memory database cannot establish, such as real database locking, durable queue crash recovery across processes, and storage adapter behavior. Do not run live services or describe simulations as production evidence.

## C. Checks and morning report

- Inspect the final diff and untracked files against the baseline. Verify no legacy-specific concepts, secrets, generated-file edits or unrelated formatting entered the implementation. Check the actual branch and do not stage or commit.
- Follow `AGENTS.md` and the shared instructions. Run the required build and regeneration commands based on changed surfaces, including `bun run build:plugins` for changed exports. Type-check affected packages and the consumer. Run the docs build or repository build as appropriate, `bun run knip` if exports or dependencies changed, safe lint and formatting checks, then the full `bun run test` once. Honor the dirty-worktree rule from the shared instructions. Record command-level results including blocked checks. Keep newly added regression coverage in this fresh session.
- Separately inspect the existing public capabilities for the next external pilot. Check supported bcrypt verification and scrypt upgrade, canonical email collisions, account holds, user and role sanctions, Steam identity uniqueness, per-container create versus reply rights, attribution and private uploads. Record which capabilities expose usable public server contracts and which still require host work. Do not expand this task into account, authentication or permission feature development.
- Write `plans/core-migration/RESULTS.md` with a one-paragraph verdict, per-job status, actual package subpaths and signatures, affected files, checks and failures, unsupported cases, remaining work by repository, and the smallest next external pilot. Separate **ready for a local consumer trial**, **blocked**, and **not verified**. Include a release handoff listing which packages must be built and released together and how the migrator should check installed exports. Do not publish, bump package versions, update the migrator or perform an import.
- Append the job 09 handoff to `progress.md` and stop. A blocked job must remain visible in the report even if the rest of the test suite passes.
