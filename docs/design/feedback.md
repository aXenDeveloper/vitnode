# Feedback

Reference: [badge](../ui/badge.mdx) · [alert](../ui/alert.mdx) · [marker](../ui/marker.mdx) · [toast](../ui/toast.mdx) · [empty](../ui/empty.mdx) · [skeleton](../ui/skeleton.mdx) · [spinner](../ui/spinner.mdx)

## Which one?

```
The result of the user's own action (saved, deleted, failed)? → toast
Blocks or changes what the user can do on this screen?        → Alert, above the content
A short label on one item?                                     → Badge
A quiet inline note or feed divider ("Edited")?                → Marker
```

## Badge

Variants: `default`, `secondary`, `outline`, `ghost`, `link`, `success`, `warning`, `destructive`.

- `secondary` is the default choice for neutral labels and states ("Draft", "Hidden", a role).
- `success`, `warning` and `destructive` are for labels that are a status ("Published", "Stale", "Failed").
- `default` (solid) is for a count that needs attention. Never use more than one per row.

```tsx
// Correct: views/admin/views/core/system/files/alt/file-alt-editor.tsx
<Badge variant="warning">{t("stale")}</Badge>

// Incorrect: tanstack/admin/dashboard/screen.tsx paints over a variant
<Badge className="bg-yellow-500 text-black" variant="destructive">
```

## Alert

Variants: `default`, `info`, `success`, `warning`, `destructive`. `warning` and `destructive` set `role="alert"`. `warning` is the most common, and it is also the choice for a failed refetch over data that's still shown. A just-happened success is a toast, not an Alert.

## Toast

After every create, edit and delete, invalidate the queries, then call `toast.success(title, { description })`. The description is required, because a bare title doesn't say what changed. Validation errors go inline through `FieldError`, never into a toast.

## Empty and load error

Use `Empty` > `EmptyHeader` (`EmptyMedia variant="icon"`, `EmptyTitle`, `EmptyDescription`) > `EmptyContent` for actions.

Choose an [illustration](../ui/empty.mdx#choose-an-illustration) for the missing content. Use `discussion` for a forum, `article` for a blog, `timeline` for an activity feed and `search` when a query returns no matches. Use `list` for collections without a specific drawing. Keep the feature icon and the dotted backdrop. On hover, move one part of the drawing over 200 ms with `ease-fluid`. Skip the motion for reduced motion.

Use `size="lg"` in a secondary card for an empty page. For standalone lists add `className="border"` for a solid outline. Tables and widgets already have a frame. Use `EmptyMessage` for compact lists inside a panel. Keep missing field values and inline picker hints as text. Alerts use a single icon tile.

- Empty list: a specific icon, plus the create action in `EmptyContent`. Hide the `PageTitle` create button while the list is empty.
- First-load failure: `role="alert"`, a specific icon, the `load_error.title` and `load_error.desc` keys, and `<Button isLoading={q.isFetching} onClick={() => void q.refetch()} size="sm" variant="outline">`. No retry for a `403`.

## Loading

```
Route navigation      → nothing; NavigationProgress handles it. Never use pendingMs or page spinners.
First data, section   → a skeleton shaped like the result (@vitnode/core/tanstack/pending:
                        FeedPendingSkeleton, TablePendingSkeleton, FormFieldsPendingSkeleton…;
                        DataTableSkeleton; or Skeleton sized to the real content)
Button action         → <Button isLoading>
Lazy Suspense body    → centered <Spinner size="xl" />
```

Wrap a hand-built skeleton in `<div aria-busy="true" role="status">` with a `sr-only` "Loading" label, as `new-members-widget.tsx` does, because `Skeleton` itself is `aria-hidden`. For a failed refetch over shown data, add a ghost `icon-sm` retry button (with a tooltip) in the warning Alert's `AlertAction`.

Branch on `isPending`, never `isFetching`. For search, filter and paged queries, use `placeholderData: keepPreviousData` with `aria-busy={isFetching}`.
