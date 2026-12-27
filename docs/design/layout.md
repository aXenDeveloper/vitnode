# Layout

Reference: [page-title](../../apps/demo/content/docs/ui/page-title.mdx) · [card](../../apps/demo/content/docs/ui/card.mdx) · [item](../../apps/demo/content/docs/ui/item.mdx) · [data-table](../../apps/demo/content/docs/ui/data-table/index.mdx) · [tabs](../../apps/demo/content/docs/ui/tabs.mdx) · [spacing](../../apps/demo/content/docs/ui/spacing.mdx) · [icons](../../apps/demo/content/docs/ui/icons.mdx)

## Page

A page is `PageTitle` (with `h1`, `desc`, and the primary action as `children`) followed by the body. The AdminCP shell adds no padding, so use a padded wrapper around a `flex flex-col gap-6` stack. `PageTitle` has a built-in `mb-6`: pass `className="mb-0"` inside a `gap-6` parent. Breadcrumbs are opt-in through `staticData.breadcrumb`. Write mobile-first: unprefixed classes, then `sm:` and `md:`. The AdminCP sidebar takes 16rem of the window, so a layout inside a screen asks its own container, not the window: `@container/name` on a wrapper, then `@2xl/name:` or `@4xl/name:` on the grid in it (`tanstack/admin/debug/layout.tsx`). `PageTitle` does this already. A dialog or sheet with its own sidebar works the same way (`role-settings-layout.tsx`). Check an overlay on a phone held sideways too, about 740 by 360: its header, scroll area and footer all have to fit.

## Container

```
AdminCP records with row actions, or data to sort, filter or page? → ContentDataTable, never a hand-built <table>
One row about one thing (a setting, device, person)? → Item in an ItemGroup
A titled group of rows or panels?                  → Card variant="secondary" with CardHeader and CardPanel
A standalone block (widget, stat, teaser)?         → Card (size="sm" in dense grids)
```

- An AdminCP list of records with row actions (create, edit, delete) is `ContentDataTable` even when it's short, as in `tanstack/admin/report-reasons`. `ItemGroup` is for settings rows and user-facing lists.
- Only _direct_ `Item` children of a `CardPanel` lose their borders, so don't add `variant="outline"` there. Use `outline` for a standalone `ItemGroup`. `Item size="xs"` is for inside dropdowns.
- `ItemGroup` sets `role="list"`, but `Item` doesn't set `listitem`. Pass `role="listitem"` on each `Item` until the component does.
- For a widget with controls above one panel, use `Card variant="secondary"`. See [card patterns](../../apps/demo/content/docs/ui/card.mdx#card-patterns) for breakdowns, comparisons and activity.
- Never put a Card inside a Card.

```tsx
<Card variant="secondary">
  <CardHeader>
    <CardTitle render={<h2 />}>{t("title")}</CardTitle>
    <CardAction>…</CardAction>
  </CardHeader>
  <CardPanel render={<ul />}>{rows}</CardPanel>
</Card>

// Incorrect: a hand-rolled card with a palette border and a custom shadow
<div className="rounded-2xl border border-gray-200 p-5 shadow-md">…</div>
```

## Tabs

Use the default `TabsList`, a raised segment on a muted track, everywhere: page sections, profile tabs, cards and dialogs. It's the one in the [Tabs docs](../../apps/demo/content/docs/ui/tabs.mdx) preview. Don't use `variant="line"` in new code. Always wrap the `TabsContent` panels in `TabsPanels`, which animates the height and crossfades the panels. Don't restyle the list or the indicator; size it with `w-full` or leave it `w-fit`.

```tsx
import { ClockCounterClockwiseIcon } from "@phosphor-icons/react/ssr";

// Correct: tanstack/profile/screen.tsx
<Tabs value={active} onValueChange={setActive}>
  <TabsList aria-label={t("tabs")}>
    <TabsTrigger value="timeline">
      <ClockCounterClockwiseIcon aria-hidden="true" weight="duotone" />
      {t("timeline")}
    </TabsTrigger>
    …
  </TabsList>
  <TabsPanels>
    <TabsContent value="timeline">…</TabsContent>
    …
  </TabsPanels>
</Tabs>

// Incorrect: an underline list, and panels outside TabsPanels
<TabsList variant="line">…</TabsList>
<TabsContent value="timeline">…</TabsContent>
```

## Spacing and icons

- Space with `gap-*` on a flex or grid parent. Never use `space-*`, and never mix margin with `gap`. Choose the [spacing step](foundations.md#spacing-and-controls) by how closely the items belong together.
- Separate sections inside a sheet or form with `border-t pt-6 first:border-t-0 first:pt-0`.
- Don't use absolute positioning or floats except inside existing slots (`AlertAction`, `CardAction`).
- Use named Phosphor imports from `@phosphor-icons/react/ssr` with `weight="duotone"`. Leave line-only icons regular. Render a name saved by the picker with `DynamicIcon`. Buttons and badges size their own icons. Mark decorative icons `aria-hidden`.
- Text links get `underline-offset-4 hover:underline`. Use `text-primary` only for links in running text.
