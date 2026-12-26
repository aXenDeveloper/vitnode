---
name: typography-details
description: "Set text like a typesetter instead of a typewriter — curly quotes and apostrophes in the page's own language (“ ” ’, „ “ in German, « » with narrow no-break spaces in French), primes for feet and minutes (5′11″), en dashes in ranges with no spaces (10–20, 9:00–17:30, Mon–Fri), em dashes for breaks, a true minus sign (−12%, which matches the plus sign's width where a hyphen is a third narrower), the ellipsis character, × instead of x in 2× and 1920×1080, no-break spaces that keep a number with its unit, month, AM/PM or No.; text-wrap balance on headings so a title never ends on one word, text-wrap pretty on paragraphs so no paragraph ends on a widow, opening quotes that hang into the margin so the letters line up with the text edge (hanging-punctuation in Safari, a measured negative margin elsewhere); tabular figures wherever numbers are compared, stacked or change in place (tables, totals, prices in a list, timers, counters) and proportional ones for a single headline number; lining versus oldstyle figures, slashed zeros for codes, real small caps or none (font-synthesis: none), tracked all-caps with case-sensitive punctuation, ligatures on in text and off in code, font-feature-settings that add to the inherited features instead of wiping them, hyphenation only in narrow long-form columns with lang set and never in headings or buttons, overflow-wrap instead of break-all, superscripts that don't open the line, underlines that clear descenders. Ships a zero-dependency runtime (typeset for strings and the DOM, observe, hang, unwidow, features, audit) with CSS presets, and a checker that finds straight quotes and &apos; in copy, three dots, hyphens used as dashes and minus signs, x for ×, unbalanced headings, proportional digits in tables and prices, and feature, hyphenation and caps mistakes. Use when writing or reviewing any UI copy, landing page, pricing page, article, blog, docs, marketing site, email template, dashboard, table, receipt, invoice, timer or locale file, and whenever the user says the type \"looks default\", \"looks cheap\", \"feels unfinished\", \"the numbers don't line up\", \"the timer jitters\", \"a single word on the last line\", \"orphan\", \"widow\", \"rag\", \"dumb quotes\", \"smart quotes\", \"curly quotes\", \"apostrophe\", \"em dash\", \"en dash\", \"minus sign\", \"ellipsis\", \"non-breaking space\", \"nbsp\", \"tabular numbers\", \"tabular-nums\", \"font-variant-numeric\", \"font-feature-settings\", \"OpenType features\", \"ligatures\", \"small caps\", \"hanging punctuation\", \"text-wrap balance\", \"text-wrap pretty\", \"hyphenation\" or \"microtypography\"."
---

# Typography details

Most interfaces are typed, not typeset. The headline wraps and leaves "finished" alone on the second line. The marketing copy says "Don't" with a typewriter tick, because `react/no-unescaped-entities` complained and someone wrote `&apos;`. The pricing card says "10-50 seats" and "-20%" with the same short hyphen, "2x faster" with a letter x, and "Loading..." with three periods that can break across lines. The billing summary is right-aligned, but in Inter a 1 is 0.36em wide and an 8 is 0.58em, so $111.10 and $3,024.79 don't share a decimal point and the column zigzags. The countdown jiggles left and right every second. A pull quote starts with a quote mark, so its first letter sits a third of an em inside the paragraph edge above it. None of it is wrong enough to file a bug. All of it is why the product looks like a template.

This skill makes text come out set, not typed: **the right character for every mark, lines that break where a reader would break them, figures that align wherever numbers are compared, and the font's own features instead of the browser's fakes — applied once, in CSS and in one normalizer, so nobody has to remember them.**

It owns the details between the type scale and the words: characters, spacing, wrapping, figures and OpenType features. The scale itself (sizes, line heights, tracking by size, the measure) is type-system's; formatting numbers, dates and currencies with `Intl` is data-formatting's; the words are ux-writing's and the casing ui-casing's; how a table sorts and resizes is table-behaviors'; rolling a number is text-motion's.

## The details

### Characters

