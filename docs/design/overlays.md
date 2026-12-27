# Overlays and menus

Reference: [sheet](../../apps/demo/content/docs/ui/sheet.mdx) · [dialog](../../apps/demo/content/docs/ui/dialog.mdx) · [drawer](../../apps/demo/content/docs/ui/drawer.mdx) · [confirm-action-alert-dialog](../../apps/demo/content/docs/ui/confirm-action-alert-dialog.mdx) · [popover](../../apps/demo/content/docs/ui/popover.mdx) · [tooltip](../../apps/demo/content/docs/ui/tooltip.mdx) · [hover-card](../../apps/demo/content/docs/ui/hover-card.mdx) · [dropdown-menu](../../apps/demo/content/docs/ui/dropdown-menu.mdx) · [context-menu](../../apps/demo/content/docs/ui/context-menu.mdx)

## Edit surface

Choose by size, never by taste:

```
Confirming something irreversible?            → ConfirmActionAlertDialog
Full editor, or needs its own URL?            → a page (its own route)
Sections, tabs or more than about 8 fields?   → Dialog, with the form lazy-loaded (React.lazy + Suspense)
A few fields or a detail panel?               → Sheet + AutoForm + AutoFormSheetFooter
Mobile nav, menu or filters?                  → Drawer
```

## Sheet

```tsx
// Correct: views/admin/views/core/system/notifications/settings-sheet.tsx
<SheetContent className="w-full gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md">
  <SheetHeader>…</SheetHeader>
  <div className="flex-1 overflow-y-auto">
    <React.Suspense fallback={<SheetBodySkeleton />}>…</React.Suspense>
  </div>
</SheetContent>

// Incorrect: a two-field edit in a wide Dialog with a hand-made Save button
<DialogContent className="max-w-4xl"><AutoForm … /><Button>Save</Button></DialogContent>
```

Use `sm:max-w-md` for forms and `sm:max-w-sm` for detail panels. `AutoFormSheetFooter` doesn't close the sheet: after a save, call `setOpen(false)`, invalidate the queries and show a toast.

## Dialog and confirm

- `Dialog` already asks before closing with unsaved form changes, so don't build your own prompt.
- Every delete or revoke goes through `ConfirmActionAlertDialog` wrapping the trigger. Call `onClose()` in `onSubmit` after success. Always pass `title` ("Delete “{name}”?"), `description` (what goes with it) and `textSubmit` (the title's verb, "Delete role"). Never build a confirm from raw `AlertDialog` parts.
- An icon trigger that needs both a tooltip and a confirm: nest them as `Tooltip` > `ConfirmActionAlertDialog` > `TooltipTrigger render={<Button … />}`, with `TooltipContent` after it (`views/auth/settings/passkeys/delete-passkey-button.tsx`). `TooltipWithContent` can't wrap the confirm's trigger.

## Floating content

```
A short label for a control?          → Tooltip (TooltipWithContent; TooltipGroup in toolbars)
A preview of a linked user or tag?    → HoverCard (createHoverCardHandle for lists)
A list of actions?                    → DropdownMenu (ContextMenu for right-click)
Interactive content (picker, filters) → Popover
```

- A tooltip never holds the only copy of important information or a control, because touch users can't hover.
- `DropdownMenuItem variant="destructive"` goes last, after a separator, and still opens a confirm.
- Don't restyle an overlay's surface, radius or shadow. Set its width only.

## Editor Quick Ask popover

Decided from the `/proto/quick-ask` prototype (Palette+, mixed from Palette and Writing Tools). Code: `components/tiptap/quick-ask/`.

- Opens next to the text, never from a fixed panel: `/` (at a line start or after a space) and `Mod+J` open it at the caret with the prompt focused; selecting text opens it under the selection with focus left in the editor (`Tab` moves into the prompt). There is no toolbar button.
- Shape: one prompt input above one filterable list. With a selection the two headline actions (Proofread, Rewrite) are tiles above the list; after `/` the tiles are Continue writing and Brainstorm ideas, and the list also holds the editor's block commands (it replaces the old `/` menu).
- Typing filters the list; a matching action or block wins `Enter`, free text falls through to "Rewrite with AI" (selection) or "Ask AI" (caret). `Esc` straight after `/` types a literal `/`.
- After an action: a one-line spinner row with Stop, then the answer is written straight into the document, highlighted, with a bar: Original ⇄ Rewritten, Retry, Undo, Done. `Esc` or clicking away means Done.
- Rows are 36px with a padded list; the popover is 23rem wide and shrinks to fit the bar while working.
- Rejected: preview-then-apply inside the popover (Palette) - the answer sat away from the text it replaced. Ghost diff in the document (Inline) - long rewrites turned into an unreadable strike-through. Apple-style tiles for every action (Writing Tools) - too tall (~470px) and slower by keyboard. An "Ask AI" chip before the popover on selection - an extra step for the common case. A Quick Ask button in the toolbar - removed after promotion; the popover opens next to the text without it. "Insert below" and a follow-up prompt in the review bar - not picked; Retry is the refine path.
