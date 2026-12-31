---
name: vitnode-docs
description: Write, update, and review VitNode MDX documentation in docs whenever implementing or documenting VitNode features, APIs, plugins, or AdminCP workflows. Use for tutorials, how-to guides, reference pages, explanations, learning paths, navigation, and documentation cleanup. Every page shows a real screenshot of the running app as WebP through ImgDocs, or a live Preview; never mockups, drawings, or PNG/JPG/SVG. Requires short task-based titles, runnable examples, verified prerequisites, focused pages, and plain language.
---

# VitNode Docs

Write documentation that helps the reader complete one concrete task. Say what to do, where, why it matters, and how to check the result. Every page shows the real app.

## 1. The docs site

Edit MDX, images and sidebar metadata in the public `docs/` folder. Paths under `apps/web/` below belong to the private `vitnode-prod` repository, which renders the docs. The public plugin demo has no docs routes.

| What | Where / how |
| --- | --- |
| Pages | `docs/**/*.mdx` |
| Sidebar order and titles | `meta.json` in each folder (`pages` array, `---Group---` separators) |
| Globally available MDX components | `apps/web/src/docs/mdx-components.tsx`: Fumadocs defaults plus `Callout`, `Card`, `Playground`, `Preview`, `Step`, `Steps` |
| Components you must import | `Tab`, `Tabs` from `fumadocs-ui/components/tabs`; `TypeTable` from `fumadocs-ui/components/type-table`; `File`, `Files`, `Folder` from `fumadocs-ui/components/files`; `Accordion`, `Accordions` from `fumadocs-ui/components/accordion` |
| Screenshots | `import { ImgDocs } from '@/components/fumadocs/img'`, the image imported as a module from a `.webp` next to the page (see section 6) |
| Live previews | `<Preview name="x" />` renders `apps/web/src/docs/examples/x.tsx`; `<Playground name="x" type={{…}} />` renders `apps/web/src/docs/playground/components/x.tsx` (`definePlayground`) |
| Package-manager commands | `<Tabs items={["bun", "pnpm", "npm"]}>` in that order |
| Markdown exports (already built) | `/docs/<page>.md`, `/llms.txt`, `/llms-full.txt`, the **Copy Markdown** button, and an `Accept: text/markdown` redirect |
| Copy implementation prompt | Optional `implementation` frontmatter, schema in "Implementation prompts" in `docs/dev/contribution.mdx` |
| Redirects for moved pages | `apps/web/src/docs/redirects.ts` |
| Built-in events list | `docs/dev/events/built-in-events/`: `index.mdx` holds the domain table; each event goes on its area's page (`users-and-roles`, `community`, `moderation`, `site`, `content-engine` for record events, `containers-and-approvals`, `plugins`) |
| Local login | The seeded admin account from `AGENTS.md` |

Markdown image syntax `![]()` is not mapped to `ImgDocs`. Don't use it, a raw `<img>`, or another image component.

### Page pattern comparisons

For a page in the **Page patterns** group, import its live `PatternPreview` directly from `./patterns/<page>`. Keep these task comparisons in `docs/ui/patterns/`. They use the shared `Comparison` component, independent of the site's named Preview and Playground registries. See [settings patterns](../../../docs/ui/settings-patterns.mdx).

Use working VitNode controls and local sample data. Start with Good UX and make switching or resetting repeatable. Keep both versions operable by keyboard. Describe the task, failure and expected result in the MDX too, so the Markdown export remains useful. Test both paths and reset on phone and desktop.

## 2. Inspect before writing

- Read `AGENTS.md` and the implementation being documented. Source code is authoritative when existing docs disagree.
- Read two nearby pages in the same folder and its `meta.json`, and copy their conventions.
- Verify API names, imports, paths, defaults, permissions, and UI labels against current source. Document only implemented behavior; label experimental behavior and never present plans as available.
- In a follow-up review, compare the branch's current commit with the last reviewed one. Say so when nothing changed, and review the actual diff rather than the commit message.
- For a Content Engine tutorial or recipe, also read `references/content-engine-tutorials.md`.

## 3. Plan the page

### Choose the reader first

Choose between **Guides** and **Dev** by what the reader will do. Keep **Content Engine**, **User Interface (UI)** and **Brand** as separate top-level sections with their own navigation and URLs.

