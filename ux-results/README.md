# VitNode UX comparison

[Chromium run](https://github.com/aXenDeveloper/vitnode/actions/runs/52967123657) · [Test code](../ux-benchmark/check.mjs) · [Raw results](./results.json) · [UX instructions](../.agents/skills/ux/SKILL.md)

One author implemented all versions for a controlled comparison of two layouts crossed with two control kits. This is a scripted browser exercise on interactive fixtures with Polish labels and local sample data. It does not measure independent agent generations, human task times, backend performance or subjective design quality.

- **A** uses React, native controls and Tailwind CSS.
- **B** keeps A's layout and swaps the field, button and switch kit to VitNode core. Both versions use the same native select and textarea.
- **C** keeps the VitNode kit and applies the UX pass. It groups forum settings in rows, keeps save available, separates optional publishing controls from writing and opens the first report with its context.

- **D** uses the C layout with the A controls. This extra control tests whether the improvement depends on VitNode.

All versions share data, top navigation, typeface, state changes and final-state checks. For each task start in a fresh tab. The browser writes to session storage. No API is used.

| Screen | Primary task | Secondary task |
| --- | --- | --- |
| Forum | Turn on closing after 90 days and save | Edit the URL and save with closing off |
| Article | Edit the message and save the draft | Change category and save |
| Queue | Inspect the first report and hide the reply | Inspect the second report and hide its reply |

## Findings

All 72 scripted cases saved the intended state. No horizontal document overflow appeared in the sampled states. Repeating the first 54 cases in the four-way run gave identical recorded metrics.

| At 390 px, summed across three screens | A | B | C | D |
| --- | ---: | ---: | ---: | ---: |
| Primary operations | 7 | 7 | 6 | 6 |
| Secondary operations | 6 | 6 | 8 | 8 |
| Primary page movement (px) | 472 | 436 | 0 | 0 |
| Secondary page movement (px) | 343 | 319 | 0 | 0 |

Applying the new layout removed the first report's open step. It also added one step to change the article category and one to select the second report on narrow screens. An equally weighted suite therefore took 14 operations instead of 13 at 390 px. The number of operations is the sum of activations and field edits.

A and B used the same number of operations for every task. C and D matched on operations and movement at all three widths. These results support a layout effect. They do not establish that the framework alone or invoking the skill automatically improves AI output. At 320 px the edited article still caused 79 px of movement in C and D.

## Measurements

Each cell gives **activations / field edits / page movement in CSS pixels**. An activation is a scripted click on a button, row or switch. Each fill or selectOption counts as one field edit. These are not physical keystrokes or taps. Movement sums absolute changes in window scroll position across operations, including browser auto-scroll. It excludes scrolling inside fields. Browser widths and heights are 1200×820, 390×844 and 320×680. Narrow windows simulate layout only.

| View | Task | Width | A | B | C | D |
| --- | --- | ---: | --- | --- | --- | --- |
| forum | Primary | 1200 | 2 / 1 / 119 | 2 / 1 / 111 | 2 / 1 / 0 | 2 / 1 / 0 |
| forum | Primary | 390 | 2 / 1 / 129 | 2 / 1 / 117 | 2 / 1 / 0 | 2 / 1 / 0 |
| forum | Primary | 320 | 2 / 1 / 241 | 2 / 1 / 229 | 2 / 1 / 0 | 2 / 1 / 0 |
| forum | Secondary | 1200 | 1 / 1 / 0 | 1 / 1 / 0 | 1 / 1 / 0 | 1 / 1 / 0 |
| forum | Secondary | 390 | 1 / 1 / 0 | 1 / 1 / 0 | 1 / 1 / 0 | 1 / 1 / 0 |
| forum | Secondary | 320 | 1 / 1 / 214 | 1 / 1 / 202 | 1 / 1 / 0 | 1 / 1 / 0 |
| article | Primary | 1200 | 1 / 1 / 295 | 1 / 1 / 279 | 1 / 1 / 0 | 1 / 1 / 0 |
| article | Primary | 390 | 1 / 1 / 343 | 1 / 1 / 319 | 1 / 1 / 0 | 1 / 1 / 0 |
| article | Primary | 320 | 1 / 1 / 507 | 1 / 1 / 483 | 1 / 1 / 79 | 1 / 1 / 79 |
| article | Secondary | 1200 | 1 / 1 / 295 | 1 / 1 / 279 | 2 / 1 / 0 | 2 / 1 / 0 |
| article | Secondary | 390 | 1 / 1 / 343 | 1 / 1 / 319 | 2 / 1 / 0 | 2 / 1 / 0 |
| article | Secondary | 320 | 1 / 1 / 507 | 1 / 1 / 483 | 2 / 1 / 0 | 2 / 1 / 0 |
| queue | Primary | 1200 | 2 / 0 / 0 | 2 / 0 / 0 | 1 / 0 / 0 | 1 / 0 / 0 |
| queue | Primary | 390 | 2 / 0 / 0 | 2 / 0 / 0 | 1 / 0 / 0 | 1 / 0 / 0 |
| queue | Primary | 320 | 2 / 0 / 0 | 2 / 0 / 0 | 1 / 0 / 0 | 1 / 0 / 0 |
| queue | Secondary | 1200 | 2 / 0 / 0 | 2 / 0 / 0 | 2 / 0 / 0 | 2 / 0 / 0 |
| queue | Secondary | 390 | 2 / 0 / 0 | 2 / 0 / 0 | 3 / 0 / 0 | 3 / 0 / 0 |
| queue | Secondary | 320 | 2 / 0 / 0 | 2 / 0 / 0 | 3 / 0 / 0 | 3 / 0 / 0 |

## Screenshots

These are unmodified initial browser captures assembled in order A, B and C. Open the full-size image to compare. The paired files linked below contain A and C. The control links show D and C with the same layout.

### forum

![Desktop comparison](./forum-1200-all.jpg)

![Phone comparison](./forum-390-all.jpg)

[Desktop pair](./forum-1200-pair.jpg) · [Phone pair](./forum-390-pair.jpg) · [Desktop control](./forum-1200-control.jpg) · [Phone control](./forum-390-control.jpg)

### article

![Desktop comparison](./article-1200-all.jpg)

![Phone comparison](./article-390-all.jpg)

[Desktop pair](./article-1200-pair.jpg) · [Phone pair](./article-390-pair.jpg) · [Desktop control](./article-1200-control.jpg) · [Phone control](./article-390-control.jpg)

### queue

![Desktop comparison](./queue-1200-all.jpg)

![Phone comparison](./queue-390-all.jpg)

[Desktop pair](./queue-1200-pair.jpg) · [Phone pair](./queue-390-pair.jpg) · [Desktop control](./queue-1200-control.jpg) · [Phone control](./queue-390-control.jpg)

## Reproduction

Use the [run's setup](https://github.com/aXenDeveloper/vitnode/blob/5e5075ce9842d80fb3fbfa948fc5dc607e4e7da3/.github/workflows/ux-compare.yml) on Linux with Node 24. Copy the fixtures and VitNode source to a temporary directory as shown there. The run resolves dependency versions within the listed major releases. Browser builds, platform fonts and dependency updates can affect pixel measurements.
