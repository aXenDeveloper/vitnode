# VitNode motion review

Reviewed on 2026-12-26 against [canary at ab70e23](https://github.com/aXenDeveloper/vitnode/tree/ab70e23eba0f3fd85ac39f8fd9d1d0145d0f559a). The findings and line numbers below refer to that baseline.

## Implementation and verification

The follow-up changes cover the interactions below across Core, AdminCP, the site, Blog, Forum and the starter. The API is out of scope.

| Isolated Chromium check | Baseline | Updated |
| --- | --- | --- |
| Forum, Top then Views after 60 ms | Views then Top | Views only |
| Carousel index after enabling reduced motion, 3.5 s later | 5 → 6 | 5 → 5 |
| Offscreen track and slide rectangle reads in one idle second | 240 | 0 |
| Table animations in a 100-row fixture | 500 including 405 below the viewport | 95 visible |

These checks use the fixtures described below. Full application navigation and native touch gestures still need an end-to-end pass.

## Reproduced in Chromium

Three isolated checks used the source functions from this revision with a small React 19.3.1 host or a synthetic table. They exercise scheduling and DOM work without starting VitNode, a router backend or any API. They do not measure production frame rates.

| Priority | Interaction and reproduction | Observation | Proposed fix and acceptance check |
| --- | --- | --- | --- |
| 1 | [Forum sort](../plugins/forum/src/pages/topic-feed.tsx#L161). Start at Hot. Use the desktop tab handler to select Top, then Views 60 ms later. Record calls to a stub router. | The selected tab was Views. The router received Views followed by Top. Opening the time range holds the first navigation for 200 ms. The second selection keeps the range open and skips the wait. | Cancel both pending frame and timeout on a new selection or unmount. Scope the entrance direction to the winning request. Test rapid changes, Back, leaving the page and reduced motion. Only the last pending choice should navigate. |
| 2 | [Home carousel](../apps/web/src/site/home/use-screen-strip.ts#L149). Mount with five slides repeated three times. Enable reduced motion after mount. Wait 3.5 s at 390 and 1280 px. | The centre index moved from 5 to 6 at both widths. The loop retains the initial preference. The [pause button](../apps/web/src/site/home/sections/core-tour.tsx#L70) hides when the preference changes. | Subscribe to media query changes, stop autoplay immediately and preserve explicit pause. Verify that manual controls work in both modes. Reuse the subscription pattern from [Film](../apps/web/src/site/solutions/story/film.tsx#L30). |
| 2 | Move that carousel below the viewport, let scrolling settle and count rectangle reads on the track and slides for one second. | 240 calls to `getBoundingClientRect()` at each width. The loop checks wrapping before it checks visibility. These are geometry reads, not necessarily 240 forced layouts. | Recalculate on scroll, scroll end or resize. Stop idle frames when hidden or paused. Verify zero repeated reads at rest and seamless wrapping after dragging. |
| 3 | [Table column glide](../packages/vitnode/src/components/table/column-motion.ts#L26). At 1280 × 800 use 100 rows 40 px high, six unpinned columns and a 10 px change in the last five column offsets. | The helper created 500 animations. 405 targeted cells below the viewport. The exact count depends on row height and scrolling. | Restrict animation to visible rows, or skip it for large updates. Batch any reads before writes. Keep pinned columns fixed and retain the existing reduced-motion bypass. |

## Findings from source review

Paths in the Core tables are relative to [packages/vitnode/src](../packages/vitnode/src). The recommendations document the behavior targeted by this change.

### Keyboard and accessibility

| Component and state | Finding | Suggested change |
| --- | --- | --- |
| [Reaction picker](../packages/vitnode/src/tanstack/reactions/reaction-picker.tsx#L103) on keyboard open | Initial focus can target an invisible button. Its opacity and ring wait 35 ms per preceding item, or 315 ms for item ten. The tray also grows from 0.6. | Show the focusable host immediately. Skip stagger and lift for keyboard use. Animate the inner icon for pointer input, cap the total delay below 300 ms and align the tray with the shared popover. |
| [Role promotion steps](../packages/vitnode/src/views/admin/views/core/users/role-promotions/role-promotion-editor.tsx#L509) | The previous panel remains mounted for its 140 ms exit without an explicit inert state. Focus has no handoff to the new step. | Use the existing [step transition](../packages/vitnode/src/components/step-transition.tsx#L129) pattern. Tab during a reversal must never enter the outgoing panel. |
| [GIF playback](../packages/vitnode/src/components/rich-text/giphy-gif.tsx#L21) and [editor grid](../packages/vitnode/src/components/tiptap/toolbar/actions/giphy/giphy-grid.tsx#L109) | Missing still images leave an animated source active under reduced motion. | Prefer another still if available, then a labelled static placeholder. Start playback on explicit activation. Check missing posters as well as complete data. |
| [One-time code](../packages/vitnode/src/components/ui/input-otp.tsx#L181) and [avatar groups](../packages/vitnode/src/components/ui/avatar.tsx#L131) | Typing can move the active ring for 180 ms and fade digits over 170/130 ms. Tab can lift an avatar by 25%. | Keep typed values and keyboard focus immediate. Preserve error and success feedback, pointer hover and accessible labels. |
| [Poll choices](../plugins/forum/src/pages/poll/poll-choices.tsx#L135) and [fields](../packages/vitnode/src/components/ui/field-styles.ts#L4) | Poll focus animates the ring and border over 150 ms. Shared text fields already show an immediate outline but tween the border. | Keep keyboard focus outside the animated property list. Preserve drag feedback and non-focus tint changes. |
| [Navigation editor](../packages/vitnode/src/views/admin/views/core/system/navigation/navigation-add-dialog.tsx#L96) and [role settings](../packages/vitnode/src/views/admin/views/core/users/roles/role-settings-layout.tsx#L400) | Disabled navigation options retain hover effects. Some buttons still scale under reduced motion. | Restrict feedback to enabled controls and gate spatial transforms with `motion-safe`. Check the staff chip and security update pill too. |

### Timing and interruption

| Area | Finding and recommendation |
| --- | --- |
| [Blog translation checklist](../plugins/blog/src/views/admin/article/editor/translate.tsx#L247) | A field jump leaves a 700 ms inline shadow transition behind. Repeated jumps can race the previous timeout. Cancel the previous highlight and restore prior styles on completion. Keep focus immediate. |
| [Similar forum topics](../plugins/forum/src/pages/topic-similar.tsx#L182) | Results stagger during typing, including under reduced motion. Reveal the container once and update results immediately. |
| [Text reveal](../packages/vitnode/src/components/ui/text-animation.tsx#L82) | With the default 90 ms stagger, unit 20 begins after 1.71 s, or 513 ms with reduced motion. Cap the sequence near 300 ms, remove stagger for reduced motion and reserve the 12 px blur for decorative copy. |
| [Loading button](../packages/vitnode/src/components/ui/button-client.tsx#L46) | Fast saves can mount and remove a spinner in a flash. Keep disabled and busy states synchronous. Delay the visual swap only, preserve label width and test both fast and slow requests. |
| [Sidebar](../packages/vitnode/src/components/ui/sidebar.tsx#L221) | The fixed panel animates left, right and width for 300 ms. Use translation for the off-canvas panel while keeping the layout gap where content must reflow. Check both directions and interrupted toggles. |
| [Site stories](../apps/web/src/site/solutions/stories/player.tsx#L48), [illustration loop](../apps/web/src/site/home/illustrations/bento/use-loop-step.ts#L21) and [parallax](../apps/web/src/site/marketing/parallax-dust.tsx#L49) | Recheck the live motion preference and release timers or animation frames when it changes. |
| [Starter page](../packages/create-vitnode-app/copy-of-vitnode-app/root/src/routes/_main/index.tsx#L184) and [forum picker](../plugins/forum/src/pages/topic-forum-picker.tsx#L116) | Gate hover or press transforms on motion preferences. Reserve space for the selection indicator to avoid moving adjacent controls. |

## What to preserve

- [VitNode’s timing table](../apps/demo/content/docs/ui/motion.mdx) already specifies short exits. Keep 200/100 ms for anchored menus, 200/150 ms for dialogs, 300/200 ms for sheets and 150/75 ms for tooltips. If centralizing values, name them by surface and phase. The existing `--ease-fluid` matches the suggested smooth curve.
- [Menu styles](../packages/vitnode/src/components/ui/menu-styles.ts#L14) and [dialog surfaces](../packages/vitnode/src/components/ui/modal-scrim.ts#L9) already support interruption, exit and reduced motion. Adding another animation at each use site would duplicate them.
- Keep the reduced-motion paths in [route transitions](../packages/vitnode/src/view-transitions.css#L338), the navigation runtime and shimmer. No blanket `transition-all` or `transition: all` was found in the reviewed sources.

## Scope and scanner interpretation

The three agent reviews covered pattern selection, timing and motion tokens, and design-system states. The checks included Tailwind classes, CSS, Motion for React, Web Animations, timers, focus and live preferences. The [project instructions](../AGENTS.md#motion-reviews) describe how to restore and invoke the skills.

The supplemental local Transitions Motion Agent 0.12.0 scan used tracked source files from the reviewed commit. It excluded API directories and filenames, including plugin APIs and API templates, generated code, declarations, tests, fixtures and installed skills. Documentation examples were reviewed in context. The scanner does not count MDX or SVG files.

| Area | Files scanned | Raw findings |
| --- | ---: | ---: |
| Core including AdminCP | 2,042 | 231 |
| Web app and documentation components | 471 | 139 |
| Forum | 105 | 8 |
| Blog | 63 | 11 |
| Project generator | 63 | 0 |
| Other packages and scripts | 54 | 0 |
| Project-wide duration distribution | — | 1 |
| **Total** | **2,798** | **390** |

The tool returned **0/100**. Its additive penalties saturate on this monorepo. The 390 matches include 150 literal durations, 85 optional patterns, 67 suspected missing overlay transitions, 57 pattern mismatches, 23 hover warnings, four scale or timing suggestions, three long durations and one project-wide finding. A flagged scale of 0.6 in the [navigation dialog](../packages/vitnode/src/views/admin/views/core/system/navigation/navigation-add-dialog.tsx#L154) belongs to its check icon. It says nothing about the modal scale. Keep the score advisory and check shared styles before acting on individual matches.