| Typed | Set | Rule | In Inter |
| --- | --- | --- | --- |
| `"quote"` `'quote'` | “quote” ‘quote’ | The language's own pair: „Anführung“ (de), « citation » with U+202F inside (fr), 「引用」 (ja) | `"` 0.40em, a vertical tick; `“` 0.34em, a comma shape |
| `don't` `'90s` `rock 'n' roll` | don’t ’90s rock ’n’ roll | The apostrophe is always U+2019, in every language, and it points the same way at the start of a word | `'` 0.25em → `’` 0.19em |
| `5'11"` `30"` | 5′11″ 30″ | Primes (U+2032, U+2033) after a number for feet, inches, minutes, seconds | |
| `10-20` `9:00-17:30` `Mon-Fri` | 10–20 9:00–17:30 Mon–Fri | En dash (U+2013), no spaces, for every range of numbers, times, days and months | hyphen 0.43em, en dash 0.50em |
| `word -- word` `Billing - Settings` | word — word, Billing – Settings | One style per product: closed em dash (U+2014, "word—word") or spaced en dash ("word – word"). Never a spaced hyphen | em dash 1.00em |
| `-12%` `-$40` | −12% −$40 | Minus sign U+2212 for negatives you display. It is the plus sign's width and height, so +4 and −4 line up | hyphen 0.43em vs minus and plus 0.63em |
| `Loading...` | Loading… | Ellipsis U+2026: one character, never broken across lines, read as one pause | same width in Inter; tighter in most fonts |
| `2x` `1920x1080` | 2× 1920×1080 | Multiplication sign U+00D7 between numbers and after a factor | `x` 0.51em, sits on the x-height; `×` 0.63em, on the math axis |
| `10 MB` `Dec 20` `10:30 AM` `No. 5` | 10 MB (no-break) | U+00A0 between a number and its unit, a month and its day, a time and AM/PM, No./p./Fig. and their number, so a line never ends between them | U+00A0 0.25em, same as a space |
| `+/-` `->` | ± → | The real signs | |

The apostrophe and the closing single quote are the same character (U+2019); the opening single quote (U+2018) is only for quotes. Use U+202F (narrow no-break space, 0.15em in Inter) only where a language asks for it (French before ; : ! ? and inside « »); everywhere else in UI, U+00A0 is safer, since U+202F's width varies by font.

### Wrapping

| Text | Wrap | Why |
| --- | --- | --- |
| Headings, card and dialog titles, captions, legends, short centered text | `text-wrap: balance` | Lines of even length, so a two-line title never ends on one word. Chrome balances up to 6 lines, Firefox up to 10; longer text wraps normally |
| Paragraphs, list items, descriptions, figcaptions, table cells | `text-wrap: pretty` | The last line is never a single short word, and the last four lines rag more evenly. Chrome 117+, Safari 26+; elsewhere it is normal wrapping, so it costs nothing to set |
| A heading that must not reflow while it animates or streams | `text-wrap: wrap` | Balance re-runs on every change; leave it off text that's being typed or counted |
| Long-form text in a column under ~50 characters | `hyphens: auto` with `hyphenate-limit-chars: 6 3 3` | Words of 6+ letters, at least 3 before and after the break, at most 2 hyphens in a row. Needs `lang` on `<html>` |
| Headings, buttons, labels, links, navigation, table headers | `hyphens: manual` | "Set-/tings" reads as two words |
| URLs, hashes, emails and tokens in user content | `overflow-wrap: anywhere` | Breaks a word only when it can't fit; `word-break: break-all` breaks every word at any letter |

Balance picks the narrowest width that keeps the line count, so a balanced heading leaves space on its right; that's correct. Don't balance paragraphs: every line is cut to the average and the block turns into a narrow ragged column.

### Figures