- **Guides** covers tasks in AdminCP, ModCP and the public site. Use the exact menu path, the permission names people see, a realistic example, the save action and a visible result. Keep shell commands, API fields, database names and implementation notes out. Cover creation and editing together when they share a form. Give the two entry points and save labels once, then explain the fields once. Split plugin guides by plugin (Blog, Forum), then by task. For example, [create or edit a role](../../../docs/guides/users/create-role.mdx).
- **Dev** covers code, configuration, CLI, deployments and technical reference. Give the file path, a minimal working change and a way to verify it. For example, [connect an email provider](../../../docs/dev/email/resend.mdx).
- Split mixed tasks at the handoff. Link from plugin installation to the first dashboard task, and link back once under prerequisites. Keep each instruction in one place. For new pages, use an existing topic folder and update its `meta.json` and the relevant overview.
- Check both the sidebar and `/llms.txt`. A page should appear once in the right group. Use descriptive Markdown links so the task is clear without a sidebar or screenshot.

### Choose the page type

Choose one page type and one reader outcome before drafting.

| Type | Use it to | Main content, in order |
| --- | --- | --- |
| Overview | Choose a guide within a broad topic | Brief purpose → decision table or short list → links to focused guides |
| Tutorial | Learn by building a small working example | Before you begin (if needed) → ordered steps → Check the result |
| How-to | Complete one task | Before you begin (if needed) → task steps → Check the result |
| Reference | Look up exact behavior | Signature → options table → return value → minimal example → errors and constraints |
| Explanation | Understand a design or tradeoff | Concrete problem → how it works → consequences and tradeoffs → related guide |

Every page has:

1. **Frontmatter:** a short, searchable `title` and a one-sentence `description`. The renderer prints the title, so don't repeat it as an H1. Frontmatter is YAML: a value containing `: ` breaks the build, so reword it or wrap it in quotes.
2. **Opening:** one or two sentences answering the page's main question: what the feature does, its scope, and when to use it.
3. **Main content** from the table, plus at least one real screenshot or live preview (section 6). Skip conditional sections that add nothing.
4. Stop at the last useful instruction, result or troubleshooting case. Put links and exceptions beside the step they affect. Do not append recaps, isolated tips, reading lists or a prompt to visit the next page. Fumadocs already links it.

### Keep pages focused

- Default to a short page that completes one task. Cover the useful path first, not everything the implementation supports.
- Split into separate `.mdx` files when sections solve independently useful tasks, need different prerequisites, or mix a substantial tutorial with an API reference or explanation. Do the split as part of the task unless the user asks for one file.
- Start with the first useful action. There is no minimum length. Review a dashboard task over 250 words or a coding walkthrough over 500 words of prose. Cut repeated introductions, tours of every field and commentary that restates the code. Also review scope when a page has two independent step sequences, more than four substantial code blocks, or repeated setup.
- Keep the smallest complete workflow, its prerequisites, correctness-critical caveats, and verification on one page. Move full option tables to a reference page, and internals or edge cases to an explanation. Link where the reader needs them.
- Reuse existing prerequisite and reference pages. Don't create near-duplicates or pages with one paragraph and a link.
- Keep sidebar titles short (one to three words) and distinct, such as `Content list`, `Content page`, `Reports`. Put the fuller goal in the description.
- Preserve public URLs. Reorganize existing pages with relative entries in `meta.json` before considering a file move. For example, `guides/users/meta.json` points to `../../dev/working-with-users/promotions`. Keep the old URL canonical, remove the original sidebar entry and exclude it from any `...` catch-all. When splitting a page, keep its URL as the overview. When moving or renaming one, add the old path to `RENAMED_PAGES` in `apps/web/src/docs/redirects.ts`. Update `meta.json`, incoming links, and related pages together, and check every new link resolves. Verify permanent redirects for HTML and Markdown, canonical URLs and the docs sitemap. Don't add placeholder pages for planned features.

## 4. Write in plain language

Readability limits (readers skim, and agents read the Markdown export):

- Opening: at most two sentences (about 35 words) saying what it is and when to use it. No internals, history or table of contents.
- Put the smallest working example and where its result shows up right after the opening. Options, internals and edge cases come later.
- Keep paragraphs under about 60 words with one idea each, and sentences under about 25 words. Split them, or turn them into a list or table.
- Put options, payloads, export names and "X does Y" enumerations in tables (`TypeTable` or Markdown), not prose.
- Cut history and migration notes ("moved", "used to"), text that restates the code, repeated facts and closing recaps.
- Split a lookup page of more than about 3,000 words into a folder with an `index.mdx`. This keeps the URL. Update every link to its anchors.

