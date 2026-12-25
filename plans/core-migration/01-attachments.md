# 01 — Align attachment access and metadata

Read `AGENTS.md` and `plans/core-migration/README.md` first. Execute only job 01 in this session. Follow the shared verification and handoff rules.

**Dependencies** — None.

## Goal

A document and its download route must agree about the same stored file and reader. A guest should never learn a restricted attachment's filename, size, URL or media preview by reading a post.

## Implementation

1. Trace `packages/api/src/content/access/server/{files,download-route,file-protection}.ts`, the descriptor and document helpers in `content/server/{files,file-documents,file-bindings}.ts`, and the existing access tests. At planning time, descriptors use a stored MIME fact, rich-text nodes branch on inline node type, and the download route uses stored MIME. Verify each path.
2. Share a small permission decision based on the stored MIME type. Keep record read permission mandatory. Images may be seen by eligible readers. Other types, including audio and video, require attachment download permission too. An absent or unknown MIME must never receive the image exemption. Never let a document's node type or supplied MIME elevate access.
3. Preserve existing record, parent, language, visibility, private-store and binding checks. Keep intentional differences between missing and forbidden responses. Avoid revealing whether a hidden record exists. Do not broaden public storage access. Account for missing database rows, stale file IDs, nested documents, public image variants, and records carrying a mixture of allowed and denied files. Preserve legitimate external embeds without a managed file reference.
4. Redact denied managed nodes consistently, including alternate URL and preview metadata. Keep the existing restricted representation where possible. Derive a permitted private URL from the record and confirmed target file. Never copy a historical or private storage URL into an imported document. Preserve batched reads and input ordering.
5. Check whether the existing public server exports already provide safe attachment attributes. If needed, expose a minimal typed way to construct the rich-text attachment from verified target metadata in a caller transaction. Include target file ID, safe display name, stored MIME and byte size. Avoid conflating a descriptor's `id` with the editor node's `fileId`. Inspect the renderer contract. Record the exact recipe for job 08.

## Acceptance

Run existing relevant checks in `file-protection.test.ts`, `files.test.ts` and `download-route.test.ts`. Record the behavior for a real image, an audio or video node, a PDF presented as an image, a missing file, and a private file uploaded by another member. Include any cases that still need job 05 coverage. A failed binding must never leave a usable private link in the import flow.