| Where | Figures | CSS |
| --- | --- | --- |
| Tables, totals, invoices, prices stacked in a list, timers, countdowns, counters, progress, stock tickers, anything that changes in place | Tabular | `font-variant-numeric: tabular-nums` |
| One headline number: the price on a pricing card, a hero stat | Proportional | `font-variant-numeric: proportional-nums` (Inter's default) |
| Running text | Proportional, lining in UI fonts; oldstyle in long-form serif text that has them | `oldstyle-nums` only where the font ships `onum` |
| Order numbers, OTPs, API keys, anything read back aloud | Tabular with a slashed zero | `tabular-nums slashed-zero` |
| Recipes, measurements | Real fractions from the font | `diagonal-fractions` (1/2 → ½ in the glyphs, the text stays 1/2) |

The numbers, in Inter: every tabular digit is 0.645em; proportional digits run from 0.362em (1) to 0.618em (4). "1111" is 1.45em and "8888" is 2.33em, so at 14 px two right-aligned totals end 12 px apart where their decimal points should meet, and a seconds counter going from 21 to 20 moves everything after it by a quarter em. Tabular figures cost width: "$1,240" grows from 2.98em to 3.46em, which is why a lone headline price stays proportional.

Decimal alignment comes from three things together: tabular figures, the same number of decimals in every row, and right alignment. Signs, currency symbols and units go on the left or in their own column, or they break it.

### Features

| Feature | Use | Don't |
| --- | --- | --- |
| Kerning | Always: `font-kerning: normal` (with `auto`, a browser may skip it on small text) | `text-rendering: optimizeLegibility` on the whole page to get it; it's slow on long pages and buggy on Android |
| Standard ligatures (fi, fl) | On in text (the default) | In code (`font-variant-ligatures: none`). Chrome turns them off by itself in letter-spaced text |
| Discretionary ligatures | Never in UI | |
| Case-sensitive forms (`case`) | In all-caps and small-caps labels: hyphens, brackets, colons and @ rise to the capitals | |
| Small caps (`smcp`, `c2sc`) | Acronyms in long-form text, only with a font that has them, tracked +0.05em | With a font that doesn't: the browser shrinks capitals and their strokes come out thin. `font-synthesis: none` shows full capitals instead |
| Stylistic sets and character variants (`ss01`, `cv11`) | Declared once on `:root` | Redeclared per component: `font-feature-settings` replaces the inherited list, it doesn't add to it |
| Optical size | `font-optical-sizing: auto` (Inter 4's `opsz` axis tightens display sizes by itself) | |
| Faux bold and italic | Never: `font-synthesis: none`, and load every weight and style you use | |

All-caps labels get letter-spacing: +0.06em at 11–14 px, +0.04em above 18 px, +0.1em at 10 px. Capitals were spaced to sit next to lowercase letters, so a row of them crowds.

## The style

- **Copy is typed once and set by code.** Nobody remembers U+2019. Run `typeset()` where copy enters the product (the i18n loader, the CMS fetch, the Markdown pipeline, a build step for static strings) and `observe()` where it arrives late (chat, comments). Authors keep typing `"` and `--`; readers never see them.
- **The source can hold the real characters.** UTF-8 JSX, JSON and HTML take “ ” ’ – — − … × directly, with no escaping: `react/no-unescaped-entities` only forbids the straight `'` and `"`, and the fix it suggests (`&apos;`) renders the same typewriter tick. Type `’`, or turn the rule's `forbid` list into a nudge toward it.
- **The language picks the quotes.** `lang` on `<html>` (and on any block in another language) decides the pair, the hyphenation dictionary and French spacing. The runtime reads the closest `lang`. The apostrophe never changes.
- **Ranges are closed, breaks are consistent.** 10–20 and Mon–Fri take no spaces. Pick one sentence-break style for the product — "a—b" or "a – b" — and let `typeset({ dashes })` enforce it. "From 10 to 20" and "between 10 and 20" never take a dash.
- **A number is never alone at the end of a line.** No-break space between it and its unit, its month, its AM/PM, its "No.". "14.2 GB" broken as "14.2 / GB" reads as two facts.
- **Headings balance, paragraphs pretty.** Set both once, globally. A heading that ends on one word, or a paragraph that ends on one short word, looks unedited at any size, and fixing it by hand with `<br>` breaks on the next screen width.
- **Quotes hang, bullets hang, letters line up.** The opening quote of a pull quote or blockquote sits outside the text edge (it is 0.34em wide at the quote's size, plus its kerning), so the first letter lines up with the paragraph above. `list-style-position: outside` already hangs bullets; keep it.
- **Figures line up wherever the eye compares them.** Tabular in every column, total, timer and counter; proportional for a single big number and in running text. Never tabular on `body`: years and counts in sentences get gappy.
- **The minus is a display character.** Show −12; keep `-12` in `value`, `data-value`, CSV exports and anything a program parses. `Intl.NumberFormat` gives a hyphen-minus in `en-US`, so replace the `minusSign` part from `formatToParts()` for display.
- **Features add, never replace.** Use `font-variant-numeric`, `-ligatures`, `-caps`, `-position` wherever they exist: they combine with whatever is inherited. Keep `font-feature-settings` for stylistic sets, set once in `--td-features`, and repeat that variable when a rule adds one: `font-feature-settings: var(--td-features), "case"`.
- **Real or nothing.** Small caps, bold, italic, superscripts and fractions come from the font or not at all. `font-synthesis: none` stops the browser inventing them.
- **Caps are tracked and raised.** `text-transform: uppercase` always comes with letter-spacing and `"case"`.
- **Hyphenate only where it helps.** Narrow long-form columns, with `lang` set, with limits. Never headings, buttons, labels, links, code or table headers. Justified text without hyphenation gets rivers; set it ragged instead.
- **Code shows what was typed.** No ligatures, no stylistic sets, no hyphens, no smart quotes. The runtime skips `code`, `pre`, `kbd`, `samp`, fields and `[data-typeset="off"]`.
- **Small things that open the line.** `sup, sub { line-height: 0 }`, so a footnote mark or ® doesn't push its line down. Underlines at `text-underline-offset: 0.2em`, `text-decoration-thickness: max(1px, 0.06em)`, with skip-ink.

## Workflow

### 1. Find what is typed, not typeset

```bash
node <this-skill>/scripts/check-typography-details.mjs src
```

It reads the copy the way a person sees it (JSX and HTML text, UI props like `title`, `label` and `placeholder`, toasts and confirms, ternaries in JSX, locale JSON, YAML and `.po` files) and runs the runtime's own `typeset()` over each piece, so every copy finding shows the fix: `Don't worry -- you can → Don’t worry — you can`. Then the CSS: headings without balance, tables and prices without tabular figures, `font-feature-settings` that drops the root's features, hyphenation without `lang` or on headings, `break-all` on prose, uppercase without tracking. `✗` is almost certainly a problem; `?` needs a look in context. Read every finding before changing anything.

In the browser, `audit()` lists the same misses in rendered text (CMS content, translations, what the server sent), which a static scan can't see.

### 2. Write the typesetting sheet

One short block in the project's design docs or tokens file. Decide each line, then never decide it again:

- language and quotes (`en`: “ ” ‘ ’), the sentence dash style (closed em or spaced en);
- where `typeset()` runs (i18n loader, CMS, Markdown, build step) and where `observe()` runs;
- headings balance, paragraphs pretty;
- which elements get tabular figures (tables, totals, timers, counters) and which stay proportional (hero numbers);
- the font's features in `--td-features`, caps tracking, small caps yes or no;
- hyphenation on or off, and where.

### 3. Bring in the runtime and the CSS

Copy `scripts/typography-details.js` and `scripts/typography-details.css` into the project (e.g. `src/lib/`) so it doesn't depend on this skill being installed. The JS is one ES module with no dependencies (about 21 KB of commented source, 8 KB gzipped); `typeset()` on a string is pure and runs anywhere (Node, edge, a build script).

The CSS wraps every rule in `:where()`, so it has no specificity and any rule of the project's wins. In a design system, keep its tokens and copy the rules onto its base styles. In Tailwind:

```html
<h1 class="text-balance">…</h1>
<p class="text-pretty">…</p>
<table class="tabular-nums">…</table>
<span class="text-xs uppercase tracking-wider [font-feature-settings:var(--td-features),'case']">Most popular</span>
<span class="font-mono tabular-nums slashed-zero">ORD-20391</span>
```

### 4. Wire it

```js
import { typeset, observe, hang } from "./lib/typography-details.js";

// copy, where it enters: once per string, not per render
const messages = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, typeset(v, { lang: "en" })]));
const post = { ...cms, title: typeset(cms.title), body: typeset(cms.body) };      // plain text fields