- Use the language of the surrounding docs (English) unless asked otherwise. Use short sentences, active voice, and direct instructions: "Create", "Add", "Open", "Run".
- Explain an unfamiliar term on first use. Describe what an abstraction does before its internals. Use one consistent example and one name per concept.
- Say each fact once. Don't repeat a point in the opening, step text, callout, and table.
- Name the actor when it matters: "The loader fills the cache", not "The cache is filled".
- Use sentence-case headings, restrained bold, and straight quotes. No emojis, em dashes, marketing adjectives, filler ("it is important to note", "in order to"), or chat phrases.
- Keep UI paths such as **AdminCP → …** exactly as the app shows them.
- Make each section understandable when read alone: name the feature or API instead of "this" or "it". Keep prerequisites and limits beside the claim they affect.
- Include exact imports, config names, types, defaults, units, errors, and expected results. Separate app from API behavior, and implemented from planned.
- Keep all instructions in selectable text; screenshots support the text and never replace it. HTML and Markdown exports must say the same thing, including every tab. No hidden bot-only text, fabricated FAQs, or citation bait.
- Add a short Q&A only for distinct recurring questions the page doesn't already answer.
- For a how-to or tutorial that ends in working code in a reader's project, consider the `implementation` frontmatter. Follow its schema in `contribution.mdx`, not reader-facing prose.

## 5. Build runnable examples

For tutorials and how-to guides, use `Steps` / `Step`. Each step has:

1. An action heading, such as "Register the plugin".
2. One short instruction naming the file to create or edit, or the UI action, and where to run commands.
3. One focused code block, screenshot, or preview when needed.
4. At most one short paragraph on non-obvious behavior or the intermediate result.

Put the final verification in "Check the result", not after every step.

Code rules:

- Give every code block a language. Give file edits a short title that identifies the file, and say in the step text whether the code is a new file, an addition, or a replacement.
- Show a complete minimal file when creating one, and a labeled excerpt when changing one. Show a full baseline once, then only the changes. Leave out unrelated styling, route metadata, and schemas, but never task-critical code (no `...` hiding required lines).
- Introduce every import, helper, type, variable, dependency, and translation namespace before use, or link to its setup. Show build commands before migrations that read compiled plugins.
- Call the VitNode API with `fetcher` from `@vitnode/core/tanstack/fetcher` (`rawFetcher` only for generated Content Engine admin routes). Never use raw `fetch` or a browser-console snippet for VitNode routes. When a check needs a request with no UI yet, give a small temporary component with a button that calls `fetcher`, say where to render it, and tell the reader to remove it afterwards. Raw `fetch` stays fine for third-party services, such as in adapter guides.
- Use package-manager `Tabs` for reader-facing commands. Don't invent script names.
- Treat prerequisites as a contract: every step and check must work from exactly that starting state. Mark checks that need extra setup as optional and name the setup. Create every record a check relies on in this guide or a named prerequisite.
- Match code, payloads, responses, and screenshots to the same configuration and stage.
- Add troubleshooting only for realistic errors the implementation produces.

For reference pages, give exact types, required fields, defaults, return values, and errors. Use `TypeTable` or `Name | Type | Required | Default | Description` tables, and `Method | Returns | Behavior` for methods. Don't force steps onto a lookup page; link to a tutorial instead.

Components: `Tabs` only for equivalent alternatives, with required steps outside them. `Callout` only for an easily missed constraint that changes the reader's next action, at most two on a short guide. `Card` for related guides. `Files` when a directory tree helps place files. Accordions only for optional detail. Don't change docs components or infrastructure just to decorate a page.

## 6. Show the real app on every page

**Every page has at least one real screenshot of the running VitNode app, or a live `Preview`.** Pick the visual by what the page documents:

| Page documents | Show |
| --- | --- |
| A UI component from `@vitnode/core` | `<Playground name="…" type={{…}} />` under `## Preview`: live preview, presets showing the variants, generated code and the props table with controls. `type` is the `TypeTable` object, kept inline so `.md`/llms output lists every prop; the main component gets no separate `TypeTable` and no `<Preview>` that only shows one prop value. Extra `<Preview>`s are for composition the playground can't show |
| An AdminCP, ModCP, or member workflow | Screenshots of the screens the reader uses, beside the steps they illustrate |
| An API, hook, event, config option, or CLI command | A screenshot of where its result appears in the app: the rendered page, the AdminCP setting it controls, the notification, the email preview, or the state after the action |
| An overview | A screenshot of the feature as members or admins meet it |
| A third-party setup step (OAuth app, captcha console) | A real capture of that provider's console |

