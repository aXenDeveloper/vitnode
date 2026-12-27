# Documentation site

Read this when the task touches docs-site infrastructure, rendering, copy/export, metadata, sitemaps, or crawler access. Routine MDX writing uses what exists. Report a missing capability instead of rebuilding the site, and don't add marketing features, RSS, or auth-dependent CTAs to docs work.

All `apps/web/` paths below are in the private `vitnode-prod` repository. The public `docs/` folder contains the MDX, screenshots and sidebar metadata.

## What already exists

| Capability | Where |
| --- | --- |
| Page rendering and MDX components | `apps/web/src/docs/page-content.tsx`, `mdx-components.tsx` |
| Prerendered docs paths | `apps/web/src/docs/prerender.ts` |
| Single page as Markdown (`/docs/<page>.md`) | `apps/web/src/routes/docs.{$}[.]md.ts` |
| `Accept: text/markdown` redirect to the `.md` twin | `apps/web/src/docs/markdown-negotiation.ts` |
| Agent index and full export | `apps/web/src/routes/llms[.]txt.ts`, `llms-full[.]txt.ts` |
| **Copy Markdown** button and **Open in** menu | `apps/web/src/docs/page-header.tsx` |
| Copy implementation prompt | `apps/web/src/docs/implementation/` |
| Redirects for moved or renamed pages | `apps/web/src/docs/redirects.ts` (`MOVED_SECTIONS`, `RENAMED_PAGES`) |
| Sitemap | `apps/web/src/docs/sitemap.server.ts` |
| Structured data (JSON-LD) | `apps/web/src/docs/structured-data.ts` |
| Screenshots | `apps/web/src/components/fumadocs/img.tsx` (`ImgDocs`, wraps Fumadocs `ImageZoom`) |
| Live component previews | `apps/web/src/docs/preview.tsx` + `apps/web/src/docs/examples/*.tsx` |

Read the file before changing behavior. Keep these working when you change anything nearby.

## Copy and export

- Code blocks keep a keyboard-accessible copy button with visible success feedback, copying runnable code without line numbers or highlight annotations.
- The Markdown export must carry the page's meaning: steps become headings and instructions, tabs keep every labeled alternative, callouts keep their message, and images keep alt text and a resolvable absolute source. Strip renderer-only markup and anything private.
- After changing export code, test one page with steps, tabs, code, and images through `/docs/<page>.md`, `/llms-full.txt`, and the Copy Markdown button.

## Readability, accessibility, and motion

- Keep page text and navigation links in server-rendered HTML. Closed sidebar groups stay in the HTML, hidden accessibly and unfocusable, with correct expanded state.
- One rendered H1 (the frontmatter title), a logical heading order, descriptive link text, and code readable on narrow screens.
- No scroll-triggered reveals, scroll hijacking, parallax, auto-advancing carousels, or intro animations. Content is visible immediately. Respect reduced motion for necessary feedback.
- Never disable pointer events or text selection on real content or previews.

## Performance

- Keep docs prerendered and static. Don't add client JavaScript to static content.
- `ImgDocs` with an imported `.webp` reserves the image's dimensions. Keep screenshots compressed WebP with readable text. Lazy-load below-the-fold images and preload only what is above the fold.
- `Preview` examples load lazily, and `preloadServerRenderedExamples` loads server-rendered ones before hydration to avoid layout shift. Keep that path when touching previews.
- Check changed pages for layout shift, a readable first render, and unnecessary requests.

## SEO and AI discovery

- Unique title and description per page, a canonical HTML URL, and crawlable internal links. Don't enforce character quotas or promise a particular snippet.
- A direct request to a deep link returns the full page with status 200, not an empty shell, soft 404, or login page.
- After moving or splitting pages, add redirects in `redirects.ts` and check that redirects, canonical tags, the sitemap, and status codes agree. Use real modification dates.
- Structured data must match visible content. Don't invent ratings, authors, dates, or FAQs.
- `llms.txt` is a discovery index built from real public pages. It doesn't replace HTML, robots rules, or the sitemap and isn't a ranking factor.
- Before changing `robots.txt`, bot rules, or CDN/WAF behavior, check current official crawler guidance. Search retrieval (OAI-SearchBot) and model training (GPTBot) are separate decisions; never broaden training access as a side effect of SEO work.
- Confirm changes with direct HTML and Markdown requests, metadata inspection, link checks, and the build. A passing check doesn't guarantee indexing or citation.

References for verification, not text to copy into docs:

- https://developers.google.com/search/docs/fundamentals/seo-starter-guide
- https://developers.google.com/search/docs/appearance/ai-features
- https://developers.openai.com/api/docs/bots