// HTML that is already rendered: text nodes only, code and fields skipped
typeset(document.querySelector("article"));
const stop = observe(chatList, { lang: document.documentElement.lang });         // messages as they arrive

// a pull quote: its opening mark outside the text edge
document.querySelectorAll("blockquote, .pull-quote").forEach(q => hang(q));
```

```js
// numbers: format with Intl, then a true minus for display
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const display = n => money.formatToParts(n).map(p => p.type === "minusSign" ? "−" : p.value).join("");
```

**React** (and other frameworks): run `typeset()` on strings, not on rendered DOM, so React's text and the screen agree. In an i18n setup, typeset the message catalog once at load (or at build), and the components never change. For Markdown and MDX, use `remark-smartypants` or markdown-it's `typographer: true` for quotes and dashes, then `typeset()` over the result for minus, ×, ranges and no-break spaces (it's idempotent). Never typeset inside `useEffect` on every render: it would rewrite text nodes React owns. `observe()` is for content React doesn't render (a CMS block in `dangerouslySetInnerHTML`, a third-party widget).

### 5. Verify

- **Read it at the size it ships.** Headings at every breakpoint: no last line with one word. Paragraphs: no last line with one short word (in Chrome or Safari 26; elsewhere `pretty` falls back).
- **Quotes and dashes.** Search the rendered page for `'`, `"`, `...`, ` - `, `--`: `audit()` does it and lists the element. Check one string in each locale for its quotes.
- **Figures.** Every numeric column's decimal points on one vertical line; a timer left running for 10 s doesn't move horizontally; totals right-aligned to the same edge.
- **Hanging.** A pull quote's first letter lines up with the paragraph edge above it to the pixel (`Range.getBoundingClientRect()` on the first letter against the paragraph's content box). In Safari the native `hanging-punctuation` does it; elsewhere `hang()`.
- **Copy and paste.** Copy a negative amount into a spreadsheet: the value attribute or export is still a hyphen-minus number.
- **Features.** A rule that adds `"tnum"` or `"case"` still shows the root's stylistic set (look at a distinctive glyph: Inter's `cv11` a).
- **Run the checker again** and report what's fixed and what's left as `?` on purpose.

