#!/usr/bin/env node
// check-typography-details.mjs — find the copy and the CSS that are typed instead of typeset:
// straight quotes and apostrophes in UI text (and the &apos; that react/no-unescaped-entities taught
// everyone), three dots instead of …, hyphens used as dashes, in ranges and as minus signs, x for ×,
// numbers that can break away from their unit, headings with no text-wrap: balance, tables, prices
// and timers with proportional digits, font-feature-settings that wipe out the inherited features,
// hyphenation with no lang or on headings and buttons, word-break: break-all on prose, and all-caps
// labels with no tracking.
//
// The copy rules run the skill's own typeset() (./typography-details.js) over every piece of copy
// they find, so the checker and the normalizer never disagree, and each finding shows the fix.
//
// Zero dependencies. Heuristic, not a parser: treat the output as a first pass that a human
// (or Claude) confirms in context.
//
//   node check-typography-details.mjs [dirs…] [--only rule,rule] [--json] [--check] [--all]
//
// --only    run some rules: quotes, ellipsis, dashes, minus, times, units, wrap, numerals,
//           features, hyphens, caps
// --json    machine-readable output
// --check   exit 1 when there are ✗ findings (for CI / pre-commit)
// --all     list every ? finding instead of folding them per file

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const { typeset } = await import(path.join(here, 'typography-details.js'));

// ---------- args ----------
const argv = process.argv.slice(2);
const opt = { dirs: [], only: null, json: false, check: false, all: false };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--only') opt.only = new Set(argv[++i].split(',').map(s => s.trim()));
  else if (a === '--json') opt.json = true;
  else if (a === '--check') opt.check = true;
  else if (a === '--all') opt.all = true;
  else opt.dirs.push(a);
}
if (!opt.dirs.length) opt.dirs.push('.');
const RULES = ['quotes', 'ellipsis', 'dashes', 'minus', 'times', 'units', 'wrap', 'numerals', 'features', 'hyphens', 'caps'];
const on = r => !opt.only || opt.only.has(r);

// ---------- file walk ----------
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'out', 'coverage', 'vendor', '.svelte-kit',
  '.nuxt', '.turbo', '.cache', '.output', '.vercel', '__snapshots__', '__tests__', '__mocks__', 'storybook-static', 'fixtures', 'test', 'tests', 'e2e']);
const CODE = new Set(['.html', '.htm', '.jsx', '.tsx', '.js', '.ts', '.mjs', '.vue', '.svelte', '.astro']);
const STYLE = new Set(['.css', '.scss', '.less', '.pcss']);
const LOCALE_DIR = /(^|[\\/])(locales?|i18n|lang|langs|messages|translations|intl|l10n)([\\/]|$)/i;
const LOCALE_FILE = /^(?:[a-z]{2,3}(?:[-_][A-Za-z]{2,4})?|messages|strings|translations?|copy)\.(json|ya?ml|po)$/;
const files = [], pkgs = [];
function walk(p, top) {
  let st; try { st = fs.statSync(p); } catch { return; }
  if (st.isDirectory()) {
    const b = path.basename(p);
    if (!top && (SKIP_DIRS.has(b) || b.startsWith('.'))) return;
    for (const f of fs.readdirSync(p)) walk(path.join(p, f));
    return;
  }
  const ext = path.extname(p).toLowerCase(), base = path.basename(p);
  if (base === 'package.json') { try { pkgs.push(JSON.parse(fs.readFileSync(p, 'utf8'))); } catch {} return; }
  const locale = /\.(json|ya?ml|po)$/.test(ext) && (LOCALE_DIR.test(path.dirname(p)) || LOCALE_FILE.test(base)) && !/package|tsconfig|composer|manifest|schema|lock/i.test(base);
  if (!CODE.has(ext) && !STYLE.has(ext) && !locale) return;
  if (/\.min\.|\.d\.ts$|\.test\.|\.spec\.|\.stories\.|\.config\.|^typography-details\.(js|css)$|^check-[\w-]+\.mjs$/.test(base)) return;
  const src = fs.readFileSync(p, 'utf8');
  if (src.length > 600_000 || src.split('\n', 5).some(l => l.length > 3000)) return;   // bundles, minified
  files.push({ file: p, ext, src, style: STYLE.has(ext), locale });
}
opt.dirs.forEach(d => walk(d, true));

