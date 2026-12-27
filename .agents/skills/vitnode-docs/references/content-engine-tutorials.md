# Content Engine tutorials and recipes

Read this for the Content Engine learning path in `apps/demo/content/docs/content-engine` and for recipes built on it (lists, pages, forms, comments, reports, relations, approval). It adds to SKILL.md and does not replace it.

## Learning path

- Teach the baseline in this order: first content type → drafts and publishing → public API → content list → content page. Put embedded lists and optional extensions after the complete baseline. Keep the API reference separate.
- Continue one minimal example across consecutive lessons: the same plugin, type, fields, paths, query keys, and demo records. Prefer the existing newsroom article baseline. Don't force it into unrelated docs.
- Build only what the current lesson needs. Show basic list rendering before filters, and basic editing (with required authorization and version handling) before optional approval proposals. Keep comments, comment editing, and nested replies separate when each is independently useful.
- Make each recipe reachable from its real minimum prerequisites. Reporting needs public content and a page, not member article forms. Comments own their author and write configuration, so staff-written articles don't need public writing to receive comments.
- Explain generated backend behavior, core frontend helpers, and plugin-owned UI separately. Show the whole path to an observable outcome. For reporting, that means configuration, viewer permissions, the button, submission, ModCP, and opening the reported content, with a screenshot of each screen.
- An AdminCP-only guide (such as relations) must not require a public endpoint to finish.
- When changing an earlier lesson's example, review the lessons that depend on it.

## Document server state truthfully

- Verify publication and moderation state independently. A plain draft can have `approval: null`, and enabling draft creation does not submit content to moderators. Show the container policy and inherited relation configuration when approval depends on them.
- Check approval and publication state before choosing a success message or redirect. Only call a create public when it is published. Send drafts and pending creates to an author-facing destination. A pending edit leaves the earlier published values visible.
- Derive approval notices from the server's `approval.status` and `approval.kind`, and open pending edits on the proposed values when supported. Never infer moderator review from a draft status or a URL flag such as `submitted`.
- Keep required correctness in the basic example: authorization, field allowlists, ownership, error states, cache invalidation, and form defaults. Say whether concurrent writes use versions or last-write-wins, and don't promise conflict protection without enabling it.
- Report a demonstrated implementation/docs mismatch concretely. In a docs-only task, label any intentionally corrected example and track the implementation issue separately instead of expanding scope.

## Verify

- Walk independent recipes from their own prerequisites, deliberately skipping unrelated lessons: Content page → Reports, Content page → Comments, First content type → Relations.
- Check the applicable states: published, plain draft, pending create, pending edit, rejected, unauthorized, and missing. For writes, verify reloads, saved form defaults, and cache invalidation.
- Capture screenshots for the states the page describes, such as the pending notice or the ModCP report entry, not only the happy path.
