# Foundations

[Core theme](../../packages/vitnode/src/theme.css) · [Live examples](../../apps/web/content/docs/ui/index.mdx)

Import `@vitnode/core/styles/theme.css` after Tailwind in the host stylesheet. Keep app-specific overrides in that stylesheet. A plugin uses the host’s semantic utilities and inherits its fonts. The same markup must work on a light page and under `.dark`.

## Color

| When | Use | Why |
| --- | --- | --- |
| Page | `bg-background text-foreground` | Already set on the body. Leave ordinary sections transparent. |
| Field or card | `bg-card text-card-foreground` | A solid surface separates content from the canvas. |
| Menu or dialog | `bg-popover text-popover-foreground` | The highest surface stays distinct from a card in dark mode. |
| Supporting detail | `text-muted-foreground` | Keep labels and required instructions at full contrast. |
| Recessed track or group | `bg-muted` with `text-foreground` for values or `text-muted-foreground` for hints | Use a flat fill inside a panel to avoid nested cards. |
| Neutral action | `bg-secondary text-secondary-foreground` | Use the component’s `secondary` variant when available. |
| Highlighted option | `bg-accent text-accent-foreground` | A neutral hover keeps blue available for selection. |
| Main action | `bg-primary text-primary-foreground` | Use the default Button. Keep both brand tokens intact in both modes. |
| Boundary | `border` for dividers and `border-input` for field edges | The host sets the default border color. Use `ring` for focus. |

Use `chart-1` through `chart-5` for data series. Keep `sidebar-*` inside the sidebar and docs section colors inside the docs site. Never use the brand ramp, palette classes or literal colors in product UI.

### Status

Prefer Badge, Alert or Button variants. For a custom status surface, use the matching fill and text together. The theme sets the tint to 10% in light mode and 20% in dark mode. Adding another opacity modifier weakens it.

| Meaning | Variant | Utilities |
| --- | --- | --- |
| Complete or active | `success` | `bg-success-soft text-success` |
| Attention or approaching a limit | `warning` | `bg-warn-soft text-warn` |
| Failed or destructive | `destructive` | `bg-destructive-soft text-destructive` |

There is no `warning` color or `info` color. Alert handles `info` with primary. Inside core, use [FEEDBACK_TONE_TEXT](../../packages/vitnode/src/components/ui/feedback-tone.ts) for small status labels. It mixes in foreground for contrast. Include a label or icon so color never carries the meaning alone.

## Type

Inherit the host sans face. VitNode uses Geist, with Inter in the web AdminCP. Use `font-mono` for code, keys and identifiers. Keep the built-in tracking for each size.

| Role | Style |
| --- | --- |
| Page title | `PageTitle` with `h1` or `h2`. It owns responsive sizing and weight. |
| Section title | `text-base font-semibold text-balance` |
| Field label or action | `text-sm font-medium` |
| UI prose | `text-sm leading-relaxed text-pretty` (14px minimum) |
| Long reading | `text-base leading-relaxed text-pretty max-w-prose` |
| Key, timestamp or badge | `text-xs` (12px minimum) |

Use `tabular-nums` to align numeric columns. Live values use `SlidingNumber` with an `Intl.NumberFormat` for grouping, currency or units. Translate UI strings with `useTranslations`. Allow wrapping before truncating a label. For truncation, put `min-w-0` on the flex parent and `truncate` on the text.

## Spacing and controls

Tailwind’s unit stays at 0.25rem. Use half steps to place detail on a 2px grid. Put padding on the shell and gaps on the flex or grid inside it.

| Gap | At 16px root | Relationship |
| --- | --- | --- |
| `gap-0.5` | 2px | A value and its unit |
| `gap-1` | 4px | Title and hint, icon in a chip |
| `gap-1.5` | 6px | Icon and label in a button or row |
| `gap-2` | 8px | Adjacent controls, label and input |
| `gap-3` | 12px | Groups in a panel, also use `px-3` for row insets |
| `gap-4` | 16px | Form fields and grids, also use `p-4` for panel insets |
| `gap-6` | 24px | Sections of a page or dialog |

