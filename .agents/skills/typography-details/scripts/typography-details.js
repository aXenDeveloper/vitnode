// typography-details.js — set text the way a typesetter would, in strings and in the live DOM:
// curly quotes and apostrophes for the page's language, primes for feet and minutes, en dashes in
// ranges, em dashes for breaks, a true minus for negatives, the ellipsis character, × for "2x" and
// "1920x1080", non-breaking spaces that keep a number with its unit, its month or its AM, French
// spacing before ; : ! ?, opening quotes that hang into the margin (hanging-punctuation where the
// browser has it, a measured negative margin where it doesn't), a last line that is never one short
// word (text-wrap: pretty, or a glued last space where that's missing), font features that add to
// the inherited ones instead of replacing them, and an audit of the rendered page. Pair it with
// typography-details.css. Zero dependencies.
//
//   import { typeset, hang, observe, audit } from "./typography-details.js";
//   typeset(`"Don't" -- it's 10-20 MB...`)     → “Don’t” — it’s 10–20 MB…  (10 MB with a no-break space)
//   typeset(document.querySelector("main"))     text nodes in place, skipping code, pre, kbd and fields
//   hang(blockquote)                            the opening quote sits outside the text edge
//   const stop = observe(chat, { lang: "de" })  new and edited text is typeset as it arrives
//   audit()                                     what's still straight, three dots or a hyphen-minus
//
// Everything is idempotent: running it twice changes nothing the second time. It never touches
// code, attribute values other than human-readable ones (title, alt, aria-label, placeholder), or
// anything inside [data-typeset="off"], so it is safe to run over a whole app.

/* the glyphs, by name, so the source stays readable */
export const G = {
  apos: "’", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
  prime: "′", dprime: "″", ndash: "–", mdash: "—", minus: "−",
  hellip: "…", times: "×", plusmn: "±", rarr: "→",
  nbsp: "\u00A0", nnbsp: "\u202F", thin: "\u2009",
};

/* quotes by language: primary open, primary close, secondary open, secondary close.
   A straight " becomes the primary pair and a straight ' (used as a quote) the secondary pair. */
const Q = {
  en: "“”‘’", zh: "“”‘’", ko: "“”‘’", tr: "“”‘’", nl: "“”‘’", ga: "“”‘’", he: "“”‘’", id: "“”‘’", th: "“”‘’", vi: "“”‘’", pt_BR: "“”‘’",
  de: "„“‚‘", cs: "„“‚‘", sk: "„“‚‘", sl: "„“‚‘", lt: "„“‚‘", is: "„“‚‘", et: "„“‚‘", ka: "„“‚‘",
  fr: "«»“”", es: "«»“”", it: "«»“”", pt: "«»“”", ca: "«»“”", el: "«»“”", nb: "«»“”", no: "«»“”", nn: "«»“”", ar: "«»“”", fa: "«»“”",
  ru: "«»„“", uk: "«»„“", be: "«»„“",
  pl: "„”«»", ro: "„”«»", hu: "„”»«", hr: "„“‘’", bg: "„“‘’",
  sv: "””’’", fi: "””’’", da: "»«›‹",
  ja: "「」『』", zh_TW: "「」『』", zh_HK: "「」『』",
};
export const quotesFor = (lang = "en") => {
  const l = String(lang).replace("-", "_");
  return [...(Q[l] ?? Q[l.split("_")[0]] ?? Q.en)];
};

/* units and counted words that a line must never separate from their number */
const UNITS = "%|‰|°[CF]?|[kKMGTP]i?B|B|bits?|[kMG]bps|px|pt|r?em|ch|v[hw]|dpi|ppi|fps|ms|s|secs?|seconds?|mins?|minutes?|h|hrs?|hours?|days?|wks?|weeks?|mos?|months?|yrs?|years?"
  + "|[mk]?g|lbs?|oz|t|[cmk]?m|mi|ft|in|yd|m[lL]|[lL]|[kM]?W|kWh|V|mAh|mA|A|[kMG]?Hz|x|×"
  + "|USD|EUR|GBP|JPY|TRY|CHF|CAD|AUD|CNY|INR"
  + "|items?|seats?|users?|people|members?|files?|apps?|pages?|steps?|views?|stars?|votes?|messages?|comments?|replies|tasks?|issues?|credits?";
