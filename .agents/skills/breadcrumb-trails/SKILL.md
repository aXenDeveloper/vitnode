---
name: breadcrumb-trails
description: "Build breadcrumbs that always keep the parent in view, fold the middle into a menu when space runs out, and open the pages beside each level. Use for file browsers, docs, shops, admin tools and deep settings."
---

# Breadcrumb trails

Use breadcrumbs when things live inside other things and people arrive in the middle, from search or a shared link. They show the place in the structure, not the pages someone visited: that is what Back is for. With only two levels, a single link to the parent is enough.

## Values

| Part | Default |
| --- | --- |
| Never folds | The parent and the current page |
| Folds first | The second level, then the next ones down |
| Folds last | The root |
| Link target | 30 px with a mouse, 44 px with a finger |
| Separator | A thin drawn line, silent to screen readers |
| Menu | Opens in 180 ms under the … |

## Build it

```html
<nav class="bt" aria-label="Breadcrumb">
  <ol>
    <li><a href="/studio">Studio</a></li>
    <li><a href="/clients">Clients</a></li>
    <li><a href="/kyoto">Kyoto House</a></li>
    <li><a href="/drawings">Drawings</a></li>
    <li><span aria-current="page">Ground floor</span></li>
  </ol>
</nav>
<script type="module">
  import { breadcrumbs } from "./breadcrumb-trails.js";
  breadcrumbs(document.querySelector(".bt"));
</script>
```

Use [the CSS](scripts/breadcrumb-trails.css) and [the runtime](scripts/breadcrumb-trails.js). `fold(widths, space, more)` holds the rule on its own, so you can use it in a component that draws its own trail. Pass `siblings: async link => [{ label, href, current }]` to turn the separators into menus of the pages beside each level.

## Details that matter

- **Measured once.** Widths are read when the trail is built and after fonts load. Resizing only does the sum again. Call `refresh()` when the names change.
- **One long name.** When everything has folded and it is still too long, the current page gets an ellipsis. It is also the page's heading, so nothing is lost.
- **Phones.** A trail that folds down to … and the parent is fine. Don't let it scroll sideways, since nobody sees that it can.
- **Place it above the heading,** in the same spot on every page.
- **Search engines** read the trail from structured data. Add a `BreadcrumbList` with every level, including folded ones.
- **Siblings are extra.** Use them where people hop between neighbors, such as folders or products, and leave plain separators elsewhere.
- **Without the script** the whole trail is there and every link works.

## Verify

- Drag the window narrower. The middle goes first, one at a time.
- At 320 px the parent is still a link.
- Open the … with Enter, move with the arrows, leave with Escape. Focus returns to the button.
- Give one level a very long name.
- Listen to it: a list of links, then the current page.
- Run `node scripts/check-breadcrumb-trails.mjs <path>`.