State what you could not check (Safari's own `hanging-punctuation`, `text-wrap: pretty` in Safari 26, Firefox's wrapping, a screen reader's reading of − and …), rather than implying it was.

## Edge cases

- **Code, commands and data in copy.** `--help`, `v1.2-3`, ISO dates (2026-12-20), phone numbers (555-1234), SKUs (A1-23), hex (0x1F) and scores are left alone. Wrap code in `<code>`; mark anything else with `data-typeset="off"`.
- **Inches, feet and quoted numbers.** `5'11"` becomes primes, `"Top 10"` stays a quotation: a `"` after a digit is a closing quote when one is open.
- **Ambiguous apostrophes.** `'90s`, `'til`, `rock 'n' roll` start with an apostrophe (’), not an opening quote (‘); the runtime knows the common elisions. A quote that opens with a word like `'nice'` stays a quote.
- **ICU MessageFormat.** A straight `'` is an escape character in ICU; `’` is just text, so typeset catalogs avoid a class of escaping bugs. Typeset after compiling placeholders, or keep `'{'` escapes out of `typeset()` (run it per message, after formatting).
- **Inputs and editable text.** Never typeset a field's value as the user types; typeset on display. Search should match both forms: normalize quotes and dashes in the query and the index (`s.normalize("NFKC")` doesn't do it; map `’‘` → `'`, `“”` → `"`, `–—−` → `-`).
- **The minus in data.** `parseFloat("−12")` is `NaN`. Keep the machine value elsewhere (`data-value`, `value`, the API) and typeset only the label.
- **Screen readers.** At their default punctuation levels, screen readers treat curly quotes and dashes like their straight forms, so don't add `aria-label`s for punctuation. Check how yours reads − and … before relying on either for meaning.
- **Hyphenation dictionaries.** Every engine ships English; other languages vary by platform. `hyphens: auto` with a language the browser has no dictionary for does nothing, which is harmless.
- **Balance and animation.** `text-wrap: balance` re-wraps when the text changes, so a heading that streams in or counts up shifts its lines on every update. Set `text-wrap: wrap` while it changes and balance when it settles.
- **Pretty and long text.** Chrome only adjusts the last four lines of a paragraph; very long paragraphs cost nothing extra.
- **Tabular figures and fonts.** Most UI fonts (Inter, SF, Roboto, Geist) have `tnum`. A font without it ignores the property; check a column before relying on it, or use a font that has it for numbers.
- **Fractions.** `diagonal-fractions` changes how 1/2 is drawn, not the text, so it copies as 1/2. Typing ½ (U+00BD) is fine for the common ones; never fake fractions with `<sup>`.
- **RTL.** `hang()` measures the start edge in either direction. Arabic and Persian take « » (lang ar, fa); Hebrew takes “ ” by default here, so pass `quotes` per product if yours uses „ ”.
- **Hanging in Safari vs elsewhere.** Safari hangs natively (`hanging-punctuation: first last`). `hang()` uses that where `CSS.supports` says so and adds its own span only elsewhere, so don't also add a negative `text-indent` by hand.

