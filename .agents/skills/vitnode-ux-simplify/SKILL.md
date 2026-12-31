---
name: vitnode-ux-simplify
description: Simplify an existing VitNode user journey or a just-built screen. Use when settings grow into a flat list, competing actions or cards obscure the task, or repeated steps slow down staff.
---

# Simplify a complete workflow

Start with [the UX rules](../../../AGENTS.md) and the original goal. In an audit, report findings only. For an implementation, stay within the requested workflow.

## Compare the paths

1. Open the whole screen with representative records and permissions. Include adjacent plugin controls. Note the path from entry through the common action and back. Count decisions, repeated entries and detours when observable.
2. For each visible element, ask what decision, action, state or recovery it supports. Remove repeated headings, decorative metrics, redundant badges, nested containers and copy that only restates the label. Preserve accessible names.
3. Move secondary actions beside the affected item. Keep frequent actions directly reachable. Separate destructive actions. Consider inline edit, batch actions or undo where the product already supports them.
4. Reorder [settings](../../../docs/ui/settings-patterns.mdx) by task and dependency. Compare related choices together. Expose relevant details on demand. A long menu of unrelated options usually needs grouping. A list of comparable downloads may already be the simplest solution.
5. Check every removed or moved control against current permissions, saved values, keyboard order, translations and direct links. Avoid hiding required input, warnings, costs or validation errors. Avoid changing defaults, persisted behavior or authorization to make the view look simpler.

## Verify the result

Repeat the same journey on phone and desktop. Try a mistake and recover. Confirm the change reduces effort without making a common action harder to find. Restore the original pattern if the tradeoff fails.

Summarize what moved or disappeared, what stayed visible and how the task changed. Report counts only when measured. Hand the result to [UX review](../vitnode-ux-review/SKILL.md).
