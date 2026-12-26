---
name: icon-morphs
description: "Morph one stroke icon into another (menu to close, plus to minus, arrow to check) by moving each stroke's center, angle and length. Use for toggles, disclosure, send and copy buttons, and play controls."
---

# Icon morphs

Use a morph when one control has two or more states: open and closed, add and remove, send and stop, copy and copied. Unrelated icons should not morph into each other. A trash can that turns into a bell says nothing.

## Values

| Part | Default |
| --- | --- |
| Grid | 24 × 24, three strokes per icon |
| Spring | 320 ms, bounce 0.12 |
| Largest turn | 90° |
| Hidden stroke | Zero length, left out of the path |
| Reduced motion | The new icon appears at once |

## Build it

```html
<button aria-expanded="false" aria-label="Menu">
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true"><path/></svg>
</button>
<script type="module">
  import { iconMorph } from "./icon-morphs.js";
  const button = document.querySelector("button"), icon = iconMorph(button.querySelector("svg"), "menu");
  button.onclick = () => {
    const open = button.getAttribute("aria-expanded") !== "true";
    button.setAttribute("aria-expanded", open);
    icon.to(open ? "close" : "menu");
  };
</script>
```

[The runtime](scripts/icon-morphs.js) has menu, close, plus, minus, check, equal, pause, four arrows and two chevrons.

## Why strokes move as rods

Moving a line's two ends in straight lines pulls them through the middle: a horizontal line turning vertical is 30% shorter halfway. The runtime moves the center, turns the angle and changes the length on its own. The line keeps its weight all the way round.

## Add an icon

1. Draw it with one, two or three straight strokes on the 24 grid, using the same margins as your set.
2. Write the strokes in a sensible order. In `menu → close` the outer bars become the cross and the middle one shrinks away. Stroke 1 always turns into stroke 1.
3. Give an unused stroke zero length, placed where it should vanish. For a check that is the corner.
4. Look at the halfway frame with your most common neighbors. If strokes cross in an ugly way, swap their order.

Curved icons (a heart, a bell) don't fit three rods. Crossfade those with a small scale.

## Details that matter

- Change the label or `aria-expanded` with the click, before the motion.
- Keep the button's size fixed. Only the strokes move.
- Use the project's stroke width and caps, so the morph matches the static icons around it.

## Verify

- Click five times fast. The icon ends in the right state with no jump.
- Compare each resting shape with the static icon at 16, 20 and 24 px.
- Turn on reduced motion and check that the icon still changes.
- Run `node scripts/check-icon-morphs.mjs <path>`.