// ---------- helpers ----------
function lines(f) { if (!f.nl) { f.nl = [0]; for (let i = 0; i < f.src.length; i++) if (f.src.charCodeAt(i) === 10) f.nl.push(i + 1); } return f.nl; }
function lineAt(f, i) { const nl = lines(f); let lo = 0, hi = nl.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; nl[m] <= i ? lo = m : hi = m - 1; } return lo + 1; }
const clip = (s, n = 72) => { s = s.replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 3) + '…' : s; };
const blank = s => s.replace(/[^\n]/g, ' ');
const show = s => s.replace(/\u00A0/g, '⍽').replace(/\u202F/g, '˽');
function tagAt(src, i) {
  let k = i + 1, depth = 0;
  for (; k < src.length; k++) {
    const c = src[k];
    if (c === '"' || c === "'") { if (depth) continue; const j = src.indexOf(c, k + 1); if (j < 0) break; k = j; continue; }
    if (c === '{') depth++; else if (c === '}') depth--;
    else if (c === '>' && depth <= 0) break;
  }
  const raw = src.slice(i, k + 1), name = raw.match(/^<([\w.:-]+)/)?.[1] ?? '';
  return { name, attrs: raw.slice(name.length + 1, -1), end: k + 1, self: /\/\s*>$/.test(raw) };
}
function inner(src, t, cap = 4000) {
  if (t.self) return '';
  const re = new RegExp(`<(/?)${t.name.replace(/[.$]/g, '\\$&')}\\b[^>]*?(/?)>`, 'g'); re.lastIndex = t.end; let depth = 1, m;
  while ((m = re.exec(src)) && m.index - t.end < cap) { if (m[1]) { if (--depth === 0) return src.slice(t.end, m.index); } else if (!m[2]) depth++; }
  return src.slice(t.end, t.end + Math.min(cap, 800));
}
const classes = attrs => [...attrs.matchAll(/(?:class|className|:class)\s*=\s*(?:"([^"]*)"|'([^']*)'|\{([\s\S]*?)\}(?=\s|\/?$))/g)].map(m => m[1] ?? m[2] ?? m[3] ?? '').join(' ');
const decl = (body, prop) => { const m = body.match(new RegExp(`(?:^|[;{\\s])${prop}\\s*:\\s*([^;]+)`)); return m ? m[1].trim().replace(/\s*!important$/, '') : null; };

/* CSS → flat rules { sels, body, at, media } with nesting resolved, for .css, .scss, .less,
   <style> blocks and styled-components / css`` templates */
function splitSel(s) { const out = []; let d = 0, cur = ''; for (const c of s) { if (c === '(' || c === '[') d++; if (c === ')' || c === ']') d--; if (c === ',' && !d) { out.push(cur.trim()); cur = ''; } else cur += c; } if (cur.trim()) out.push(cur.trim()); return out; }
function parseCss(text, offset, scss) {
  let t = text.replace(/\/\*[\s\S]*?\*\//g, blank);
  if (scss) t = t.replace(/(^|[^:"'\\])\/\/[^\n]*/g, (m, p) => p + ' '.repeat(m.length - p.length));
  t = t.replace(/#\{[^}]*\}/g, m => 'x'.repeat(m.length));
  const out = [], stack = []; let buf = '', at = 0;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === '"' || c === "'") { const j = t.indexOf(c, i + 1); if (j < 0) break; if (!buf.trim()) at = i; buf += t.slice(i, j + 1); i = j; continue; }
    if (c === '{') { const pre = buf.trim(); stack.push({ pre, at: offset + at, body: '', rule: !pre.startsWith('@') && !stack.some(f => /^@(-\w+-)?keyframes|^@font-face/.test(f.pre)) }); buf = ''; continue; }
    if (c === ';') { if (stack.length) stack.at(-1).body += buf + ';'; buf = ''; continue; }
    if (c === '}') {
      const f = stack.pop(); if (!f) { buf = ''; continue; }
      f.body += buf; buf = '';
      if (f.rule && f.pre) {
        let sels = [''];
        for (const g of [...stack.filter(s => s.rule), f]) {
          const next = [];
          for (const p of sels) for (const s of splitSel(g.pre)) next.push(!p ? s.replace(/&/g, '') : s.includes('&') ? s.replace(/&/g, p) : `${p} ${s}`);
          sels = next.slice(0, 60);
        }
        out.push({ sels, sel: sels.join(', '), body: f.body, at: f.at, media: stack.filter(s => /^@media/.test(s.pre)).map(s => s.pre).join(' ') });
      }
      continue;
    }
    if (!buf.trim() && /\S/.test(c)) at = i;
    buf += c;
  }
  return out;
}
function cssOf(f) {
  if (f.css) return f.css;
  if (f.locale) return f.css = [];
  const scss = /\.(scss|less)$/.test(f.ext);
  if (f.style) return f.css = parseCss(f.src, 0, scss);
  const out = [];
  for (const m of f.src.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)) out.push(...parseCss(m[1], m.index + m[0].indexOf(m[1]), /lang=["'](scss|less)/.test(m[0])));
  for (const m of f.src.matchAll(/\b(?:styled(?:\.(\w+)|\([^)]*\))(?:\.attrs\([^`]*?\))?|css|createGlobalStyle)\s*`/g)) {
    const s = m.index + m[0].length, e = f.src.indexOf('`', s); if (e < 0) continue;
    const body = f.src.slice(s, e).replace(/\$\{[^}]*\}/g, x => '0'.repeat(x.length)), tag = m[1] ?? '_';
    out.push(...parseCss(`${tag}{` + body + '}', s - tag.length - 1, true));
  }
  return f.css = out;
}
const allCss = files.flatMap(f => cssOf(f).map(r => ({ ...r, f })));
const compound = s => s.split(/\s*[\s>+~]\s*/).pop() || '';
const markup = files.filter(f => !f.style && !f.locale && (/\.(jsx|tsx|html?|vue|svelte|astro)$/.test(f.ext) || /\.(js|ts|mjs)$/.test(f.ext) && /<\w[^>]*>[\s\S]*<\/\w+>|\/>/.test(f.src) && /return\s*\(?\s*</.test(f.src)));
const tw = pkgs.map(p => ({ ...p.dependencies, ...p.devDependencies }.tailwindcss)).find(Boolean);
const htmlLang = files.map(f => !f.style && f.src.match(/<html\b[^>]*\blang\s*=\s*\{?["'`]?([\w-]+)/)?.[1]).find(Boolean) ?? null;
const htmlTag = files.some(f => !f.style && /<html\b/.test(f.src));

// ---------- the copy: every piece of text a person reads ----------
/* JSX/HTML text between tags, UI string props, toasts and confirms, and locale files. Code, pre,
   kbd and samp are blanked first (offsets kept), and {…} expressions are cut out of the text. */
const UIPROP = 'title|label|placeholder|alt|aria-label|ariaLabel|description|helperText|helpText|hint|tooltip|heading|subtitle|subheading|caption|message|text|content|cta|summary|emptyText|emptyMessage|confirmText|cancelText|okText|submitText|buttonText|errorMessage|successMessage|body|headline|tagline|blurb';
const ENT = { '&apos;': "'", '&#39;': "'", '&#x27;': "'", '&quot;': '"', '&#34;': '"', '&#x22;': '"', '&hellip;': '…', '&mdash;': '—', '&ndash;': '–', '&rsquo;': '’', '&lsquo;': '‘', '&rdquo;': '”', '&ldquo;': '“', '&nbsp;': '\u00A0', '&amp;': '&', '&minus;': '−', '&times;': '×' };
const decode = s => s.replace(/&(?:apos|quot|hellip|mdash|ndash|rsquo|lsquo|rdquo|ldquo|nbsp|amp|minus|times|#39|#x27|#34|#x22);/g, m => ENT[m]);
const copy = [];   // { f, at, text, how, lang }
const langOfFile = f => f.src.match(/<html\b[^>]*\blang\s*=\s*["']([\w-]+)/)?.[1] ?? (f.locale && path.basename(f.file).match(/^([a-z]{2,3})(?:[-_]|\.)/)?.[1]) ?? (f.locale && f.file.match(/[\\/]([a-z]{2})(?:[-_][A-Z]{2})?[\\/]/)?.[1]) ?? htmlLang ?? 'en';
const CODEY = /[;=]|=>|&&|\|\||^\s*[)\].,]|\bconst\b|\breturn\b|\bfunction\b|\bimport\b|\bexport\b|\(\)|\$\{|^\s*\w+\s*\(/;
/* a template literal with its ${…} holes taken out: `Updated on ${date}` → "Updated on ·" */
function holes(t) { let out = '', d = 0; for (let i = 0; i < t.length; i++) { if (!d && t[i] === '$' && t[i + 1] === '{') { d = 1; i++; out += ' '; continue; } if (d) { if (t[i] === '{') d++; else if (t[i] === '}') d--; continue; } out += t[i]; } return out.replace(/\s+/g, ' ').trim(); }
function prose(s) { const t = s.trim(); return t.length > 1 && (/\p{L}{2}/u.test(t) || /(^|\s|\()-[$€£¥]?\d|\d-\d|\d ?x ?\d|\.\.\./.test(t)) && !/^[\w$.]+$/.test(t) && !/^(https?:|\/|\.\/|#|[\w-]+\.[a-z]{2,4}$)/.test(t); }

for (const f of files) {
  if (f.style) continue;
  const lang = langOfFile(f);
  if (f.locale) {
    if (/\.json$/.test(f.ext)) for (const m of f.src.matchAll(/"(?:[^"\\]|\\.)*"\s*:\s*"((?:[^"\\]|\\.)*)"/g)) {
      const v = m[1].replace(/\\"/g, '"').replace(/\\n/g, '\n');
      if (prose(v)) copy.push({ f, at: m.index + m[0].lastIndexOf(m[1]), text: v, how: 'locale', lang });
    } else if (/\.po$/.test(f.ext)) for (const m of f.src.matchAll(/^msgstr\s+"((?:[^"\\]|\\.)*)"/gm)) {
      if (prose(m[1])) copy.push({ f, at: m.index, text: m[1].replace(/\\"/g, '"'), how: 'locale', lang });
    } else for (const m of f.src.matchAll(/^\s*[\w.-]+\s*:\s*(["']?)(.+?)\1\s*$/gm)) {
      if (prose(m[2]) && !/^[|>]/.test(m[2])) copy.push({ f, at: m.index, text: m[2], how: 'locale', lang });
    }
    continue;
  }
  if (!markup.includes(f) && !/\.(js|ts|mjs|jsx|tsx)$/.test(f.ext)) continue;
  /* blank what is not copy, keeping every offset */
  let s = f.src
    .replace(/<!--[\s\S]*?-->/g, blank)
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, blank)
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(/(^|[\s;{}()])\/\/[^\n]*/g, (m, p) => p + blank(m.slice(p.length)))
    .replace(/<(script|style|code|pre|kbd|samp|var|textarea|Code|CodeBlock|Pre|Kbd|Highlight|SyntaxHighlighter|Snippet)\b[^>]*>[\s\S]*?<\/\1>/g, m => /^<script\b[^>]*type=["']module|^<script\b(?![^>]*src)/.test(m) && /\.html?$/.test(f.ext) ? m.replace(/^<script[^>]*>|<\/script>$/g, blank) : blank(m))
    .replace(/<\/?(code|pre|kbd|samp)\b[^>]*>/g, blank);
  if (markup.includes(f)) {
    /* text between tags */
    for (const m of s.matchAll(/>([^<>]+)</g)) {
      if (s[m.index - 1] === '=' || !/<\/?[\w.:-]*[^<]*$/.test(s.slice(Math.max(0, m.index - 400), m.index))) continue;   // an arrow (=>), not a tag
      let raw = m[1], at = m.index + 1;
      if (!/\.(html?)$/.test(f.ext) || /\{/.test(raw)) {
        let depth = 0, start = -1, out = '', stray = -1;
        for (let k = 0; k < raw.length; k++) {
          const c = raw[k];
          if (c === '{') { if (!depth++) start = k; continue; }
          if (c === '}') {
            if (!depth) { stray = k; out = ''; continue; }                                    // began inside an expression: keep only what follows it
            if (!--depth) {
              const e = raw.slice(start + 1, k).trim(), lit = e.match(/^(["'`])((?:(?!\1)[^\\]|\\.)*)\1$/);
              const text = lit && (lit[1] === '`' ? holes(lit[2]) : lit[2]);
              if (lit && prose(text)) copy.push({ f, at: at + start + 2, text, how: 'jsx-string', lang });
              /* the strings a ternary or && renders: {busy ? "Saving..." : "Save"} */
              else for (const b of e.matchAll(/(?:\?|:|&&|\|\|)\s*(["'`])((?:(?!\1)[^\\\n$])*)\1(?=\s*(?:[:)}]|$))/g))
                if (prose(b[2]) && /\s|^[A-Z]/.test(b[2]) && !/^[a-z-]+(\s+[a-z-:[\]/]+)*$/.test(b[2])) copy.push({ f, at: at + start + 1 + b.index, text: b[2], how: 'jsx-string', lang });
              out += ' ';
            }
            continue;
          }
          if (!depth) out += c;
        }
        if (stray >= 0) at += stray + 1;
        raw = out;
      }
      const t = decode(raw);
      if (!prose(t) || CODEY.test(t)) continue;
      copy.push({ f, at: at + Math.max(0, raw.search(/\S/)), text: t.trim(), how: 'text', lang, entity: /&(apos|#39|#x27|quot|#34);/.test(raw) });
    }
    /* UI attributes: title="…", placeholder={"…"} */
    for (const m of s.matchAll(new RegExp(`(?:^|\\s)(?::)?(${UIPROP})\\s*=\\s*(?:"([^"]*)"|'([^']*)'|\\{\\s*(["'\`])((?:(?!\\4)[^\\\\]|\\\\.)*)\\4\\s*\\})`, 'g'))) {
      const v = decode(m[2] ?? m[3] ?? m[5] ?? '');
      if (prose(v) && !/\$\{|\{\{/.test(v)) copy.push({ f, at: m.index + m[0].indexOf(m[1]), text: v, how: 'attr', lang });
    }
  }
  if (/\.(js|ts|mjs|jsx|tsx|vue|svelte|astro)$/.test(f.ext)) {
    /* object props and calls that end up on screen: { label: "…" }, toast("…"), confirm("…") */
    for (const m of s.matchAll(new RegExp(`(?:\\b(?:${UIPROP})\\s*:\\s*|\\b(?:toast(?:\\.\\w+)?|alert|confirm|prompt|notify|showToast|setError|setMessage|announce)\\(\\s*)(["'\`])((?:(?!\\1)[^\\\\\\n]|\\\\.)*)\\1`, 'g'))) {
      const v = m[2].replace(/\\(["'`])/g, '$1');
      if (prose(v) && !/\$\{/.test(v) && /\s/.test(v.trim())) copy.push({ f, at: m.index, text: v, how: 'string', lang });
    }
  }
}

// ---------- findings ----------
const found = [];
const add = (rule, f, at, sure, snippet, msg) => found.push({ rule, file: f.file, line: at == null ? 0 : lineAt(f, at), sure, snippet, msg });

/* each copy rule = one option of typeset(): run it alone and show what it would change */
const ALL_OFF = { quotes: false, dashes: false, ranges: false, minus: false, ellipsis: false, times: false, arrows: false, spaces: false, french: false };
const COPY_RULES = {
  quotes:   { o: { quotes: true }, sure: true, msg: c => c.entity ? 'a straight quote written as an entity (&apos; / &quot;) — react/no-unescaped-entities is satisfied, the reader still sees a typewriter mark. Type the real character: ’ “ ” (they need no escaping).' : 'straight quotes or apostrophes in copy: typewriter marks, not punctuation. Use ’ for apostrophes, “ ” and ‘ ’ for quotes (the language\'s own pair), ′ ″ for feet, inches and minutes.' },
  ellipsis: { o: { ellipsis: true }, sure: true, msg: () => 'three periods instead of the ellipsis character: they can break across lines, screen readers may read "dot dot dot", and in most fonts they sit wider and looser than …. Use … (U+2026).' },
  dashes:   { o: { dashes: 'en', ranges: true, arrows: true }, sure: true, msg: () => 'a hyphen doing a dash\'s job. Ranges take an en dash with no spaces (10–20, 9:00–17:30, Mon–Fri); a break in a sentence takes an em dash (—) or a spaced en dash ( – ); -- is a typewriter em dash.' },
  minus:    { o: { minus: true }, sure: true, msg: () => 'a hyphen as a minus sign: in Inter it is 0.43em wide against the plus sign\'s 0.63em and sits lower, so −12 and +12 don\'t line up and the sign looks like a dash. Use − (U+2212) for display; keep hyphen-minus in values a program parses.' },
  times:    { o: { times: true }, sure: true, msg: () => 'the letter x as a multiplication sign: 2x, 1920x1080. Use × (U+00D7), which sits on the math axis at the plus sign\'s width.' },
  units:    { o: { spaces: true }, sure: false, msg: () => 'a number and its unit (or its month, its AM/PM, its No.) joined by an ordinary space: a line can end between them and leave "MB" or "PM" alone on the next. Use a no-break space (U+00A0, &nbsp;) — typeset() does it.' },
};
const seenCopy = new Set();
for (const c of copy) {
  const key = c.f.file + ':' + c.at + ':' + c.text; if (seenCopy.has(key)) continue; seenCopy.add(key);
  for (const [rule, R] of Object.entries(COPY_RULES)) {
    if (!on(rule)) continue;
    const fixed = typeset(c.text, { ...ALL_OFF, ...R.o, lang: c.lang });
    if (fixed === c.text) continue;
    let i = 0; while (c.text[i] === fixed[i]) i++;
    const from = Math.max(0, i - 24), a = c.text.slice(from, from + 46), b = fixed.slice(from, from + 46);
    add(rule, c.f, c.at, R.sure, `${from ? '…' : ''}${clip(show(a), 46)} → ${clip(show(b), 46)}`, R.msg(c));
  }
}

/* minus in code that formats numbers: '-' + n, `-${n}` */
if (on('minus')) for (const f of files.filter(f => !f.style && !f.locale && /\.(js|ts|mjs|jsx|tsx|vue|svelte)$/.test(f.ext)))
  for (const m of f.src.matchAll(/(["'`])-\$?\1\s*\+|`-\$?\$\{|\?\s*(["'])-\$?\2\s*:/g))
    add('minus', f, m.index, false, clip(f.src.slice(m.index, m.index + 50)), 'a displayed number joined to a hyphen-minus: a negative sign wants − ("\\u2212", or Intl.NumberFormat\'s formatToParts() with the minusSign part replaced), a year or number range wants – ("\\u2013").');

// wrap: headings that don't balance, paragraphs that end on one word, balance used on prose
const BAL_SEL = /^(h[1-6]|\[role=["']?heading["']?\]|[\w-]*(title|heading|headline|hero|display)[\w-]*|\.[\w-]*(title|heading|headline|hero|display)[\w-]*)$/i;
const balanceCss = allCss.filter(r => /text-wrap(-style)?\s*:\s*(balance|pretty)/.test(r.body));
const headBalanced = balanceCss.some(r => r.sels.some(s => /\bh[1-6]\b|heading|title|headline/i.test(compound(s)) || /^(:root|html|body|\*)$/.test(compound(s))));
const prettyAnywhere = allCss.some(r => /text-wrap(-style)?\s*:\s*pretty/.test(r.body)) || files.some(f => !f.style && /\btext-pretty\b|textWrap\s*:\s*["']pretty/.test(f.src));
const balanceAnywhere = balanceCss.length > 0 || files.some(f => !f.style && /\btext-balance\b|textWrap\s*:\s*["']balance/.test(f.src));
if (on('wrap')) {
  if (!headBalanced) for (const f of markup) for (const m of f.src.matchAll(/<(h[1-3]|DialogTitle|CardTitle|SheetTitle|AlertDialogTitle|PageTitle|Heading|Title)\b/g)) {
    const t = tagAt(f.src, m.index), c = classes(t.attrs);
    if (/\btext-(balance|pretty)\b|textWrap|truncate|line-clamp|whitespace-nowrap/.test(c + t.attrs)) continue;
    const inside = inner(f.src, t).replace(/<[^>]+>/g, ' ').replace(/\{[^}]*\}/g, ' ‹x› ');
    const words = inside.trim().split(/\s+/).filter(Boolean).length;
    if (words < 3 && !/‹x›/.test(inside)) continue;
    add('wrap', f, m.index, words >= 4, `<${t.name}> ${clip(inside, 50)}`, `a heading with no text-wrap: balance: when it wraps, the last line can hold one word ("…and / more.") while the first runs full width. ${balanceAnywhere ? 'Other places balance; add it to the heading base style' : 'Add h1, h2, h3 { text-wrap: balance } once, globally'} (Tailwind: text-balance).`);
  }
  if (!prettyAnywhere) {
    const p = markup.map(f => ({ f, m: [...f.src.matchAll(/<p\b[^>]*>([^<{]{80,})/g)][0] })).find(x => x.m);
    if (p) add('wrap', p.f, p.m.index, false, `<p> ${clip(p.m[1], 50)}`, 'no paragraph uses text-wrap: pretty, so any of them can end on a single short word. Set p, li, figcaption, blockquote { text-wrap: pretty } once (Chrome 117+, Safari 26+; elsewhere it falls back to normal wrapping).');
  }
  for (const r of balanceCss.filter(r => /balance/.test(r.body))) if (r.sels.some(s => /^(p|body|html|\*|li|article|main|div|\.[\w-]*(desc|body|text|content|prose|paragraph)[\w-]*)$/i.test(compound(s))))
    add('wrap', r.f, r.at, false, `${clip(r.sel, 40)} { text-wrap: balance }`, 'balance on body text: every line is cut to the average length, so paragraphs turn into narrow ragged blocks (and Chrome stops balancing past 6 lines anyway). Balance headings and short labels; give paragraphs text-wrap: pretty.');
  for (const f of markup) for (const m of f.src.matchAll(/<p\b[^>]*\btext-balance\b[^>]*>/g)) add('wrap', f, m.index, false, clip(m[0], 60), 'text-balance on a paragraph: it squeezes every line to the average length. Use text-pretty for paragraphs; keep text-balance for headings.');
}

// numerals: tables, prices, timers and counters with proportional digits
const TNUM = /tabular-nums|["']tnum["']/;
const tabCss = allCss.filter(r => TNUM.test(r.body));
const tabGlobal = tabCss.find(r => r.sels.some(s => /^(html|body|:root|\*)$/.test(compound(s))));
const tabTables = tabGlobal || markup.some(f => /<(table|Table)\b[^>]*tabular-nums/.test(f.src)) || tabCss.some(r => r.sels.some(s => /\b(table|td|th|tbody|tr)\b|cell|grid|num|tabular|numeric/i.test(s)));
const NUMWORD = /^(?:[a-z0-9]+[-_])*(price|prices|amount|total|totals|subtotal|balance|cost|fee|timer|countdown|clock|elapsed|stopwatch|counter|stat|stats|metric|metrics|kpi|score|percent|percentage|quantity|qty)(?:[-_][a-z0-9]+)*$/i;
const TW_UTIL = /^(duration|delay|ease|data|aria|group|peer|has|not|animate|transition)-/;
const numToken = c => c.split(/\s+/).map(t => t.replace(/^[\w-]*[:]/g, '').replace(/^!/, '')).find(t => t && !TW_UTIL.test(t) && (NUMWORD.test(t) || NUMWORD.test(t.replace(/([a-z])([A-Z])/g, '$1-$2'))));
const NUMISH = { test: s => !!numToken(s.replace(/[.#]/g, ' ')) };
if (on('numerals')) {
  for (const f of markup) {
    let n = 0;
    for (const m of f.src.matchAll(/<(td|th|TableCell|TableHead|Td|Th)\b/g)) {
      const t = tagAt(f.src, m.index), c = classes(t.attrs);
      if (tabTables || /tabular-nums|tnum|font-mono|fontVariantNumeric/.test(c + t.attrs)) continue;
      const tableTag = f.src.lastIndexOf('<table', m.index), tableOpen = tableTag >= 0 ? tagAt(f.src, tableTag) : null;
      if (tableOpen && /tabular-nums/.test(classes(tableOpen.attrs))) continue;
      const inside = inner(f.src, t, 600);
      if (!/\d|\{[^}]*(price|amount|total|count|percent|value|cost|qty|quantity|toFixed|format|Intl|toLocaleString|\.length|sum|number|num|n\b)[^}]*\}/i.test(inside) && !/text-right|text-end|numeric|align=["']right/.test(c + t.attrs)) continue;
      add('numerals', f, m.index, /text-right|text-end|numeric|align=["']right/.test(c + t.attrs), `<${t.name} class="${clip(c, 40)}">`, 'numbers in a table set in proportional figures: in Inter a 1 is 0.36em wide and an 8 is 0.58em, so 1,111 is 0.88em narrower than 8,888 and a right-aligned column zigzags. Set font-variant-numeric: tabular-nums on the table (Tailwind: tabular-nums).');
      if (++n > 40) break;
    }
    for (const m of f.src.matchAll(/<(\w[\w.]*)\b[^>]*?\b(?:class|className|id)\s*=\s*["'{`][^"'}`]*?/g)) {
      const t = tagAt(f.src, m.index), c = classes(t.attrs) + ' ' + (t.attrs.match(/\bid\s*=\s*["']([^"']+)/)?.[1] ?? '');
      const hit = numToken(c); if (!hit || /tabular-nums|tnum|font-mono/.test(c + t.attrs)) continue;
      if (tabCss.some(r => r.sels.some(s => s.includes(hit)))) continue;
      if (!/\d|\{/.test(inner(f.src, t, 300))) continue;
      if (/\b(h1|h2|display|hero|big|xl|[4-9]xl)\b|text-[4-9]xl/.test(c)) continue;          // a headline number stays proportional
      add('numerals', f, m.index, false, `<${t.name} class="${clip(c, 40)}">`, `"${hit}" in proportional figures: if it changes in place (a timer, a counter, a price that updates) or sits above another one, its width jitters with every digit. Use tabular-nums here; keep proportional figures only for a single headline number.`);
    }
  }
  for (const r of allCss) {
    if (!r.sels.some(s => NUMISH.test(compound(s)) || /\b(td|th)\b|\b[\w-]*(cell|column|col)\b/.test(compound(s)))) continue;
    if (tabGlobal || TNUM.test(r.body) || tabCss.some(x => x.sels.some(s => r.sels.includes(s)))) continue;
    if (/\b(td|th)\b|cell|column|col/.test(r.sel) && tabTables) continue;
    if (!/text-align\s*:\s*(right|end)|font-size|font-weight|font-family|color/.test(r.body)) continue;
    add('numerals', r.f, r.at, /text-align\s*:\s*(right|end)/.test(r.body), `${clip(r.sel, 50)} { … }`, 'styles a number (a price, a total, a timer or a numeric column) without tabular figures: digits of different widths make columns zigzag and live numbers jitter. Add font-variant-numeric: tabular-nums.');
  }
  if (tabGlobal) add('numerals', tabGlobal.f, tabGlobal.at, false, `${clip(tabGlobal.sel, 40)} { ${clip(decl(tabGlobal.body, 'font-variant-numeric') ?? decl(tabGlobal.body, 'font-feature-settings') ?? '', 30)} }`, 'tabular figures on everything: years and counts in running text get gappy ("2011" with wide 1s) and a big headline price looks loose. Scope tabular-nums to tables, timers, counters and stacked amounts; leave text and display numbers proportional.');
}

// features: font-feature-settings that throws away the inherited list; faux small caps
if (on('features')) {
  const ffs = allCss.filter(r => /font-feature-settings\s*:/.test(r.body)).map(r => ({ r, v: decl(r.body, 'font-feature-settings') }));
  const root = ffs.find(x => x.r.sels.some(s => /^(html|body|:root|\*)$/.test(compound(s))) && !/normal|inherit|var\(/.test(x.v));
  const rootTags = root ? [...root.v.matchAll(/["'](\w{4})["']/g)].map(m => m[1]) : [];
  for (const { r, v } of ffs) {
    if (r === root?.r || /var\(|inherit|initial|unset/.test(v ?? '')) continue;
    if (/^normal$/.test(v) && r.sels.some(s => /\b(code|pre|kbd|samp)\b|mono|code/.test(s))) continue;
    const tags = [...(v ?? '').matchAll(/["'](\w{4})["']/g)].map(m => m[1]);
    const lost = rootTags.filter(t => !tags.includes(t));
    if (lost.length) add('features', r.f, r.at, true, `${clip(r.sel, 36)} { font-feature-settings: ${clip(v, 30)} }`, `font-feature-settings replaces the inherited value instead of adding to it: this drops ${lost.map(t => `"${t}"`).join(', ')} set on ${clip(root.r.sel, 20)}. Use font-variant-numeric / -ligatures / -caps where they exist (they combine), or list the features once in a variable and repeat it: font-feature-settings: var(--features), "tnum".`);
    else if (tags.some(t => /^(tnum|pnum|lnum|onum|zero|frac|liga|dlig|calt|smcp|c2sc|sups|subs|ordn)$/.test(t)))
      add('features', r.f, r.at, false, `${clip(r.sel, 36)} { font-feature-settings: ${clip(v, 30)} }`, 'a low-level feature that has a high-level property: font-variant-numeric (tnum, lnum, onum, zero, frac), font-variant-ligatures (liga, dlig, calt), font-variant-caps (smcp, c2sc). Those combine with whatever is inherited; font-feature-settings replaces it, so the first stylistic set someone adds above silently disappears here.');
  }
  for (const f of markup) for (const m of f.src.matchAll(/\[font-feature-settings:([^\]]+)\]/g)) if (rootTags.length && !rootTags.every(t => m[1].includes(t)))
    add('features', f, m.index, true, clip(m[0], 60), `this arbitrary font-feature-settings replaces the root's ${rootTags.map(t => `"${t}"`).join(', ')}. Use tabular-nums / ordinal / slashed-zero / diagonal-fractions classes, which combine.`);
  const synthOff = allCss.some(r => /font-synthesis(-small-caps)?\s*:\s*none/.test(r.body));
  for (const r of allCss) if (/font-variant(-caps)?\s*:\s*[^;]*small-caps/.test(r.body) && !synthOff && !/font-synthesis/.test(r.body))
    add('features', r.f, r.at, false, `${clip(r.sel, 40)} { ${clip(decl(r.body, 'font-variant-caps') ? 'font-variant-caps: ' + decl(r.body, 'font-variant-caps') : 'font-variant: ' + decl(r.body, 'font-variant'), 36)} }`, 'small caps with nothing to stop the browser faking them: if the font has no smcp/c2sc, it shrinks the capitals, so their strokes come out thin and light next to the text. Check the font has real small caps and add font-synthesis: none (then a font without them shows full capitals instead).');
  for (const r of allCss) if (/text-rendering\s*:\s*optimizeLegibility/i.test(r.body) && r.sels.some(s => /^(html|body|:root|\*)$/.test(compound(s))))
    add('features', r.f, r.at, false, `${clip(r.sel, 30)} { text-rendering: optimizeLegibility }`, 'optimizeLegibility on the whole page: kerning and standard ligatures are already on by default, and this setting is slow on long pages and has long-standing rendering bugs on Android. Use font-kerning: normal instead.');
}

// hyphens: hyphenation with no language, on headings and buttons; break-all on prose
if (on('hyphens')) {
  const hyph = allCss.filter(r => /(^|[;\s])hyphens\s*:\s*auto/.test(r.body));
  const twHyph = markup.flatMap(f => [...f.src.matchAll(/\bhyphens-auto\b/g)].map(m => ({ f, at: m.index })));
  if ((hyph.length || twHyph.length) && htmlTag && !htmlLang) {
    const x = hyph[0] ? { f: hyph[0].f, at: hyph[0].at } : twHyph[0];
    add('hyphens', x.f, x.at, true, 'hyphens: auto', 'hyphenation is on but no <html> has a lang attribute: without the language the browser has no dictionary and hyphenates nothing (or, with the wrong one, breaks words in the wrong places). Set <html lang="en"> (and lang on any block in another language).');
  }
  for (const r of hyph) if (r.sels.some(s => /^(h[1-6]|button|a|label|th|nav|input|\.[\w-]*(btn|button|title|heading|label|nav|tab|badge|chip)[\w-]*)$/i.test(compound(s))))
    add('hyphens', r.f, r.at, true, `${clip(r.sel, 40)} { hyphens: auto }`, 'hyphenation on a heading, button or label: a word broken in "Set-/tings" reads as two words. Hyphenate long-form paragraphs in narrow columns only; keep hyphens: manual everywhere else.');
  for (const f of markup) for (const m of f.src.matchAll(/<(h[1-6]|button|a|label|th)\b[^>]*\bhyphens-auto\b/g))
    add('hyphens', f, m.index, true, clip(m[0], 60), 'hyphens-auto on a heading, button, link or label: words get broken mid-word where they would read as one unit. Use it on long-form paragraphs only.');
  for (const r of allCss) if (/word-break\s*:\s*break-all/.test(r.body) && !r.sels.every(s => /\b(code|pre|kbd|samp)\b|url|hash|token|key|mono|address|id\b/i.test(s)))
    add('hyphens', r.f, r.at, r.sels.some(s => /^(p|body|html|\*|article|main|li|\.[\w-]*(text|body|content|message|desc|prose|comment|bio)[\w-]*)$/i.test(compound(s))), `${clip(r.sel, 40)} { word-break: break-all }`, 'break-all splits any word at any letter, even one that would fit on the next line, so ordinary text reads "typogr/aphy". For long URLs and tokens in user content use overflow-wrap: anywhere, which only breaks a word that can\'t fit.');
  for (const f of markup) for (const m of f.src.matchAll(/<(p|div|span|li)\b[^>]*\bbreak-all\b[^>]*>/g)) {
    const t = tagAt(f.src, m.index); if (/font-mono|code|url|hash|token|key|address/.test(classes(t.attrs))) continue;
    add('hyphens', f, m.index, false, clip(m[0], 60), 'break-all splits ordinary words at any letter. Use break-words (overflow-wrap) or [overflow-wrap:anywhere] for long URLs and tokens.');
  }
  for (const r of allCss) if (/text-align\s*:\s*justify/.test(r.body) && !/hyphens\s*:\s*auto/.test(r.body) && !hyph.some(h => h.sels.some(s => r.sels.includes(s))))
    add('hyphens', r.f, r.at, false, `${clip(r.sel, 40)} { text-align: justify }`, 'justified text without hyphenation: the browser can only stretch the spaces, so narrow columns fill with rivers of white. Add hyphens: auto (with lang set), or set the text ragged right.');
}

// caps: all-caps labels with no tracking
if (on('caps')) {
  for (const r of allCss) {
    if (!/text-transform\s*:\s*uppercase/.test(r.body)) continue;
    const ls = decl(r.body, 'letter-spacing');
    if (ls && !/^(0|normal|0em|0px|0rem)$/.test(ls) && !/^-/.test(ls)) continue;
    if (allCss.some(x => x !== r && /letter-spacing\s*:\s*(?!0|normal|-)/.test(x.body) && x.sels.some(s => r.sels.includes(s)))) continue;
    add('caps', r.f, r.at, !!ls, `${clip(r.sel, 40)} { text-transform: uppercase${ls ? `; letter-spacing: ${ls}` : ''} }`, 'capitals set with lowercase spacing: the letters were spaced to sit next to lowercase, so in a row of capitals they crowd together (worst at 11–13 px labels). Track caps open: letter-spacing: 0.06em at 11–14 px (0.04em larger, 0.1em at 10 px), and add font-feature-settings "case" so hyphens and brackets rise to the capitals.');
  }
  for (const f of markup) for (const m of f.src.matchAll(/(?:class|className)\s*=\s*["'`{][^"'`}]*\buppercase\b[^"'`}]*/g)) {
    if (/\btracking-(?!normal|tight|tighter)[\w[\].-]+/.test(m[0])) continue;
    add('caps', f, m.index, /\btext-(xs|sm|\[1[0-4]px\])\b/.test(m[0]), clip(m[0].replace(/^(class|className)\s*=\s*["'`{]/, ''), 60), 'uppercase with no tracking class: capitals crowd together at lowercase spacing. Add tracking-wide (0.025em) at large sizes or tracking-wider (0.05em) to tracking-widest (0.1em) for 10–13 px labels.');
  }
}

// ---------- report ----------
const sure = found.filter(x => x.sure).length, unsure = found.filter(x => !x.sure).length;
const copyFiles = new Set(copy.map(c => c.f.file)).size;
if (opt.json) {
  console.log(JSON.stringify({ files: files.length, copy: copy.length, copyFiles, headingsBalance: headBalanced, pretty: prettyAnywhere, tabularNums: !!tabTables, lang: htmlLang, tailwind: tw || null, findings: found }, null, 2));
} else {
  console.log(`Scanned ${files.length} files, ${copy.length} pieces of copy in ${copyFiles}.  headings balance: ${headBalanced ? 'yes' : 'no'} · paragraphs pretty: ${prettyAnywhere ? 'yes' : 'no'} · tabular figures in tables: ${tabTables ? 'yes' : 'no'} · html lang: ${htmlLang ?? (htmlTag ? 'missing' : '—')}${tw ? ` · Tailwind: ${tw}` : ''}\n`);
  for (const r of RULES) {
    const list = found.filter(x => x.rule === r).sort((a, b) => b.sure - a.sure || a.file.localeCompare(b.file) || a.line - b.line);
    if (!list.length) continue;
    console.log(`■ ${r}  ${list.filter(x => x.sure).length} ✗ · ${list.filter(x => !x.sure).length} ?`);
    const folded = new Map();
    for (const x of list) {
      const same = list.filter(y => y.file === x.file && y.sure === x.sure && y.msg === x.msg);
      if (!opt.all && same.length > 3) {
        if (folded.has(x.file + x.sure + x.msg)) continue; folded.set(x.file + x.sure + x.msg, 1);
        console.log(`    ${x.sure ? '✗' : '?'} ${x.file}  ${same.length}× lines ${same.slice(0, 8).map(y => y.line).join(', ')}${same.length > 8 ? '…' : ''}`);
        console.log(`      e.g. ${x.snippet}`);
        console.log(`      ${x.msg}`); continue;
      }
      console.log(`    ${x.sure ? '✗' : '?'} ${x.file}${x.line ? ':' + x.line : ''}  ${x.snippet}`);
      console.log(`      ${x.msg}`);
    }
    console.log('');
  }
  console.log(`${sure} problem${sure === 1 ? '' : 's'} (✗)${unsure ? `, ${unsure} to check by eye (?)` : ''}.`);
  console.log('Heuristic: read each one in context before changing it.');
}
if (opt.check && sure) process.exit(1);
