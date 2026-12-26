// breadcrumb-trails.js: a trail that always shows the way up. The middle folds into a "…" menu as space runs out.
//   breadcrumbs(document.querySelector("nav.bt"), { siblings: link => api.beside(link.pathname) });

/** Which crumbs to fold, in order. `widths` include their separators, `more` is the width of the "…" button. The parent and the current page never fold. */
export function fold(widths, space, more = 32) {
  const n = widths.length, order = n < 3 ? [] : [...widths.keys()].slice(1, n - 2).concat(0), hidden = [];
  let need = widths.reduce((a, b) => a + b, 0);
  for (const i of order) { if (need <= space) break; need += (hidden.length ? 0 : more) - widths[i]; hidden.push(i); }
  return hidden;
}

export function breadcrumbs(nav, { siblings, label = n => `Show ${n} hidden ${n === 1 ? "level" : "levels"}` } = {}) {
  const ol = nav.querySelector("ol"), items = [...ol.children], more = document.createElement("li"), dots = document.createElement("button"), menu = document.createElement("ul");
  let widths = [], moreWidth = 0, hidden = [], opener = null, asked = 0;
  more.className = "bt-more"; dots.type = "button"; dots.textContent = "…"; more.append(dots); items[0]?.after(more);
  menu.className = "bt-menu"; menu.popover = "auto"; nav.append(menu);
  const steps = !siblings ? [] : items.slice(1).map((li, k) => { const b = document.createElement("button"); b.type = "button"; b.className = "bt-step"; b.setAttribute("aria-label", `Pages beside ${li.textContent.trim()}`); b.setAttribute("aria-expanded", "false"); li.prepend(b); b.onclick = async e => { const id = ++asked, found = await siblings(li.querySelector("a, [aria-current]"), k + 1); if (id === asked) open(b, found, e.detail === 0); }; return b; });
  dots.setAttribute("aria-expanded", "false");

  function measure() { items.forEach(li => li.hidden = false); more.hidden = false; ol.style.width = "max-content"; widths = items.map(li => li.getBoundingClientRect().width); moreWidth = more.getBoundingClientRect().width; ol.style.width = ""; layout(true); }
  function layout(force) {
    const next = fold(widths, nav.clientWidth, moreWidth);
    if (force !== true && String(next) === String(hidden)) return;
    if (menu.matches(":popover-open")) menu.hidePopover();
    hidden = next; items.forEach((li, i) => li.hidden = hidden.includes(i)); more.hidden = !hidden.length; dots.setAttribute("aria-label", label(hidden.length));
  }
  function open(button, links, keyboard) {
    if (opener === button && menu.matches(":popover-open")) return menu.hidePopover();
    menu.replaceChildren(...links.map(l => { const li = document.createElement("li"), a = document.createElement("a"); a.href = l.href; a.textContent = l.label; if (l.current) a.setAttribute("aria-current", "page"); li.append(a); return li; }));
    opener = button; menu.showPopover(); button.setAttribute("aria-expanded", "true");
    const r = button.getBoundingClientRect(), w = menu.offsetWidth, rtl = getComputedStyle(nav).direction === "rtl";
    menu.style.left = Math.max(8, Math.min(innerWidth - w - 8, rtl ? r.right - w + 6 : r.left - 6)) + "px"; menu.style.top = r.bottom + 6 + "px";
    if (keyboard) menu.querySelector("a")?.focus();
  }
  // light dismiss closes the menu on pointerdown, so remember that it was open to keep a second press a close
  let wasOpen = false; const down = () => wasOpen = opener === dots && menu.matches(":popover-open");
  const onDots = e => { if (wasOpen) { wasOpen = false; if (menu.matches(":popover-open")) menu.hidePopover(); return; } open(dots, [...hidden].sort((a, b) => a - b).map(i => { const a = items[i].querySelector("a"); return { href: a.href, label: a.textContent.trim() }; }), e.detail === 0); };
  const onToggle = e => { if (e.newState === "closed") { opener?.setAttribute("aria-expanded", "false"); } };
  const onKey = e => { const a = [...menu.querySelectorAll("a")], i = a.indexOf(document.activeElement), to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: a.length - 1 }[e.key]; if (to === undefined) return; e.preventDefault(); a[(to + a.length) % a.length].focus(); };
  dots.addEventListener("pointerdown", down); dots.addEventListener("click", onDots); menu.addEventListener("toggle", onToggle); menu.addEventListener("keydown", onKey);
  const ro = new ResizeObserver(() => layout()); measure(); ro.observe(nav); document.fonts?.ready.then(measure);
  return { refresh: measure, get hidden() { return hidden; }, destroy() { ro.disconnect(); more.remove(); menu.remove(); steps.forEach(b => b.remove()); items.forEach(li => li.hidden = false); } };
}
