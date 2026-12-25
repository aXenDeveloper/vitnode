# 08 — Document a complete, recoverable import

Read `AGENTS.md` and `plans/core-migration/README.md` first. Execute only job 08 in this session. Follow the shared verification and handoff rules.

**Dependencies** — Verified contracts from 01–07.

## Goal

Give an external developer one coherent, executable example of a safe historical write and recovery. Update the existing guides in English. Use the repository's `vitnode-docs` skill and its validation workflow. Read the actual exported contracts and previous handoffs before writing examples. Only document capabilities present in this checkout.

## Implementation

1. Start with `apps/web/content/docs/content-engine/historical-content.mdx` and `historical-content-api.mdx`. Cross-check the protected attachments, queue and Content Engine guides. Keep useful existing guidance about feature opt-ins, attribution conflicts, anonymous authors, revocation and storage. Prefer a short task guide and a focused reference. Use the established docs format and related links.
2. Show how a standalone host supplies its configuration, manages resource ownership, resolves Forum models, scopes the actor and joins a transaction. Keep a queue-task example only where it accurately reflects the new contracts. Keep source-specific mapping in the example host. Demonstrate historical timestamps, a genuine guest and the safe file metadata recipe from 01. Use local synthetic names and public package imports.
3. Correct two traps in the existing guide. The attachment example currently uses only a file ID. Show the real target ID, display name, stored MIME and size, with a record-scoped URL supplied by VitNode. Do not silently leave a bad reference when binding fails. The current example also keeps outcomes only in memory. Persist pending work alongside the mapping and content so a retry finding an existing record can finish the job.
4. Include a small failure table covering rollback, crash after commit, partial completion, a deduplicated operation, and a crash after successful work but before acknowledgement. Show how to recover without duplicate content, replayed notifications or resurrected author names. Explain when the caller can declare a generation complete. Distinguish database effects from files already present in external storage.
5. Explain the limits of the chosen mechanism. Include supported content workflows, exported types, error handling, privacy constraints, and which work a plugin or external caller must implement. Record unsupported cases explicitly. Keep the example consistent with the queue implementation and its actual guarantees. Do not promise production readiness or use a package version that has not been released.

## Acceptance

Check the guide's call sequence against the built declarations and validate links and MDX with repository tooling. Coordinate the production build with job 09 to avoid duplicate work. Supply the minimal typed call sequence for job 09 to verify from outside package internals. If a contract remains blocked, repair independent inaccuracies now and identify sections that cannot yet be completed.
