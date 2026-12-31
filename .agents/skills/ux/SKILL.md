---
name: ux
description: Run a short VitNode UX pass on a named view. Use for explicit ux commands such as cut, group, reveal, focus, path and compare, or when asked for a compact UX pass on a generated screen.
---

# One pass on one task

Read the [UI rules](../../../AGENTS.md). Use `$ux <verb> <view or task>` in Codex, or give the same instruction in plain language. The verbs are instructions for this skill, not shell commands. Combine verbs in order. With no verb, identify the main task and choose the smallest relevant pass.

| Verb | Instruction | Stop when |
| --- | --- | --- |
| `cut` | Remove anything that repeats what the screen already says. | Every remaining element informs a decision, action or state. |
| `group` | Put controls used together next to each other. | Someone can change one policy without scanning unrelated settings. |
| `reveal` | Show a dependent control only when its answer matters. | Turning the parent off prevents stale values from taking effect. |
| `focus` | Give the main task the first usable space. | A reader can start without dismissing or scrolling past optional tools. |
| `path` | Walk the common path and remove one unnecessary detour if possible. | The user can act, recover and continue in context. |
| `compare` | Measure the same task on both versions. | Both paths are verified and the tradeoffs are documented. |

## Guardrails

- Start from one actor, a concrete outcome and a representative record. Inspect the surrounding workflow and current design system. Reuse an existing page pattern.
- Preserve capabilities, permission boundaries, validation, draft values and keyboard access. Keep irreversible effects, costs and audience visible before committing. Keep extra controls discoverable. Avoid hiding frequent actions to improve a count.
- Use a plain section before adding a card. Keep meaningful labels. Let spacing do the grouping. Prefer familiar language over explanatory copy.
- Work within the requested scope. For reviews and comparisons, leave product code unchanged. For deeper work, use [design](../vitnode-ux-design/SKILL.md), [simplification](../vitnode-ux-simplify/SKILL.md) or [review](../vitnode-ux-review/SKILL.md).

## Compare fairly

Freeze the brief, data, starting state and success criteria first. Compare working paths with the same viewport, zoom, locale and input. For framework comparisons add a control with the same composition and only the component library swapped.

Count deliberate activations, data entry and scrolling separately. Record visible controls, overflow and the final saved state. Check a secondary task for regressions. Capture the same moment at phone and desktop widths. Separate measured behavior from visual opinion. Say who authored the variants and whether generation was independent. A scripted run cannot establish user preference or time saved by people.

Examples include `$ux group reveal forum settings`, `$ux focus article editor`, `$ux path moderate one report` and `$ux compare the old and new queue`.