Rules:

- **Only real captures.** Refresh older images when controls, labels or examples differ from the current app. Never generate, draw, or fabricate a screenshot, mockup, diagram, or illustration, and don't claim a capture you didn't take. A code block or text diagram is not a substitute for the image.
- **WebP only.** Every image under `docs` is `.webp`. No PNG, JPG, GIF, or SVG files.
- When a page truly has no screen in the app to show, say so in your report and ask; don't fill the gap with a drawing.
- When you touch a page that has no visual, or one with a PNG, JPG, SVG, or non-app image, fix it in the same change.

### Capture

1. Start the app with `bun run docker:dev` and `bun run dev` (web on `:3000`, AdminCP at `/admin`) and sign in with the seeded admin account. Use the Playwright browser tools. Never guess credentials.
2. Prepare harmless demo data first. Never show personal data, tokens, cookies, private URLs, or real user records.
3. Walk through the workflow and capture the state the text describes. Wait for fonts, images, data, and animations to settle. Dismiss unrelated overlays and hover states.
4. Use a consistent viewport, light theme, English locale, and a 2x device scale factor. Capture the relevant panel with enough surrounding UI to orient the reader. Add a mobile capture only when mobile behavior matters, and a second image only for a distinct state.
5. Save next to the page as descriptive kebab-case `.webp`. Reuse an existing capture by relative import when the same state illustrates a linked guide and its API. If the tool writes PNG, convert with `sharp` (in the repo's Bun store) at `webp({ quality: 90, effort: 6 })`, or lossless when small text blurs, then delete the PNG.
6. Open each saved WebP and retake it if labels are unreadable, content is clipped, or unrelated loading or error states show.
7. When replacing an existing image, update its import and delete the old file once no page references it.

If the app, data, or browser tools are unavailable, finish the text and report each missing capture with its exact prerequisite. Never commit placeholders or broken image references.

### Render

```mdx title="docs/dev/notifications/index.mdx"
import { ImgDocs } from '@/components/fumadocs/img'
import bell from './notifications-bell.webp'

<ImgDocs alt="The notification bell open with two unread notifications" src={bell} />
```

- Write alt text that names what the image shows and the state it proves.
- `withoutBackground` drops the gradient frame and allows a wider image. `className` and `imgClassName` style the frame and the image.
- `ImgDocs` wraps Fumadocs `ImageZoom`, so imported images get their dimensions and zoom.

## 7. Verify and finish

- Walk through the guide in order from only its stated prerequisites, ideally from a fresh plugin and database state, so a fully configured demo can't hide missing setup. Run the examples when the environment allows.
- Run `bun run lint` (it checks code formatting, not MDX, so match the formatting of nearby pages) in the public repository. With access to `vitnode-prod`, preview the matching public revision there and check the changed page for headings, table of contents, steps, tabs, code copy buttons, images, previews, internal links, and a narrow screen.
- In the rendered site, check `/docs/<page>.md` for a changed page when it uses tabs, steps, or images.
- Confirm the page has a real screenshot or `Preview`, that every image is `.webp`, and that every import resolves.
- Do a brevity pass: one outcome, no repetition. Split independent workflows or reference material instead of deleting useful detail.
- Report changed pages, captured screenshots, the checks you actually ran, and anything unresolved. Keep source inspection, CI results, local checks, and browser walkthroughs apart; a green build doesn't prove the tutorial works.

## Site-level and SEO work

- Read `references/docs-site.md` when the task touches docs-site infrastructure, rendering, copy/export, metadata, sitemaps, or crawler access.
- Read `references/seo-review.md` only for a requested SEO or AI-readiness audit. Don't crawl, install audit tools, or research competitors for an ordinary MDX edit, and never promise rankings or AI citations.

## Completion checklist

- [ ] One concrete outcome in plain language, opening answers the main question, no repetition.
- [ ] Matches current code, names, permissions, and UI labels.
- [ ] At least one real app screenshot (WebP, `ImgDocs`) or live `Preview`, with no generated or drawn images.
- [ ] Every step and check works from the declared prerequisites, with every helper and record accounted for.
- [ ] Examples have file paths and expected results, and call VitNode routes with `fetcher` or `rawFetcher`.
- [ ] Ends at the last useful detail, without a recap or next-page link.
- [ ] Independent workflows and reference material split into linked pages, with URLs, `meta.json`, and links updated.
- [ ] Lint passes and the rendered page, Markdown export, links, and images were checked. Any skipped check or missing capture is reported.