## Runtime reference

```
typeset(string, opts) → string        pure, idempotent; safe in Node, builds and the edge
typeset(node, opts)   → number        text nodes (and title, alt, aria-label, placeholder) changed in place
  lang "en"        quote pair and French spacing (DOM: the closest [lang])
  quotes true      " ' → “ ” ‘ ’ ’, primes after digits, elisions ('90s, 'til, rock 'n' roll);
                   or your own four: quotes: "‘’“”" (British single-first), "„”‚’" (Hebrew)
  dashes "en"      " - " → " – " · "em": " - " and " — " → "—" · false: leave · "--" → "—" always
  ranges true      10-20, 9:00-17:30, 9am-5pm, $10-$20, Mon-Fri, January - June → en dash
  minus true       -12, -$40, (-3) → U+2212
  ellipsis true    ... → …          times true   2x, 1920x1080, 12 x $24 → ×
  arrows true      -> → →, +/- → ±
  spaces true      no-break space: number + unit, month + day, time + AM/PM, No./p./Fig./§ + number
  french true      with lang fr: U+202F before ; ! ? and inside « », U+00A0 before :
  attrs            attribute names to typeset on elements (default title, alt, aria-label, aria-description, placeholder)

observe(root, opts) → stop()          typeset now and every added or edited text after
hang(el, { force }) → undo()          opening quote or bracket outside the text edge; native where supported
unwidow(el, { max: 12, force }) → undo()   text-wrap: pretty, or a no-break space before a short last word
features(el, ...tags) → string        add OpenType features to the inherited ones: features(el, "tnum", ["liga", 0])
audit(root, { mark }) → [{ rule, what, text, el }]   straight quotes, three dots, dash and minus hyphens, x,
                                      headings without balance, numeric cells without tabular figures
quotesFor(lang) → [open, close, open2, close2]
PRESETS           heading, prose, ui, tabular, display, caps, smallcaps, code, id, fraction (style objects)
G                 the characters by name: apos, ldquo, rdquo, ndash, mdash, minus, hellip, times, nbsp, nnbsp…
DEFAULTS          the options above

CSS presets: .td-heading (balance), .td-pretty, .td-prose (pretty, hyphens with limits, hanging),
             .td-tabular, .td-display, .td-id, .td-fraction, .td-caps, .td-smallcaps, .td-code, .td-hang,
             .td-break / .td-url (overflow-wrap: anywhere), .td-nowrap, .td-sup
             element defaults inside :where(): h1–h6 balance, p/li/dd/figcaption/blockquote pretty, table/time/
             output/kbd tabular, code/pre no ligatures, sup/sub line-height 0, links' underline offset
tokens:      --td-features, --td-caps-tracking, --td-smallcaps-tracking, --td-underline-offset, --td-underline
```

## Checker reference

```
node scripts/check-typography-details.mjs [dirs…] [options]
  --only <rules>   comma separated: quotes, ellipsis, dashes, minus, times, units, wrap, numerals,
                   features, hyphens, caps
  --json           machine-readable output
  --check          exit 1 when there are ✗ findings (CI, pre-commit)
  --all            list every finding instead of folding more than 3 of a kind per file
```

It reads JSX/TSX, JS/TS, Vue, Svelte, Astro and HTML, CSS/SCSS/Less, `<style>` blocks, styled-components and `css` templates, and locale files (`.json`, `.yml`, `.po` under `locales/`, `i18n/`, `messages/`, `lang/` or named like `en.json`). It blanks `code`, `pre`, `kbd`, `samp`, comments and scripts before reading copy, skips `node_modules`, build folders, dot-folders, tests, stories and minified bundles, and imports `./typography-details.js` from its own folder (keep the two files together). It knows Tailwind's `text-balance`, `text-pretty`, `tabular-nums`, `tracking-*` and `hyphens-auto`, `font-variant-*` versus `font-feature-settings`, and the `lang` on `<html>`. It is a regex heuristic, not a parser: it can't see copy built at runtime, styles from a component library, or what a CMS will send (use `audit()` in the browser for those), and it reports code-built negatives and caps without tracking as `?`. Confirm each finding in context.
