# DESIGN.md

Quiet, neutral UI: cool-grey surfaces, one blue `primary`, and color only for status. Components are shadcn on Base UI in `packages/vitnode/src/components/ui`; import them from `@vitnode/core/components/ui/<name>`. Plugins ship into any host app, so they never define their own colors.

This file and `docs/design/` say **when to use what**. Props, previews and scales live in the [UI docs](apps/web/content/docs/ui/index.mdx).

## Hard rules

1. Use semantic tokens only (`bg-card`, `text-muted-foreground`). Never use palette classes (`bg-yellow-500`), hex or `oklch()`, because they ignore the host theme and dark mode.
2. The warning token is `warn` (`bg-warn/10 text-warn`). `text-warning` generates nothing. The variant prop is spelled `warning`.
3. Status colors are tints (`/10`, `/20` in dark mode), never solid fills. They have no `-foreground` pair.
4. Use one solid (default) Button per view. Most buttons are `outline` or `ghost`.
5. Use a variant and never paint over one. Overriding `bg-*` on a Badge or Button is a bug.
6. Space with `gap-*`, never `space-*`, and stay on the Tailwind scale (no `p-[16px]`).
7. Text is 12px at minimum. UI text is `text-sm`, and paragraphs get `leading-relaxed`.
8. Action buttons get a Phosphor icon before the label. Use a named import from `@phosphor-icons/react/ssr` and set `aria-hidden` and `weight="duotone"` on the icon. Line-only icons (`Plus`, `X`, `Check`, `List`, carets, arrows) stay regular, because their duotone paints a box behind the lines. The exceptions are Cancel, dismiss, and the submit or confirm buttons that `AutoForm` and `ConfirmActionAlertDialog` render.
9. Every icon-only button gets a tooltip, always: wrap it in `TooltipWithContent` with the same text as its `aria-label`. That includes a lone button in a card corner, a row action and a trigger that opens a Sheet, Dialog or menu. The `aria-label` alone is not enough, because sighted mouse users never see it. Only the close buttons the components render themselves are exempt. See [buttons.md](docs/design/buttons.md#icon-only).
10. A button that stays on screen and switches state (Follow/Following, Pin/Unpin, Publish/Unpublish, Show/Hide) swaps its icon and label with `ActionSwapIcon` and `ActionSwapText` from `@vitnode/core/components/ui/action-swap`, never a bare ternary. Use `ActionSwapButton` for local toggles. See [buttons.md](docs/design/buttons.md#state-and-links).

## Index

| File                                         | Read when…                                                 |
| -------------------------------------------- | ---------------------------------------------------------- |
| [foundations.md](docs/design/foundations.md) | picking a color, surface, text style, radius or motion     |
| [buttons.md](docs/design/buttons.md)         | adding a button, icon button, link-as-button or toggle     |
| [feedback.md](docs/design/feedback.md)       | showing status, an empty, error or loading state, or toast |
| [overlays.md](docs/design/overlays.md)       | choosing Sheet, Dialog, page, Drawer, Popover or a menu    |
| [forms.md](docs/design/forms.md)             | building a form or choosing a select control               |
| [layout.md](docs/design/layout.md)           | laying out a page, choosing Card, Frame or Item, or tabs   |

## Known drift (do not copy)

- `tanstack/admin/dashboard/screen.tsx`: a Badge with `bg-yellow-500` over `variant="destructive"`. It should be `variant="warning"`.
- `components/ai/ai-field-assist.tsx` and `tiptap/toolbar/actions/quick-ask-action.tsx`: `text-amber-700`. It should be `text-warn`.
- `TabsList variant="line"` in `tanstack/admin/warnings/screen.tsx` and `plugins/forum/src/pages/topic-feed.tsx`. It should be the default pill with `TabsPanels`.
- `space-y-*` in `views/auth/**` and `views/admin/views/core/staff/edit/**`. It should be `flex flex-col gap-*`.
- `views/admin/views/core/system/files/actions/file-row-actions.tsx` (the delete action): a hand-made `animate-spin` icon instead of `isLoading`, no tooltip, and a toast with no description.
