# VitNode design system

VitNode pairs a near-white canvas and white panels with a cool, layered dark theme. Use spacing and type to group content. Reserve blue for the main action, links and selection. Use status colors only when a state has a name.

The shared [theme](packages/vitnode/src/theme.css) defines the values. Both [VitNode](apps/demo/src/styles.css) and the [starter](packages/create-vitnode-app/copy-of-vitnode-app/root/src/styles.css) import `@vitnode/core/styles/theme.css`. Plugins inherit the host theme. [UI docs](apps/demo/content/docs/ui/index.mdx) show the live scales and current component APIs.

## Foundations

The VitNode design system keeps the site’s blue primary, dark palette, corner radii, typefaces, Phosphor icons and touch targets. Use these defaults in shared components. Screens inherit them through the component API.

| Decision | Default | Exceptions |
| --- | --- | --- |
| [Surface](docs/design/foundations.md#color) | Inherit the page. Use `bg-card text-card-foreground` for a panel. | Menus and dialogs use `bg-popover text-popover-foreground`. |
| [Type](docs/design/foundations.md#type) | 14px UI, 16px reading, medium labels, semibold headings | 12px for short metadata, badges and keys. Use mono for code and IDs. |
| [Space](docs/design/foundations.md#spacing-and-controls) | 6px icon gap, 8px between controls, 16px inside panels, 24px between sections | Tailwind half steps give a 2px grid. Keep the 4px base unit. |
| [Shape](docs/design/foundations.md#corners-and-shadows) | Small parts `rounded-sm`, controls `rounded-md`, menus `rounded-lg`, cards `rounded-xl` | Use `rounded-full` for circles and pills. |
| [Depth](docs/design/foundations.md#corners-and-shadows) | Flat rows, `shadow-xs` on panels and fields, `shadow-lg` on popovers, `shadow-xl` on dialogs | Inside a panel, separate rows with a hairline. |
| [Focus](docs/design/foundations.md#focus-and-layers) | 2px solid `ring` outline, 2px gap on keyboard focus | Move the outline inside clipped rows. Text fields strengthen the edge without a gap. |
| [Motion](docs/design/foundations.md#motion) | `ease-fluid`, 150ms for small changes, 200ms for dialogs, 300ms for panels | Shorter exits. Reduced motion keeps the state change and at most a fade. |

## Using components

Import from `@vitnode/core/components/ui/<name>`. Shared components live in [components/ui](packages/vitnode/src/components/ui).

1. Use semantic utilities only. A plugin that sets a palette class, raw color or a second theme can break in another host. Keep `--primary` and `--primary-foreground` unchanged.
2. Use the component’s size and variant. Never repaint a Button or Badge, replace its radius or stack a second shadow on it. Use at most one solid default Button per view. Use `outline` or `ghost` for secondary actions.
3. Pair status with words or an icon. The variant is `warning`, the color is `warn`. Status fills use the soft tokens. They have no separate foreground pair.
4. Use flex or grid with `gap-*`. Put outer padding on a wrapper. Never use `space-*` or arbitrary pixel spacing.
5. Put a Phosphor icon before action labels except Cancel and dismiss. Import named icons from `@phosphor-icons/react/ssr`. Mark decorative icons `aria-hidden`. Use `weight="duotone"` except for line-only icons such as Plus, X, Check, List, carets and arrows. See [icons](docs/design/foundations.md#icons).
6. Give every icon-only button an `aria-label` and a matching tooltip, including overlay triggers and row actions. Only built-in close buttons are exempt. See [icon-only buttons](docs/design/buttons.md#icon-only).
7. A button that stays on screen and switches state uses `ActionSwapIcon` and `ActionSwapText`, keyed by state. Use `ActionSwapButton` for local toggles and `SlidingNumber` for changing numbers. Reserve their space before loading.

## Component defaults

- **Buttons and fields** use `rounded-md` corners. Single-line text inputs and input groups are 36px tall. Buttons default to 40px. Use a 32px button in a compact toolbar or a 48px button for a large action. The default Button has a raised edge and a subtle gradient over the host primary. Fields use `border-input`, a card fill in light mode and `bg-input/30` in dark mode. In dark mode, `outline` buttons match the field border and fill, deepening to `bg-input/50` on hover or while expanded. An input group shares one border around its addons, with 8px before a leading icon.
- **[Picker fields](docs/design/forms.md#picker-fields)** use the standard field edge and a trailing caret. Keep the clear button separate from the trigger. Keyboard focus moves immediately through nested menus.
- **Forms** use primary for checked controls. Keep the validation message mounted while the error opens or closes. Show one-time codes in individual slots with one input for paste and autofill. Use steps when answers have a required order.
- **Editors** place the formatting toolbar on the muted frame above a single writing panel. Keep its controls on one scrollable row and reserve the same height while loading.
- **Cards** keep the heading and footer on a 4px frame. The default card has a raised body. Use `variant="secondary"` for a flatter, outlined body in grouped panels and single-task flows. `CardContent` has 16px insets, or 12px for small cards. Use `CardPanel` for grouped rows that supply their own padding.
- **Tables** keep the scrollable grid on a card inside a 6px muted frame. Align the first and last cells with the toolbar and footer. Use 12px headers and 14px values. Keep pinned cells opaque and match their hover and selection colors to the row.
- **Menus** use a 5px inset and `rounded-sm` row corners. Rows are at least 34px tall, or 44px on touch screens. Keep focus inside a scrolling list. Use a compact tooltip for a label and the card variant for a longer hint.
- **AdminCP navigation** uses 32px rows with 16px icons and 44px touch targets. Only the current destination gets the rounded selection fill. Give nested links their own icons and connect them with curved branches. Keep account actions below the utility links.
- **AdminCP pages** align the breadcrumb, first route tab, heading and content to a 16px gutter (24px from `sm`). Keep route tabs on one line and scroll the tab list when needed. Group settings in cards with live previews beside their fields on wide screens and below them on phones.
- **AdminCP notifications** group rules by plugin in a framed card. Align list, push, and email defaults in columns on wide screens. On phones, use icon labels below the notification name. Keep the technical ID in the expanded rule.
- **AI overview** groups actions by plugin. Keep the selected action and its path highlighted together. Show usage below the chart on desktop and directly under the selected action on phones. Distinguish current model assignments from recorded usage, and label runs with missing prices. Show ranked shares beside the daily trend, stacking them on phones. Only sum spend, runs and tokens. Keep ratios in Charts and source data, with comparison bars beside the exact values in each row.
- **Staff assignments** use a single inset form with Role and Member tabs. Keep the search and selection separate for each tab and place the add action in the card footer. When editing access, put the access level first, then group permissions by plugin with granted counts and expandable modules. Keep protected assignments read-only.
- **Forums** put the author and score on the card frame, the post and reactions in the inset panel, and the reply prompt below. Overlap the forum avatar with its cover on both the forum and the topic. Use the forum color when no recent public topic has media. Keep topic stats in the sidebar on desktop and in the Details drawer on phones.
- **Blog** stories pair a photo and headline with a byline on the card frame. Keep the date and view count off the photo. Use horizontal category links on phones and a sidebar on desktop. Center the reading column and keep the article title and text start-aligned.
- **Member profiles** show evenly spaced icons above compact counts and visible captions. Make the whole cell clickable when it opens content or a list. Keep private lists read-only and show reputation with a sign and a matching green, red or neutral heart. Use secondary cards for About and plugin summaries. Member previews share the same stats in read-only form. Use linked `UserFormat` names for timeline authors.
- **[Account settings](docs/design/settings.md)** use one column of panels. Place headings above each panel, align values and controls opposite their labels, and stack them when space is tight.
- **ModCP Reports** use status columns with counts, a list view and a report preview. Dock the preview beside the queue when all three columns fit. Use a sheet on smaller screens and keep the full report available by link.
- **Toasts** show remaining time along the bottom edge. Keep field errors beside the field.
- **Status badges** show a dot beside the label. An SVG icon replaces the dot. Use a short label that makes sense without color.

## Index

| File                                         | Read when…                                                 |
| -------------------------------------------- | ---------------------------------------------------------- |
| [foundations.md](docs/design/foundations.md) | picking a color, surface, text style, radius or motion     |
| [buttons.md](docs/design/buttons.md)         | adding a button, icon button, link-as-button or toggle     |
| [feedback.md](docs/design/feedback.md)       | showing status, an empty, error or loading state, or toast |
| [overlays.md](docs/design/overlays.md)       | choosing Sheet, Dialog, page, Drawer, Popover or a menu    |
| [forms.md](docs/design/forms.md)             | building a form or choosing a select control               |
| [layout.md](docs/design/layout.md)           | laying out a page, choosing Card or Item, or adding tabs   |

## Known drift (do not copy)

- `tanstack/admin/dashboard/screen.tsx`: a Badge with `bg-yellow-500` over `variant="destructive"`. It should be `variant="warning"`.
- `components/ai/ai-field-assist.tsx`: `text-amber-700`. It should be `text-warn`.
- `TabsList variant="line"` in `tanstack/admin/warnings/screen.tsx` and `plugins/forum/src/pages/topic-feed.tsx`. It should be the default segmented control with `TabsPanels`.
- `space-y-*` in `views/auth/**` and `views/admin/views/core/staff/edit/**`. It should be `flex flex-col gap-*`.
- `views/admin/views/core/system/files/actions/file-row-actions.tsx` (the delete action): a hand-made `animate-spin` icon instead of `isLoading`, no tooltip, and a toast with no description.
