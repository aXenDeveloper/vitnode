# Buttons

Reference: [button](../../apps/web/content/docs/ui/button.mdx) · [button-group](../../apps/web/content/docs/ui/button-group.mdx) · [toggle](../../apps/web/content/docs/ui/toggle.mdx) · [toggle-group](../../apps/web/content/docs/ui/toggle-group.mdx)

## Variant

Variants: `default`, `outline`, `ghost`, `destructive`, `secondary`, `success`, `warning`, `link`. Nothing else exists.

```
Destructive or hard to undo?        → destructive (a red tint), inside ConfirmActionAlertDialog
The screen's single primary action? → default (omit the prop). One per view.
In a row, toolbar or corner, or icon-only? → ghost
Default                             → outline
```

Ask the safety question first: a "Delete account" button is `destructive` even when it's the page's main action, and so is an icon-only row delete (`destructive icon-sm`). Cancel buttons come from the components (`ghost` in `AutoFormSheetFooter`, `outline` in `AlertDialogCancel`), so never hand-make one. Use `secondary` rarely. Use `success` or `warning` only when the action means that state ("Approve"). Use `link` only for a button inside a sentence; navigation is a `Link`.

```tsx
import { PlusIcon } from "@phosphor-icons/react/ssr";

// Correct: views/admin/views/containers/container-manager.tsx
<Button onClick={openCreate}>
  <PlusIcon aria-hidden weight="duotone" />
  {t("create.title", { name: labels.singular })}
</Button>

// Incorrect: "danger" doesn't exist, and the override fights the destructive tint
<Button className="bg-red-600 text-white" variant="danger">Delete</Button>
```

## Size

```
Icon-only  → icon-sm in rows and toolbars · icon-xs in chips and inputs · icon in headers
Text       → sm in a Card, Frame, Empty, Item or toolbar · xs in badge-height rows
             · lg for the main call to action on an auth or error page · default otherwise
```

Icon sizes already get a 44px touch target on coarse pointers.

## Icon-only

The type requires `aria-label`. Always wrap the button in `TooltipWithContent` with the same text, with no exceptions for a single button or an obvious icon: an eye can mean "preview", "show" or "details", and only the tooltip tells a mouse user which. Use `TooltipGroup` when 3 or more icon buttons sit side by side. If the button also opens a confirm, see [overlays.md](overlays.md#dialog-and-confirm).

```tsx
import { ClosedCaptioningIcon, EyeIcon, PencilIcon } from "@phosphor-icons/react/ssr";

// Correct: views/admin/views/core/system/files/actions/file-row-actions.tsx
<TooltipWithContent text={t("open")}>
  <SheetTrigger render={<Button aria-label={t("open")} size="icon-sm" variant="ghost" />}>
    <ClosedCaptioningIcon aria-hidden weight="duotone" />
  </SheetTrigger>
</TooltipWithContent>

// Incorrect: a raw <button> has no label, tooltip, focus ring or touch target
<button className="p-1 hover:bg-gray-100" onClick={onEdit}>
  <PencilIcon aria-hidden weight="duotone" />
</button>

// Incorrect: labelled for screen readers, but a mouse user gets no hint
<Button aria-label={t("view_version", { version })} size="icon-sm" variant="ghost">
  <EyeIcon aria-hidden weight="duotone" />
</Button>
```

## State and links

- A button that stays on screen and switches state (Follow → Following, Pin → Unpin, Show → Hide) wraps its icon in `ActionSwapIcon` and its label in `ActionSwapText`, both keyed by a `value` that names the state. A bare `{on ? <A /> : <B />}` makes the button jump. `ActionSwapButton` is for local toggles that cycle through `items`. Skip it for buttons that close or leave the screen, for a chevron that only rotates (swap just the label), and for `CopyButton`, which swaps on its own. See [action-swap](../../apps/web/content/docs/ui/action-swap.mdx).
- `isLoading` disables the button and shows a spinner. Never put a `<Spinner>` inside a Button yourself. AutoForm and ConfirmAction set it already.
- Give a disabled button whose condition the user can fix a `disabledTooltip` that says why.
- To make a link look like a button, use `<Button nativeButton={false} render={<Link to="…" />}>`. Use `buttonVariants()` only when `render` isn't possible.
- `ButtonGroup` holds related buttons that act on one thing. `Toggle`/`ToggleGroup` are for pressed state in a toolbar. A saved setting is a `Switch`.