Align controls by size. A compact row uses 32px (`h-8`), a text input uses 36px (`h-9`), a standard picker or Button uses 40px (`h-10`), and a large action uses 48px (`h-12`). Reserve the 24px `xs` Button for embedded actions. Use the size prop where available. Keep touch targets at least 44px without overlap and editable text at 16px on coarse pointers.

## Corners and shadows

| Role | Radius | Elevation |
| --- | --- | --- |
| Small parts, menu rows, keys | `rounded-sm` | Flat |
| Controls | `rounded-md` | `shadow-xs` for fields, `shadow-raised` on the default Button and `shadow-segment` on active segments |
| Cards and outer frames | `rounded-xl` | `shadow-xs` with a single edge |
| Menus and floating panels | `rounded-lg` for menus, `rounded-xl` for popovers and sheets | `shadow-lg` on menus and popovers, `shadow-xl` on modal dialogs |

VitNode uses a 0.75rem base radius (12px at the default root size). Small parts use 60%, controls 80%, menus 100% and cards 140%. Standard dialogs use `rounded-md`. A framed dialog uses `rounded-xl` on `Card` and `rounded-lg` on `CardPanel`. For nested corners subtract the inset, including the border, from the outside radius.

Keep larger radii for oversized artwork and `rounded-full` for pills and circles. Existing `shadow-2xs` and `shadow-sm` follow `shadow-xs`. `shadow-md` follows `shadow-lg`. Keep the muted frame visible around card and dialog content and behind the footer. Flat lists need dividers only.

## Focus and layers

- Native focus uses `:focus-visible`, a 2px solid `--ring` outline and 2px offset. Use `focus-visible:-outline-offset-2` in a clipped scroller. Shared controls own their outlines. Text inputs, textareas and input groups use a continuous 2px edge during editing. Buttons inside a group retain their own focus indicator. Do not remove the only visible focus indicator.
- Keep ordinary content in document order. Use `isolate` and small local steps (`z-0`, `z-10`) for overlapping siblings. Keep sticky page controls below overlays.
- Use the existing Base UI portals for floating content. They manage focus and stacking at `z-50`. Use the shared [modal scrim](../../packages/vitnode/src/components/ui/modal-scrim.ts). Never raise page content above a dialog. Test Tab, Escape and focus return to the opener.

## Motion

Use `ease-fluid` for entry and feedback. Keep exits shorter, fade popups and dialogs out on `cubic-bezier(0.25, 0.46, 0.45, 0.94)` because `ease-fluid` hides them within two frames, and let an interrupted transition reverse from its current position. Use `ease-in-out` for reordering. Animate only the properties that change.

| Interaction | Enter | Exit |
| --- | --- | --- |
| Press or hover | ≤150ms | ≤150ms |
| Tooltip | 150ms | 100ms |
| Menu, popover or hover card | 200ms | 150ms |
| Dialog | 200ms | 150ms |
| Sheet or drawer | 300ms | 200ms |

Move a selection highlight between choices. Grow floating content from its trigger and return it the same way with `popupMotionClassName`, also on Escape. Fold a revealed section open and closed, retaining the content until it finishes closing. Skip movement on first paint and keyboard navigation. With reduced motion, keep at most a fade. The [route transition runtime](../../packages/vitnode/src/tanstack/view-transitions) owns navigation.

## Icons

Use named imports from `@phosphor-icons/react/ssr`. Decorative icons get `aria-hidden`. Use duotone for closed shapes. Leave open strokes such as Plus, X, Check, List and arrows regular because duotone fills the space behind them. Wrap a line icon in `lineIcon` at module scope when passing it to a component that forces duotone. Use `DynamicIcon` for names stored by the picker.

Use `size-3` for a small indicator, `size-3.5` in dense rows, `size-4` for standard actions and `size-5` for section icons. Let components size their own icons. Inherit the label color. Every icon-only action needs both an accessible name and a tooltip.
