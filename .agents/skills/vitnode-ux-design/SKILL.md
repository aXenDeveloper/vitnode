---
name: vitnode-ux-design
description: Plan a VitNode screen or workflow before writing UI code. Use for new plugin pages, AdminCP or ModCP changes, settings, forms, navigation and major redesigns.
---

# Design the task

Read the [repository rules](../../../AGENTS.md) and [Page patterns](../../../docs/ui/ux-principles.mdx). Keep the design note brief and local to the task. Avoid adding planning files to the product.

## Trace the journey

1. Name the role and starting point, the decision or action, the information it requires and the visible end state. Include how the person returns or repeats it.
2. Open the route, permissions and the complete affected view. Inspect two comparable screens if available. Identify the existing shared layout, controls and interaction to reuse. Verify exports in this checkout. A component in another PR may be unavailable.
3. Classify each action or field as essential now, needed after a choice, or occasional. Place dependencies beside their trigger. Keep costs, visibility consequences, destructive effects and required inputs visible when they matter.
4. Choose a [layout](../../../docs/ui/layout-patterns.mdx) and [controls](../../../docs/ui/component-selection.mdx). Reuse a familiar pattern directly. For complex new work, weigh three layouts using the same sample records, narrow width, action count, recovery path and available space. Follow the repository's rules for visual proposals.

## Specify the states before building

- For [settings](../../../docs/ui/settings-patterns.mdx), test where another plugin's next field would go. Group by administrator intent. A short set of independent controls can stay in a list.
- For [forms](../../../docs/ui/form-patterns.mdx), define defaults, save scope, active validation and the submitted value for each conditional field. Check what happens when a parent is switched off and back on.
- For [navigation](../../../docs/ui/interaction-patterns.mdx), decide which state survives Back, refresh and direct links. Cover slow, empty, filtered, failed and restricted states that apply.
- Check keyboard order and the phone layout before arranging desktop columns.

For example, adding a forum inactivity interval belongs to moderation. Put the interval below its switch. Preserve a safe draft when toggled. Verify a disabled rule cannot close topics after saving.

Implement the chosen approach within scope. Run [the simplification pass](../vitnode-ux-simplify/SKILL.md) on the assembled view.