const MONTHS = "Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec|January|February|March|April|June|July|August|September|October|November|December";
const RE = {
  unit: new RegExp(`(\\d)[ \\t](?=(?:${UNITS})(?![\\p{L}\\p{N}\\-]))`, "gu"),
  prefix: new RegExp(`(^|[^\\p{L}])(No\\.|Nos\\.|p\\.|pp\\.|Fig\\.|Figs\\.|Vol\\.|Ch\\.|§|¶|USD|EUR|GBP|CHF|${MONTHS})[ \\t](?=\\d)`, "gu"),
  monthAfter: new RegExp(`(\\d)[ \\t](?=(?:${MONTHS})(?![\\p{L}]))`, "gu"),
  meridiem: /(\d)[ \t](?=(?:AM|PM|am|pm|a\.m\.|p\.m\.)(?![\p{L}]))/gu,
};

const LETTER = /[\p{L}\p{M}]/u, DIGIT = /\d/, SPACEISH = /\s/;   // \s covers the no-break spaces too
const OPENERS = /[([{<“‘«‹„‚「『—–\-/]/u;
const ELISIONS = /^(?:n|em|til|tis|twas|cause|bout|round|nother|kay|sup)(?![\p{L}])/iu;

/* the defaults; every option can be turned off */
export const DEFAULTS = {
  lang: "en",          // quote style and French spacing; from the closest [lang] in the DOM
  quotes: true,        // " ' → curly quotes, apostrophes and primes; or four characters of your own: "‘’“”"
  dashes: "en",        // "en": " - " → " – " (spaced en dash); "em": " - " → "—" (closed em dash); false: leave
  ranges: true,        // 10-20, 9:00-17:30, 9am-5pm → en dash
  minus: true,         // -12, -$40, (-3) → U+2212 minus
  ellipsis: true,      // ... → …
  times: true,         // 2x, 1920x1080 → ×
  arrows: true,        // -> → →
  spaces: true,        // no-break spaces: number + unit, month + day, time + AM, No. + number
  french: true,        // with lang fr: narrow no-break space before ; ! ? and inside « », no-break before :
};

/* ---------- strings ---------- */

// typeset(string, opts) → string;  typeset(node, opts) → number of text nodes changed
export function typeset(input, opts = {}) {
  if (typeof input === "string") return typesetString(input, { ...DEFAULTS, ...opts }).text;
  return typesetNode(input, opts);
}

/* the state carries across text nodes, so a quote that opens in one node and closes in the next
   (“<em>this</em>”) still pairs up */
function typesetString(s, o, state = { prev: "", open: [] }) {
  let out = s;
  if (o.quotes) out = curl(out, typeof o.quotes === "string" || Array.isArray(o.quotes) ? [...o.quotes] : quotesFor(o.lang), state);   // "‘’“”": your own pairs
  else state.prev = out.at(-1) ?? state.prev;
  if (o.ellipsis) out = out.replace(/\.\s?\.\s?\.(?!\.)/g, G.hellip);
  if (o.arrows) out = out.replace(/(^|\s)->(?=\s|$)/g, `$1${G.rarr}`).replace(/\+\/-/g, G.plusmn);
  if (o.dashes) out = dashes(out, o.dashes);
  if (o.ranges) out = ranges(out);
  if (o.minus) out = out.replace(/(^|[\s(\[{=:/,;])-(?=[$€£¥₺]?\d)/g, `$1${G.minus}`);
  if (o.times) out = out
    .replace(/(^|[^\p{L}\p{N}#])(\d+(?:[.,]\d+)?)( ?)[xX]( ?)(?=[$€£¥₺]?\d)/gu, (m, a, n, s1, s2) => /^0$/.test(n) && !s1 ? m : `${a}${n}${s1}${G.times}${s2}`)
    .replace(/(^|[^\p{L}\p{N}#.])(\d+(?:[.,]\d+)?)x(?=[\s.,;:!?)]|$)/gu, (m, a, n) => `${a}${n}${G.times}`);
  if (o.spaces) out = out.replace(RE.unit, `$1${G.nbsp}`).replace(RE.prefix, `$1$2${G.nbsp}`).replace(RE.monthAfter, `$1${G.nbsp}`).replace(RE.meridiem, `$1${G.nbsp}`);
  if (o.french && /^fr\b/i.test(o.lang)) out = out
    .replace(/([^\s;!?/=&])[ \u00A0\u202F]?([;!?])/g, `$1${G.nnbsp}$2`)                    // Bonjour ! · Quoi ?!
    .replace(/(\S) :(?!\/)/g, `$1${G.nbsp}:`)
    .replace(/«\s?/g, `«${G.nnbsp}`).replace(/\s?»/g, `${G.nnbsp}»`);
  return { text: out, state };
}

function curl(s, [po, pc, so, sc], state) {
  let r = "";
  const chars = [...s];
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i], prev = i ? chars[i - 1] : state.prev, next = chars[i + 1] ?? "";
    const opening = !prev || SPACEISH.test(prev) || OPENERS.test(prev) || prev === po || prev === so;
    if (c === "'") {
      const rest = chars.slice(i + 1, i + 8).join("");
      if (LETTER.test(prev) && (LETTER.test(next) || DIGIT.test(next))) r += G.apos;                    // don't, l'été, rock'n'roll
      else if (DIGIT.test(prev) && !LETTER.test(next) && !state.open.includes("s")) r += G.prime;       // 5'11", 3'
      else if (opening && (/^\d\d(?:s|\b)/.test(rest) || ELISIONS.test(rest))) r += G.apos;             // '90s, rock 'n' roll, 'til
      else if (opening && next && !SPACEISH.test(next)) { r += so; state.open.push("s"); }
      else if (state.open.at(-1) === "s") { r += sc; state.open.pop(); }
      else r += G.apos;                                                                                  // the users' files, goin'
    } else if (c === '"') {
      if (DIGIT.test(prev) && !state.open.includes("d")) r += G.dprime;                                 // 11", 30"
      else if (opening && next && !SPACEISH.test(next) && state.open.at(-1) !== "d") { r += po; state.open.push("d"); }
      else { r += pc; if (state.open.includes("d")) state.open.splice(state.open.lastIndexOf("d"), 1); }
    } else r += c;
  }
  state.prev = chars.at(-1) ?? state.prev;
  return r;
}

function dashes(s, style) {
  return s
    .replace(/(^|[^-])-{2,3}(?!-)/g, (m, a, i, str) => {
      const after = str[i + m.length] ?? "";
      if ((!a || SPACEISH.test(a)) && /[\p{L}]/u.test(after)) return m;                                // --help is a flag, not a dash
      return a + G.mdash;
    })
    .replace(/(\S)[ \u00A0]-[ \u00A0](?=\S)/g, (m, a) => style === "em" ? `${a}${G.mdash}` : `${a} ${G.ndash} `)
    .replace(/(\S) — (?=\S)/g, (m, a) => style === "em" ? `${a}${G.mdash}` : m);
}

/* a range is two numbers joined by one hyphen. Not a date (2026-12-20), a phone (555-1234),
   a code (A1-23, v2-3), or a descending pair, which is usually a score or an ID */
const DAYS = "Mon|Tue|Tues|Wed|Thu|Thur|Thurs|Fri|Sat|Sun|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday";
const SPANS = new RegExp(`\\b(${DAYS}|${MONTHS})(?:-| ?– ?| - )(${DAYS}|${MONTHS})\\b`, "g");   // Mon–Fri, January–June
function ranges(s) {
  return s.replace(SPANS, `$1${G.ndash}$2`).replace(/(^|[^\p{L}\p{N}\-.:/])([$€£¥₺]?)(\d{1,4}(?:[.,:]\d{1,2})?)\s?(am|pm|AM|PM|%)?-(?=[$€£¥₺]?\d)([$€£¥₺]?)(\d{1,4}(?:[.,:]\d{1,2})?)(?![\p{N}\-]|[.,:/]\d)/gu,
    (m, pre, c1, a, mer = "", c2, b) => {
      const x = parseFloat(a.replace(":", ".").replace(",", ".")), y = parseFloat(b.replace(":", ".").replace(",", "."));
      if (a.length === 3 && b.length === 4 && !/[.,:]/.test(a + b)) return m;                              // 555-1234
      if (!(x < y) && !mer) return m;
      return `${pre}${c1}${a}${mer}${G.ndash}${c2}${b}`;
    });
}

/* ---------- the DOM ---------- */

const SKIP = "code,pre,kbd,samp,var,tt,script,style,noscript,textarea,input,select,option,math,svg,template,[contenteditable]:not([contenteditable='false']),[data-typeset='off'],.no-typeset";
const ATTRS = ["title", "alt", "aria-label", "aria-description", "placeholder"];
const langOf = (el, fallback) => el?.closest?.("[lang]")?.getAttribute("lang") || fallback || document.documentElement.lang || "en";

function typesetNode(root, opts = {}) {
  if (!root) return 0;
  const host = root.nodeType === 3 ? root.parentElement : root;
  if (host?.closest?.(SKIP)) return 0;
  const o = { ...DEFAULTS, ...opts, attrs: opts.attrs ?? ATTRS };
  let changed = 0, state = { prev: "", open: [] }, block = null, lang = null;
  const blocks = new Map(), blockOf = n => { const p = n.parentElement; if (!blocks.has(p)) blocks.set(p, blockFor(p)); return blocks.get(p); };
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: n => n.nodeType === 1 ? (n.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP) : NodeFilter.FILTER_ACCEPT,
  });
  const visitAttrs = el => {
    for (const a of o.attrs) if (el.hasAttribute?.(a)) {
      const v = el.getAttribute(a), t = typesetString(v, { ...o, lang: langOf(el, o.lang) }).text;
      if (t !== v) el.setAttribute(a, t);
    }
  };
  if (root.nodeType === 1) { visitAttrs(root); root.querySelectorAll(o.attrs.map(a => `[${a}]`).join(",")).forEach(el => el.closest(SKIP) || visitAttrs(el)); }
  for (let n = root.nodeType === 3 ? root : walker.nextNode(); n; n = root.nodeType === 3 ? null : walker.nextNode()) {
    const b = blockOf(n), l = langOf(n.parentElement, opts.lang);
    if (b !== block || l !== lang) { block = b; lang = l; state = { prev: "", open: [] }; }             // quotes pair within one block
    const v = n.nodeValue, t = typesetString(v, { ...o, lang: l }, state).text;
    if (t !== v) { n.nodeValue = t; changed++; }
  }
  return changed;
}
const blockFor = el => {
  for (let e = el; e; e = e.parentElement) {
    const d = getComputedStyle(e).display;
    if (!/^inline/.test(d) && d !== "contents") return e;
  }
  return null;
};

/* typeset what arrives later: rendered lists, chat messages, CMS content. Returns stop() */
export function observe(root = document.body, opts = {}) {
  typesetNode(root, opts);
  let busy = false;
  const mo = new MutationObserver(records => {
    if (busy) return;
    busy = true;
    const seen = new Set();
    for (const r of records) {
      if (r.type === "characterData") seen.add(r.target.parentElement);
      else for (const n of r.addedNodes) seen.add(n.nodeType === 3 ? n.parentElement : n);
    }
    for (const el of seen) if (el?.isConnected) typesetNode(blockFor(el) ?? el, opts);   // the whole block, so quotes still pair
    mo.takeRecords();
    busy = false;
  });
  mo.observe(root, { childList: true, subtree: true, characterData: true });
  return () => mo.disconnect();
}

/* ---------- hanging punctuation ---------- */

const HANGERS = /^[\s]*([“‘«‹„‚"'(\[「『])/u;
let canvas;
const emWidth = (ch, el) => {
  const cs = getComputedStyle(el);
  canvas ??= document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  ctx.font = `${cs.fontStyle} ${cs.fontWeight} 100px ${cs.fontFamily}`;
  const ls = parseFloat(cs.letterSpacing) || 0;
  return ctx.measureText(ch).width / 100 + ls / parseFloat(cs.fontSize);
};

// hang(el, { force }) → undo(). The opening quote or bracket of el's first line sits outside the
// text edge, so the letters line up with the paragraphs around it. Native where the browser has
// hanging-punctuation (Safari); elsewhere the mark is wrapped and pulled out by its own width, in em.
export function hang(el, { force = false } = {}) {
  if (!el) return () => {};
  if (!force && typeof CSS !== "undefined" && CSS.supports?.("hanging-punctuation", "first")) {
    const before = el.style.hangingPunctuation; el.style.hangingPunctuation = "first last";
    return () => { el.style.hangingPunctuation = before; };
  }
  if (el.querySelector(":scope [data-td-hang]")) return () => {};
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let n; while ((n = walker.nextNode()) && !n.nodeValue.trim());
  const m = n?.nodeValue.match(HANGERS);
  if (!m) return () => {};
  const at = n.nodeValue.indexOf(m[1]), mark = n.splitText(at); mark.splitText(m[1].length);
  const span = document.createElement("span");
  span.dataset.tdHang = ""; span.className = "td-hung";
  mark.replaceWith(span); span.append(mark);
  let em = emWidth(m[1], span);
  span.style.marginInlineStart = `${-em.toFixed(4)}em`;
  /* then measure where the first letter really landed (kerning between the mark and the letter, a
     text-indent) and correct once, so the letter sits exactly on the edge of the lines below it */
  const after = span.nextSibling, cs = getComputedStyle(el), rtl = cs.direction === "rtl";
  if (after?.nodeType === 3 && after.nodeValue.length) {
    const r = document.createRange(); r.setStart(after, 0); r.setEnd(after, 1);
    const box = el.getBoundingClientRect(), letter = r.getBoundingClientRect(), w = span.getBoundingClientRect().width;
    const k = box.width / (el.offsetWidth || box.width) || 1;                                    // zoom or transform scale
    const edge = rtl ? box.right - (parseFloat(cs.paddingRight) + parseFloat(cs.borderRightWidth) + (parseFloat(cs.textIndent) || 0)) * k
                     : box.left + (parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth) + (parseFloat(cs.textIndent) || 0)) * k;
    const off = rtl ? edge - letter.right : letter.left - edge;
    const px = parseFloat(getComputedStyle(span).fontSize) * k;                               // 1em, on screen
    if (w > 0 && Math.abs(off) > 0.05 && Math.abs(off) < w) { em += off / px; span.style.marginInlineStart = `${-em.toFixed(4)}em`; }
  }
  return () => { span.replaceWith(...span.childNodes); el.normalize(); };
}

/* ---------- last lines ---------- */

// unwidow(el, { max: 12 }) → undo(). Where text-wrap: pretty exists (Chrome 117, Safari 26) it sets
// that and stops. Elsewhere it glues the last two words with a no-break space when the last word
// is short (under max characters), so a paragraph never ends on one small word.
export function unwidow(el, { max = 12, force = false } = {}) {
  if (!el) return () => {};
  if (!force && typeof CSS !== "undefined" && CSS.supports?.("text-wrap", "pretty")) {
    const before = el.style.textWrap; el.style.textWrap = "pretty";
    return () => { el.style.textWrap = before; };
  }
  const texts = [], walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n; (n = walker.nextNode());) if (!n.parentElement.closest(SKIP)) texts.push(n);
  for (let i = texts.length - 1; i >= 0; i--) {
    const n = texts[i], old = n.nodeValue, v = old.replace(/\s+$/, "");
    if (!v) continue;                                          // a trailing whitespace node
    const k = v.search(/\s\S*$/);                              // the space before the last word
    if (k < 0 || v[k] === G.nbsp || v.length - k - 1 > max) return () => {};
    n.nodeValue = v.slice(0, k) + G.nbsp + old.slice(k + 1);
    return () => { n.nodeValue = old; };
  }
  return () => {};
}

/* ---------- font features ---------- */

// features(el, ...tags) adds OpenType features to the ones el already inherits, instead of
// replacing them (font-feature-settings is one property: a child's "tnum" silently drops the
// parent's "cv11", "ss01"). features(el, "tnum", ["liga", 0])
export function features(el, ...tags) {
  const now = getComputedStyle(el).fontFeatureSettings, list = new Map();
  if (now && now !== "normal") for (const p of now.split(",")) { const [t, v = "1"] = p.trim().split(/\s+/); list.set(t.replace(/["']/g, ""), v === "on" ? "1" : v === "off" ? "0" : v); }
  for (const t of tags) Array.isArray(t) ? list.set(t[0], String(+t[1])) : list.set(t, "1");
  el.style.fontFeatureSettings = [...list].map(([t, v]) => `"${t}" ${v}`).join(", ");
  return el.style.fontFeatureSettings;
}

/* the presets of typography-details.css, as style objects for inline styles and CSS-in-JS */
export const PRESETS = {
  heading: { textWrap: "balance", fontKerning: "normal", hyphens: "manual" },
  prose: { textWrap: "pretty", hyphens: "auto", hyphenateLimitChars: "6 3 3", hangingPunctuation: "first last", overflowWrap: "break-word" },
  ui: { textWrap: "pretty", hyphens: "manual", fontVariantNumeric: "tabular-nums" },
  tabular: { fontVariantNumeric: "tabular-nums lining-nums" },
  display: { fontVariantNumeric: "proportional-nums lining-nums" },
  caps: { textTransform: "uppercase", letterSpacing: "0.06em", fontFeatureSettings: '"case" 1' },
  smallcaps: { fontVariantCaps: "all-small-caps", letterSpacing: "0.05em", fontSynthesis: "none" },
  code: { fontVariantLigatures: "none", fontFeatureSettings: "normal", hyphens: "manual" },
  id: { fontVariantNumeric: "tabular-nums slashed-zero" },
  fraction: { fontVariantNumeric: "diagonal-fractions" },
};

/* ---------- audit ---------- */

const FIND = [
  ["quotes", /["']/, "straight quote or apostrophe"],
  ["ellipsis", /\.\.\./, "three dots instead of …"],
  ["dashes", /(^|\s)--?(\s|$)|\w--\w/, "hyphen used as a dash"],
  ["ranges", /(^|[^\p{L}\p{N}\-.:/])\d{1,4}-\d{1,4}(?![\p{N}\-])/u, "hyphen in a range (use –)"],
  ["minus", /(^|[\s(])-[$€£¥₺]?\d/, "hyphen-minus as a negative sign (use −)"],
  ["times", /\b\d+x\b|\d ?x ?\d/, "x as a multiplication sign (use ×)"],
];

// audit(root, { mark }) → [{ rule, text, el }]. Reads the rendered text (CMS content, translations,
// what React rendered) and lists what is still typed rather than typeset. mark: true outlines them.
export function audit(root = document.body, { mark = false } = {}) {
  const out = [], walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n; (n = walker.nextNode());) {
    const el = n.parentElement;
    if (!el || el.closest(SKIP) || !n.nodeValue.trim()) continue;
    for (const [rule, re, what] of FIND) if (re.test(n.nodeValue)) {
      if (rule === "times" && /0x[0-9a-f]/i.test(n.nodeValue)) continue;
      out.push({ rule, what, text: n.nodeValue.trim().slice(0, 80), el });
      if (mark) el.style.outline = "1px dashed oklch(0.6 0.2 16)";
    }
  }
  for (const h of root.querySelectorAll("h1,h2,h3,h4,[role=heading]")) {
    const w = getComputedStyle(h).textWrap ?? getComputedStyle(h).textWrapStyle;
    if (!/balance|pretty/.test(w ?? "")) out.push({ rule: "wrap", what: "heading without text-wrap: balance", text: h.textContent.trim().slice(0, 80), el: h });
  }
  for (const t of root.querySelectorAll("td,th,time,output,[role=cell],[role=gridcell]")) {
    if (!/\d/.test(t.textContent)) continue;
    if (!/tabular/.test(getComputedStyle(t).fontVariantNumeric)) { out.push({ rule: "numerals", what: "numbers in a table cell or time without tabular-nums", text: t.textContent.trim().slice(0, 40), el: t }); }
  }
  return out;
}
