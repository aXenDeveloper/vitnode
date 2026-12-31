---
name: vitnode-ux-review
description: Review a rendered VitNode interface independently before a PR or during a UX audit. Check task completion, layout, accessible interactions, drafts, data states and return paths on desktop and phone.
---

# Review the user journey

Read the [repository rules](../../../AGENTS.md) and [scenario matrix](../../../docs/ui/ux-review.mdx). Begin with the requested outcome. Keep an independent review read-only. Use disposable sample records and avoid real side effects.

## Reproduce the task

1. Choose the actor, permission level, entry point and expected visible result. Open the affected route with sample data. For review of a change, compare the same task and data at the base revision when available.
2. At desktop and phone widths, identify the most prominent action before opening menus. Complete the task, return and repeat it. Check the surrounding view for displaced content or duplicate controls.
3. Use the keyboard alone. Inspect labels, focus order, activation, escape, error focus and restored focus. Try touch input without hover. Check the focused field and save control with the keyboard open when a device is available.
4. Exercise relevant edge cases from the matrix. Include a realistic long Polish label, English, both themes, reduced motion and a short viewport when affected. Distinguish no records, no matches, temporary failure and lost access. Confirm stale protected information disappears.
5. Force a recoverable mistake. Check drafts, pending actions, retry, duplicate submission, confirmation consequences and the final record after reopening. Test disabled dependencies across save and reload.
6. Capture the changed states on both widths. Use the deeper checks in [finish work](../vitnode-finish-work/SKILL.md) for movement, narrow layouts and animation when in scope.

## Return actionable evidence

List blocking failures first, then recoverable friction and cosmetic issues. Give the route, role, viewport, steps, expected result, observed behavior and smallest useful correction. Include a capture or test reference where available.

During implementation, fix introduced issues and repeat the failing path. Separate browser observations from source inspection, CI and untested states. When rendering is blocked, name the prerequisite and leave visual verification open.
