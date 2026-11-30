# Foundations

Reference: [colors](../../apps/web/content/docs/ui/colors.mdx) · [typography](../../apps/web/content/docs/ui/typography.mdx) · [spacing](../../apps/web/content/docs/ui/spacing.mdx) · [elevation](../../apps/web/content/docs/ui/elevation.mdx) (radius, shadow) · [motion](../../apps/web/content/docs/ui/motion.mdx) · [icons](../../apps/web/content/docs/ui/icons.mdx) · [accessibility](../../apps/web/content/docs/ui/accessibility.mdx)

## Colors

The host defines the primitives in `apps/web/src/styles.css`. Components use only the Tailwind utilities: `background`, `card`, `popover`, `primary`, `secondary`, `muted`, `accent` (each with a `-foreground`), `destructive`, `success`, `warn`, `border`, `input`, `ring`, `chart-1…5` and `sidebar-*`. Nothing else exists.

- There is no `info` token (use `primary`) and no `warning` token (use `warn`).
- `chart-*` is for charts only. `sidebar-*` belongs inside `sidebar.tsx` only. `--dev-color` and the other docs-section colors are for `apps/web` docs only.
- For small text in a status color, use `FEEDBACK_TONE_TEXT` from `components/ui/feedback-tone.ts`, which mixes in 20% foreground so it stays legible.

**Background:**

```
Status?            → a component variant, or bg-{destructive|success|warn}/10 dark:…/20
Primary action?    → <Button> (default variant)
Floating?          → the overlay component already sets bg-popover
Raised panel/input → bg-card
Recessed / hover   → bg-muted (bg-muted/50 for large areas)
Default            → nothing (inherits bg-background)
```

**Text:**

```
Status meaning     → text-destructive | text-success | text-warn | text-primary
On bg-primary      → text-primary-foreground
Supporting / meta  → text-muted-foreground
Default            → nothing (inherits text-foreground)
```

- When you override a background, override its text color in the same className.
- Allowed opacity steps are `/5`, `/10`, `/20`, `/30` and `/50`.
- Dark mode is the `.dark` class, and every token switches on its own. Use `dark:` only to raise a tint's opacity.
- `border` alone is correct, because a base rule sets `border-border`. Form controls use `border-input`.

## Text

- Sizes: `text-sm` (14px) is the UI default. `text-xs` (12px) is for badges, meta and Kbd only, never sentences. `text-base` is for long-form reading. Never use `text-[11px]`.
- Weights: `font-medium` for labels, buttons and item titles. `font-semibold` for section and card headings. `font-bold` only comes from `PageTitle`.
- Page headings always go through `PageTitle` (`h1` or `h2`). Never hand-write `<h1 className="text-3xl">`. A section heading is `text-base font-semibold text-balance`.
- Headings get `text-balance`, and free paragraphs get `text-pretty leading-relaxed`. Component slots (`ItemDescription`, `FieldDescription`) keep their built-in leading. Changing numbers get `tabular-nums`. Truncation needs `truncate` on the text plus `min-w-0` on the flex parent.
- Components never set `font-family`, because the host owns the typeface.
- UI text is i18n keys rendered with `useTranslations`. Never hard-code English.

## Radius, shadow, motion

Use the per-level table in [elevation](../../apps/web/content/docs/ui/elevation.mdx) and the timing table in [motion](../../apps/web/content/docs/ui/motion.mdx). The components already apply both, so don't restyle a component's radius or shadow.

- Never use `rounded-[…]`, `shadow-2xl` or `transition-all`. Use `shadow-md` or larger only for things that float.
- Use `ease-fluid` for anything that enters or responds. Durations are 300ms at most.
- Every transform or blur animation needs a `motion-reduce:` fallback to opacity only.
