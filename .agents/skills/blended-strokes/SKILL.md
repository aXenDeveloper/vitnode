---
name: blended-strokes
description: "Build and review decorative borders, hairlines, card edges, image and avatar outlines, input edges, and design tokens in CSS, Tailwind, or Figma. Use a 0.5px outside stroke in translucent black on light surfaces or translucent white on dark surfaces so it blends into the elevation shadow."
---

# Blended strokes

Use a thin translucent stroke just outside the component. The surface keeps its interior dimensions and the shadow supplies depth.

## Default

| Property | Default |
| --- | --- |
| Width | 0.5 CSS px. Use 1 CSS px at 1× output to keep a dependable hairline when rasterized. |
| Light surface | Black at 10% opacity. Start within 8–12% and compare on the actual backdrop. |
| Dark surface | White at 10% opacity. Compare against the surface and its backdrop. |
| Alignment | Outside, following the component radius. The stroke consumes no layout space. |
| Paint order | Outside ring first in the shadow list, followed by the elevation shadows. |

An opaque gray sampled from a white mockup carries that white backdrop everywhere. Use a black or white alpha color so the edge takes on the backdrop and the nearby shadow. Keep the existing elevation tokens and remove any duplicate decorative border.

## CSS

Use [the starter CSS](scripts/blended-strokes.css) or map its tokens to the project. The ring is a zero-offset, zero-blur **outer** spread shadow.

```css
.card {
  --stroke-elevation: 0 2px 4px rgb(0 0 0 / .06), 0 12px 32px rgb(0 0 0 / .10);
  border: 0;
  border-radius: 16px;
  box-shadow:
    0 0 0 var(--stroke-width) var(--stroke-color),
    var(--stroke-elevation);
}
```

Apply the starter to the document root or to the themed parent. It sets the same tokens used by this example and includes the resolution fallback. On interactive variants, change `--stroke-elevation` instead of replacing the whole shadow stack. Use `outline: var(--stroke-width) solid var(--stroke-color)` with `outline-offset: 0` for an isolated edge when the browser draws the expected radius and the element has a separate focus treatment. Keep a shadow ring where matching a rounded or circular contour matters.

## Tailwind

Use the starter alongside Tailwind with `class="blended-stroke rounded-2xl bg-white dark:bg-neutral-900"`. Set elevation as `--stroke-elevation` in a custom component or utility. With an existing theme, point `--stroke-color` at its translucent light and dark values.

For a component tied to Tailwind's own elevation utilities, use the outer ring channel.

```html
<div class="rounded-2xl ring-[length:var(--stroke-width)] ring-[color:var(--stroke-color)] shadow-md">
  …
</div>
```

Use one decorative ring on a surface. Follow the project's Tailwind version and confirm the generated ring is outer and composes with the shadow. Keep focus treatment separate when the ring channel is already used.

## Figma

1. Select the frame, component, or image wrapper. Add a stroke at **0.5** and set alignment to **Outside**.
2. Set the stroke paint to **#000000, 10%** on light surfaces and **#FFFFFF, 10%** on dark surfaces. Apply the alpha to the paint only. Keep the layer and Effects at full opacity.
3. Use the component's existing drop-shadow Effects. Preview the edge over white, gray, and tinted surfaces. Leave room around the outside stroke when exporting or clipping the frame.
4. Check the intended 1× export. If pixel rounding erases the edge, use the 1px hairline variant for that output.

## Images, avatars, and inputs

- **Photos and avatars.** Put the ring on the outer wrapper. Clip image content in a separate inner element with the matching radius. Allow the ring to paint beyond the wrapper. Check rounded thumbnails, circles, and overlapping avatars. A deliberate separator that identifies overlapping people can use a dedicated separation token.
- **Inputs.** Put the outer stroke on the field or stable field wrapper. When replacing an inside border, preserve the field height, text baseline, and hit area with existing size tokens or adjusted padding. Provide enough contrast to identify the editable region wherever its boundary is required.
- **Focus and states.** Give keyboard focus its own visible outside outline, typically 2px with 2–3px offset and a verified contrast color. Preserve error, selection, required input boundaries, and other meaningful indicators at the contrast they need. Use the decorative stroke alongside those indicators. Keep a system-color outline in forced colors, where box shadows may be suppressed.
- **Dark mode.** Swap the decorative pigment to translucent white. Keep the elevation appropriate to the dark backdrop, and compare adjacent dark surfaces where the shadow is subtle.

## Review a codebase

1. Inventory decorative borders on surfaces and figure out which styles already carry elevation. Scope changes to shared tokens or component variants. Preserve semantic strokes in icons, illustrations, charts, and interaction states.
2. Remove inside borders from the chosen surfaces and move the transparent edge to the outside. Keep geometry stable and confirm an ancestor does not clip it.
3. Run `node scripts/check-blended-strokes.mjs <path>` for review candidates. It finds literal CSS border declarations, common Tailwind border classes, hard-coded shadow rings, and negative outline offsets. Check computed styles for aliases, dynamic class names, and design-token values.
4. Compare like-for-like screenshots at 1× and 2×, across light and dark backgrounds and at rounded corners. Confirm the edge stays flush with the drop shadow, the component does not reflow, and keyboard focus stays obvious. Test forced colors when available.
