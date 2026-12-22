// Screens and navigation. Everything is built with createElement: text coming
// from the lists or from TMDB is never read as HTML.
import * as C from "./core.js";
import * as N from "./net.js";

const root = document.getElementById("app");
let lib = { entries: [], episodes: [], seasons: [], posters: new Map() }, stack = [], notice = "", busy = false;
const prefs = N.store.read("prefs", { media: "films", sorts: {} });
const savePrefs = () => N.store.write("prefs", prefs);
const top = () => stack.at(-1);

// ---------- small DOM helpers
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === "on") el.addEventListener(tag === "form" ? "submit" : "click", v);
    else if (k === "class") el.className = v;
    else if (k in el && k !== "list") el[k] = v; else el.setAttribute(k, v);
  }
  el.append(...kids.flat(9).filter((x) => x != null && x !== false && x !== ""));
  return el;
}
const ICONS = { search: "M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13M15.5 15.5L21 21", back: "M15 4l-8 8 8 8", close: "M5 5l14 14M19 5L5 19", more: "M5 12h.01M12 12h.01M19 12h.01", plus: "M12 4v16M4 12h16", sort: "M7 4v16M3 16l4 4 4-4M14 6h7M14 12h5M14 18h3" };
function icon(name) {
  const ns = "http://www.w3.org/2000/svg", s = document.createElementNS(ns, "svg"), p = document.createElementNS(ns, "path");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", ICONS[name]); s.append(p); return s;
}
const iconBtn = (name, label, on, id, cls = "") => h("button", { type: "button", class: "ic " + cls, "aria-label": label, on, id }, icon(name));
const tabs = (items, current, pick, name) => h("div", { class: "seg" }, items.map(([k, label]) => h("button", { type: "button", id: name + "-" + k, class: k === current ? "on" : "", "aria-pressed": String(k === current), on: () => pick(k) }, label)));
const msg = (...x) => h("div", { class: "em" }, x);

// ---------- movement (none at all if the device asks for less)
const moving = () => !matchMedia("(prefers-reduced-motion:reduce)").matches;
const SOFT = "cubic-bezier(.3,.75,.15,1)", noIds = (el) => { if (el !== root) el.inert = true; el.querySelectorAll("[id]").forEach((x) => x.removeAttribute("id")); return el; };
const mid = (el) => { const r = el?.getBoundingClientRect(); return r?.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 } : null; };

/** The page comes out of a round button (open) or is swallowed by it; the button's sign turns into the cross. */
function swell(pane, from, open, isPlus) {
  const w = root.clientWidth, H = root.clientHeight, far = Math.hypot(Math.max(from.x, w - from.x), Math.max(from.y, H - from.y)), cross = pane.querySelector(".x"), c = mid(cross) || from;
  const ink = h("div", { class: "ink" + (isPlus ? " w" : "") }), o = { duration: open ? 600 : 440, easing: open ? SOFT : "cubic-bezier(.5,0,.3,1)", fill: "both", direction: open ? "normal" : "reverse" }; pane.append(ink);
  ink.animate([{ opacity: 1 }, { opacity: 1, offset: 0.35 }, { opacity: 0, offset: 0.9 }, { opacity: 0 }], o);
  cross?.animate([{ transform: isPlus ? `translate(${from.x - c.x}px,${from.y - c.y}px) rotate(-45deg) scale(1.2)` : "rotate(-90deg) scale(.2)", color: isPlus ? "#111" : "#ececec" }, { transform: "none", color: "#ececec" }], o);
  return pane.animate([{ clipPath: `circle(${from.r}px at ${from.x}px ${from.y}px)` }, { clipPath: `circle(${far}px at ${from.x}px ${from.y}px)` }], o).finished.then(() => { ink.remove(); if (open) pane.getAnimations({ subtree: true }).forEach((a) => a.cancel()); }, () => {});
}
/** What is on screen now, kept as a still picture under or over the next screen. */
function still(el) {
  const seen = [...el.querySelectorAll(".body, .seg")].map((x) => [x, x.scrollTop, x.scrollLeft]); noIds(el);
  return () => seen.forEach(([x, t, l]) => { x.scrollTop = t; x.scrollLeft = l; });
}
/** Letters get mixed up, then settle into the new word. */
function shuffle(el, from, to) {
  if (!el || !moving()) return; const pool = [...(from + to).toLowerCase()], start = performance.now(), T = 560; let last = 0;
  const step = (now) => {
    if (!el.isConnected) return; const p = (now - start) / T; if (p >= 1) { el.textContent = to; return; }
    if (now - last > 55) { last = now;
      const n = Math.round(from.length + (to.length - from.length) * Math.min(1, p * 1.6));
      el.replaceChildren(...Array.from({ length: n }, (_, i) => { const set = p > 0.4 + (0.55 * i) / n, s = h("i", {}, set ? to[i] ?? "" : pool[Math.floor(Math.random() * pool.length)]); if (!set) s.style.transform = `translateY(${Math.round(Math.random() * 10 - 5)}px) rotate(${Math.round(Math.random() * 40 - 20)}deg)`; return s; })); }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
/** The magnifier slides to the left and leaves a field behind it; and back. */
function lookIn(open) {
  const s = top(), old = root.querySelector(".top"), go = () => { s.q = open ? "" : null; draw(open ? "q" : "loupe"); };
  if (!old || !moving()) return go();
  go(); const now = root.querySelector(".top"), field = (open ? now : old).querySelector(".fld"), glass = (open ? old : now).querySelector("#loupe"), others = [...(open ? old : now).children];
  old.classList.add("gone"); now.append(old); const w = field.clientWidth, o = { duration: 380, easing: SOFT, fill: "both", direction: open ? "normal" : "reverse" };
  others.forEach((x) => x.animate(x === glass ? [{ opacity: 0 }, { opacity: 0 }] : [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateX(-24px)", offset: 0.6 }, { opacity: 0, transform: "translateX(-24px)" }], o));
  noIds(old); (open ? now : old).querySelector(".x")?.animate([{ opacity: 0, transform: "rotate(-90deg)" }, { opacity: 1, transform: "none" }], o);
  field.querySelector("svg").animate([{ transform: `translateX(${w - 46}px)` }, { transform: "none" }], o);
  field.querySelector("input").animate([{ textIndent: w - 46 + "px" }, { textIndent: "0px" }], o);
  field.animate([{ clipPath: `inset(0 0 0 ${w - 46}px round 23px)` }, { clipPath: "inset(0 0 0 0 round 7px)" }], o).finished.then(() => { old.remove(); now.getAnimations({ subtree: true }).forEach((a) => a.cancel()); }, () => {});
}

// ---------- pictures, loaded only when they come near the screen
const jobs = new WeakMap();
const eye = new IntersectionObserver((seen) => seen.forEach((s) => { if (s.isIntersecting) { eye.unobserve(s.target); jobs.get(s.target)?.(); } }), { rootMargin: "400px" });
function cover(title, path, size = "w342", large) {     // path: string, or function returning a promise; large: sharper version laid over it
  const box = h("span", { class: "cov" }, h("span", {}, title));
  const put = (p) => { if (!p) return; const img = h("img", { alt: "", decoding: "async" }); img.onload = () => box.classList.add("ok"); img.onerror = () => img.remove(); img.src = N.image(p, size); box.append(img);
    if (large && !p.startsWith("blob:")) { const big = h("img", { alt: "", src: N.image(p, large) }); big.onerror = () => big.remove(); box.append(big); } };
  if (typeof path !== "function") put(path);
  else { jobs.set(box, () => path().then(put, () => {})); eye.observe(box); }
  return box;
}
/** My poster for this entry: a TMDB path, a function giving my own image, or null. */
const chosen = (e) => { const p = e && lib.posters.get(e.media + "|" + e.title); return !p ? null : p.startsWith("tmdb:") ? p.slice(5) : () => N.ownPoster(p); };
const coverOf = (e, size) => { const own = chosen(e); if (own) return cover(e.title, own, size); const k = e.key && N.known(e.key); return cover(e.title, k ? k.p : () => N.poster(e), size); };
function face(p) {
  const el = h("span", { class: "fc" }, h("span", {}, p.name.split(" ").map((x) => x[0]).slice(0, 2).join("")));
  if (p.photo) { const i = h("img", { alt: "", loading: "lazy", src: N.image(p.photo, "w185") }); i.onerror = () => i.remove(); el.append(i); }
  return el;
}

// ---------- links between my lists and TMDB
const mine = (c) => lib.entries.find((e) => e.key === c.key) || lib.entries.find((e) => !e.key && e.media === c.media && C.squash(e.title) === C.squash(c.title));
const tag = (e) => (e ? (e.list === "vus" ? ("Vu " + C.fmt(e.rating)).trim() : C.LISTS[e.list]) : "");
const tile = (c) => { const e = mine(c), t = tag(e); return h("button", { type: "button", class: "it", id: "x" + c.key, "aria-label": c.title + (t ? ", " + t : ""), on: () => openCard(c) }, cover(c.title, chosen(e) || c.poster), t && h("span", { class: "n st" }, t)); };
const personBtn = (p, i = "") => h("button", { type: "button", class: "pp", id: "w" + p.id + i, on: () => push({ s: "who", id: p.id, name: p.name }) }, face(p), h("b", {}, p.name), p.role && h("span", { class: "mt" }, p.role));

/** Shows a waiting line, then what the promise gives (if the screen is still there). */
function wait(promise, build, label = "Chargement…") {
  if (promise.value) return h("div", {}, build(promise.value));
  const box = h("div", {}, h("p", { class: "em mt" }, label));
  promise.then((x) => { box.replaceChildren(...[build(x)].flat(9).filter(Boolean)); restore(); }, (e) => box.replaceChildren(msg(e.kind === "nokey" ? "Ajoute ta clé TMDB dans les réglages pour voir les affiches et chercher des titres." : e.message)));
  return box;
}

// ---------- lists
function listBody(s) {
  const q = s.q || "", all = lib.entries.filter((e) => e.list === s.list && (!q || C.matches(e.title, q)));
  const by = prefs.sorts[s.list] || C.SORTS[s.list][0][0], date = (e) => (e.date && s.list !== "voir" ? C.showDate(e.date) : "");
  const none = () => (q ? msg(h("p", {}, `« ${q} » n’est pas dans ${C.LISTS[s.list]}.`), h("button", { type: "button", class: "go", on: () => tab("find", q) }, "Chercher partout")) : msg("Rien ici pour l’instant."));
  if (s.list === "cours") {
    const row = (e) => h("div", { class: "rw" }, h("button", { type: "button", class: "in", id: idOf(e), on: () => openEntry(e) }, coverOf(e), h("span", {}, h("b", {}, e.title), h("span", { class: "mt" }, C.position(e)), h("span", { class: "mt" }, date(e)))), h("button", { type: "button", class: "sq", id: "p" + idOf(e), "aria-label": (e.media === "scans" ? "Chapitre suivant : " : "Épisode suivant : ") + e.title, on: () => plus(e) }, "+1"));
    return all.length ? Object.entries(C.MEDIA).map(([m, n]) => [n, C.sortEntries(all.filter((e) => e.media === m), by)]).filter(([, l]) => l.length)
      .map(([n, l]) => h("section", { class: "zone" }, h("h2", {}, n + " ", h("span", { class: "mt" }, String(l.length))), l.map(row))) : none();
  }
  const here = all.filter((e) => e.media === prefs.media), other = q && !here.length && Object.keys(C.MEDIA).find((m) => all.some((e) => e.media === m));
  const pick = (m) => { prefs.media = m; savePrefs(); top().y = 0; draw(); };
  return [tabs(Object.entries(C.MEDIA).map(([m, n]) => [m, n + " " + all.filter((e) => e.media === m).length]), prefs.media, pick, "m"),
    here.length ? h("div", { class: "wall" }, C.sortEntries(here, by).map((e) => h("button", { type: "button", class: "it", id: idOf(e), "aria-label": e.title + (e.rating != null ? ", " + C.fmt(e.rating) : ""), on: () => openEntry(e) }, coverOf(e), band(e, by))))
      : other ? msg(h("p", {}, `Rien dans ${C.MEDIA[prefs.media]}, mais trouvé dans ${C.MEDIA[other]}.`), h("button", { type: "button", class: "go", on: () => pick(other) }, "Voir dans " + C.MEDIA[other])) : none()];
}
/** Under a poster: my note, with the title or the date beside it when the list is sorted that way. */
function band(e, by) {
  const note = e.rating != null && C.fmt(e.rating), n = e.title.length;
  if (by === "rating") return note && h("span", { class: "n" }, note);
  return h("span", { class: "bd" }, by === "date" ? h("span", { class: "dt" }, e.date ? C.showDate(e.date) : "sans date") : h("span", { class: n > 40 ? "t3" : n > 15 ? "t2" : "" }, e.title), note && h("b", {}, note));
}
function nextSort() {
  const l = top().list, all = C.SORTS[l], now = prefs.sorts[l] || all[0][0], word = () => all.find((x) => x[0] === (prefs.sorts[l] || all[0][0]))[1], was = word();
  prefs.sorts[l] = all[(all.findIndex((x) => x[0] === now) + 1) % all.length][0]; savePrefs(); top().y = 0; draw(); shuffle(root.querySelector("#sort .lb"), was, word());
}
const idOf = (e) => "e" + e.media + "|" + e.title;
const openEntry = (e) => push({ s: "title", entry: e.media + "|" + e.list + "|" + e.title, key: e.key, title: e.title, media: e.media });

// ---------- search everywhere
const KINDS = [["", "Tout"], ["films", "Films"], ["series", "Séries"], ["anime", "Animés"], ["gens", "Personnes"]];
function findBody(s) {
  const q = (s.q || "").trim(), f = s.f || "", head = tabs(KINDS, f, (k) => { s.f = k; s.y = 0; draw(); }, "k");
  if (!q) return [head, f === "gens" ? msg("Écris le nom d’un acteur, d’une actrice ou d’un réalisateur.") : [h("h2", {}, "Tendances de la semaine"), wait(N.trending(), (t) => h("div", { class: "wall" }, t.filter((c) => !f || c.media === f).map(tile)))]];
  return [head, wait(N.search(q), (r) => {
    const people = !f || f === "gens" ? r.people : [], titles = f === "gens" ? [] : r.titles.filter((c) => !f || c.media === f);
    if (!people.length && !titles.length) return msg(`Rien trouvé pour « ${q} ».`);
    const P = people.length && [h("h2", {}, "Personnes"), h("div", { class: "hs" + (f ? " many" : "") }, people.map((p) => personBtn(p)))];
    const T = titles.length && [h("h2", {}, "Titres"), h("div", { class: "res" }, titles.map((c) => row(c, () => where(c))))];
    return [T, P];
  }, "Recherche…")];
}

const openCard = (c) => push({ s: "title", key: c.key, title: c.title, media: c.media });
const row = (c, add) => h("div", { class: "rw s" }, h("button", { type: "button", class: "in", id: "x" + c.key, on: () => openCard(c) }, cover(c.title, c.poster, "w185"), h("span", {}, h("b", {}, c.title), h("span", { class: "mt" }, C.ONE[c.media] + (c.year ? ", " + c.year : "")))),
  mine(c) ? h("b", { class: "note mt" }, tag(mine(c))) : h("button", { type: "button", class: "sq", id: "p" + c.key, "aria-label": "Ajouter " + c.title, on: add }, "+"));

// ---------- add to one list (the round +)
function addBody(s) {
  const q = (s.q || "").trim(), kinds = Object.entries(C.MEDIA).filter(([m]) => s.list !== "cours" || m !== "films");
  const head = tabs(kinds, s.media, (m) => { s.media = m; s.y = 0; draw(); }, "a");
  const hand = q && h("div", { class: "em" }, h("button", { type: "button", class: "go alt", id: "hand", on: () => add({ title: q, media: s.media, key: null }, s.list, true) }, `Ajouter « ${q} » à la main`));
  if (s.media === "scans") return [head, hand || msg("Écris le nom du scan : il n’y a pas de fiche pour les scans, il s’ajoute à la main.")];
  if (!q) return [head, msg("Écris un titre.")];
  return [head, wait(N.search(q), (r) => h("div", { class: "res" }, r.titles.filter((c) => c.media === s.media).map((c) => row(c, () => add(c, s.list, true)))), "Recherche…"), hand];
}

// ---------- title page
function gridOf(e, counts) {
  if ((e.media !== "series" && e.media !== "anime") || e.list === "voir") return null;
  const m = C.gridModel(lib, e, counts), H = Math.min(25, Math.max(1, ...m.seasons.map((s) => s.episodes.length)));
  const lab = (t, c) => h("i", { class: c }, t), gap = () => h("i", {});
  const cell = (v, label, empty, c, open) => { const b = h("button", { type: "button", class: c, "aria-label": label, title: label, on: open }, v == null ? empty : C.fmt(v, 1)); if (v != null) [b.style.background, b.style.color] = C.noteColor(v); return b; };
  const say = (a, v, ...x) => [a, v == null ? "pas de note" : "note " + C.fmt(v), ...x].filter(Boolean).join(" · ");
  const cols = m.seasons.flatMap((s) => Array.from({ length: Math.max(1, Math.ceil(s.episodes.length / 25)) }, (_, k) => {
    const part = s.episodes.slice(k * 25, k * 25 + 25), first = k === 0;
    return h("div", {}, lab(first ? "S" + s.n : k * 25 + 1), Array.from({ length: H }, (_, i) => (part[i] ? cell(part[i].rating, say(`S${s.n} É${part[i].n}`, part[i].rating, part[i].date && "vu le " + C.showDate(part[i].date), part[i].comment), "·", "", () => noteEpisode(e, s.n, part[i])) : first && !i && s.unknown ? cell(null, `Saison ${s.n} : nombre d’épisodes inconnu`, "?", "", () => noteSeason(e, s)) : gap())),
      first ? [cell(s.avg, say(`Moyenne saison ${s.n}`, s.avg), "–", "sep", () => noteSeason(e, s)), cell(s.rating, say(`Ma note saison ${s.n}`, s.rating, s.comment), "–", "", () => noteSeason(e, s)), gap()] : null);
  }));
  return h("div", { class: "gw" }, h("div", { class: "gr", tabIndex: -1 },
    h("div", {}, gap(), Array.from({ length: H }, (_, i) => lab(i + 1)), lab("moy", "sep"), lab("moi"), lab("sér")), cols,
    h("div", { class: "tot" }, lab("Tot"), Array.from({ length: H }, gap), cell(m.avgOfAvgs, say("Moyenne des saisons", m.avgOfAvgs), "–", "sep", () => noteTitle(e)), cell(m.avgOfNotes, say("Moyenne de mes notes de saison", m.avgOfNotes), "–", "", () => noteTitle(e)), cell(m.rating, say("Ma note", m.rating), "–", "", () => noteTitle(e)))));
}
const entryOf = (s) => (s.entry && lib.entries.find((x) => x.media + "|" + x.list + "|" + x.title === s.entry)) || mine(s);
function titleBody(s) {
  const e = entryOf(s), key = s.key || e?.key;
  const page = (d) => {
    const media = e?.media || d?.media, seasons = d && Object.values(d.counts).filter(Boolean).length;
    const len = d?.runtime ? `${Math.floor(d.runtime / 60)} h ${String(d.runtime % 60).padStart(2, "0")}` : seasons ? seasons + (seasons > 1 ? " saisons" : " saison") : "";
    const own = chosen(e), pic = typeof own === "function" ? own() : Promise.resolve(own || d?.poster);
    pic.then((p) => p && N.tint(p)).then((x) => { if (x && top() === s) color(...x); }, () => {});
    return h("div", { class: "fi" },
      h("div", { class: "hero" }, cover(e?.title || d?.title || s.title, own || (d ? d.poster : key && N.known(key)?.p), "w342", "w780")),
      h("div", { class: "tx" }, h("h1", {}, e?.title || d?.title || s.title), h("p", { class: "mt" }, [d?.year, d?.genres.slice(0, 2).join(", "), len].filter(Boolean).join(" · ") || C.ONE[media] || ""),
        h("div", { class: "st1" }, e?.rating != null && h("strong", {}, C.fmt(e.rating)), h("span", {}, e ? [C.LISTS[e.list], C.position(e)].filter(Boolean).join(", ") : "Pas dans tes listes", e?.date && h("span", { class: "mt" }, (e.list === "voir" ? "Ajouté le " : "Vu le ") + C.showDate(e.date))))),
      h("div", { class: "rs" }, actions(e, d || s), e?.comment && h("p", { class: "quote" }, e.comment), d?.overview && h("p", {}, d.overview)),
      d?.people.length ? h("div", { class: "bb" }, h("h2", {}, (media === "films" ? "Réalisation" : "Création") + " et acteurs"), h("div", { class: "hs" }, d.people.map((p, i) => personBtn(p, "-" + i)))) : null,
      e && gridOf(e, d?.counts));
  };
  const ready = key && N.keys()?.tmdb && N.details(key).value, box = h("div", {}, page(ready || null)), fill = (d) => { if (top() === s) { box.replaceChildren(page(d)); restore(); } };
  if (N.keys()?.tmdb && !ready) Promise.resolve(key || (e && N.resolve(e))).then((k) => (k ? N.details(k).then(fill) : null)).catch((x) => box.querySelector(".rs")?.append(h("p", { class: "mt" }, x.message)));
  return box;
}
function whoBody(s) {
  return wait(N.person(s.id), (p) => {
    const have = p.titles.filter(mine).length, list = s.f ? p.titles.filter((c) => !mine(c)) : p.titles, best = p.titles.filter((c) => c.poster).sort((a, b) => b.votes - a.votes)[0];
    if (best) N.tint(best.poster).then(([a, b]) => { if (top() === s) color(a, b); });
    const wall = (t, l) => l.length ? [h("h2", {}, t), h("div", { class: "wall" }, l.map(tile))] : null;
    return [h("div", { class: "pe" }, face(p), h("div", {}, h("h1", {}, p.name), h("p", { class: "mt" }, `${p.titles.length} titre${p.titles.length > 1 ? "s" : ""}, dont ${have} dans tes listes`))),
      tabs([["", "Tout"], ["1", "Pas dans mes listes"]], s.f || "", (f) => { s.f = f; draw(); }, "f"), wall("À la réalisation", list.filter((c) => c.directed)), wall("À l’écran", list.filter((c) => !c.directed))];
  });
}

// ---------- settings
function setup() {
  const k = N.keys() || {}, out = h("p", { class: "err", role: "alert" });
  const field = (id, label, help, props) => h("label", {}, h("b", {}, label), h("span", { class: "mt" }, help), h("input", { id, autocomplete: "off", autocapitalize: "off", spellcheck: false, ...props }));
  const send = h("button", { class: "go", type: "submit" }, "Enregistrer sur cet appareil");
  const save = async (ev) => {
    ev.preventDefault(); const v = (id) => ev.target.querySelector("#" + id).value.trim();
    const n = { repo: v("s-repo"), github: v("s-gh") || k.github || "", tmdb: v("s-tm") || k.tmdb || "" };
    send.disabled = true; out.textContent = "Vérification…";
    try { await N.checkKeys(n); if (k.repo && n.repo !== k.repo) { N.ops.set([]); N.store.write("sent", null); N.store.write("branch", null); } await N.sync(n, false); N.store.write("keys", n); navigator.storage?.persist?.(); load(); tab("cours"); } catch (x) { out.textContent = x.message; send.disabled = false; }
  };
  const wipe = h("button", { type: "button", class: "go alt", on: () => { if (wipe.dataset.sure) { N.forget(); location.reload(); } else { wipe.dataset.sure = 1; const n = N.ops.all().length; wipe.textContent = n ? `${n} modification(s) non envoyée(s) seront perdues. Toucher encore` : "Toucher encore pour tout effacer ici"; } } }, "Oublier cet appareil");
  const at = N.store.read("synced", 0);
  return h("form", { class: "set", on: save }, stack.length < 2 && h("h1", {}, "Watchlist"),
    h("p", { class: "mt" }, k.github ? "Dernière mise à jour des listes : " + new Date(at).toLocaleString("fr-FR") + "." + (N.ops.all().length ? ` ${N.ops.all().length} modification(s) à envoyer.` : "") : "Les clés restent sur cet appareil. Elles ne sont envoyées qu’à GitHub et à TMDB."),
    field("s-repo", "Dépôt des listes", "nom/depot", { type: "text", value: k.repo || "", required: true }),
    field("s-gh", "Clé GitHub", k.github ? "Enregistrée. Laisse vide pour la garder." : "Commence par github_pat_, pour ce seul dépôt", { type: "password", required: !k.github }),
    field("s-tm", "Clé TMDB", k.tmdb ? "Enregistrée. Laisse vide pour la garder." : "Pour les affiches et la recherche", { type: "password" }), out, send, k.github && wipe);
}

// ---------- frame, navigation
const color = (a = 210, b = 12) => { root.style.setProperty("--h", a); root.style.setProperty("--s", b + "%"); };
function restore() { const b = root.querySelector(".body"), y = top()?.y; if (b && y && b.scrollTop < y) b.scrollTop = y; }
function draw(focus) {
  const s = top(), act = document.activeElement?.id, amb = s.s === "title" || s.s === "who"; let head, body;
  root.className = amb ? "amb" : ""; if (root.dataset.on !== String(s.n)) color(); root.dataset.on = s.n;
  const box = (label) => h("div", { class: "fld" }, icon("search"), h("input", { id: "q", type: "text", inputMode: "search", enterKeyHint: "search", placeholder: label, "aria-label": label, value: s.q || "", autocomplete: "off", spellcheck: false }));
  const cross = () => iconBtn("close", "Fermer", () => history.back(), "shut", "x");
  if (s.s === "set") { const page = h("div", { class: "body" }, setup()); root.replaceChildren(stack.length > 1 ? h("div", { class: "pane" }, h("div", { class: "top" }, h("h1", {}, "Réglages"), cross()), page) : page); return; }
  if (s.s === "list") {
    const by = prefs.sorts[s.list] || C.SORTS[s.list][0][0];
    head = s.q == null ? h("div", { class: "top" }, h("h1", {}, C.LISTS[s.list]), h("button", { type: "button", class: "sort", id: "sort", "aria-label": "Changer le tri, maintenant : " + C.SORTS[s.list].find((x) => x[0] === by)[1], on: nextSort }, icon("sort"), h("span", { class: "lb" }, C.SORTS[s.list].find((x) => x[0] === by)[1])), iconBtn("search", "Chercher dans " + C.LISTS[s.list], () => lookIn(true), "loupe"), iconBtn("more", "Réglages", () => push({ s: "set" }, root.querySelector("#more")), "more"))
      : h("div", { class: "top" }, box("Chercher dans " + C.LISTS[s.list]), iconBtn("close", "Fermer la recherche", () => lookIn(false), "shut", "x"));
    body = listBody(s);
  } else if (s.s === "find") { head = h("div", { class: "top" }, box("Un film, une série, une personne"), s.q && iconBtn("close", "Effacer", () => { s.q = ""; draw("q"); }, "shut")); body = findBody(s); }
  else if (s.s === "add") { head = [h("div", { class: "top" }, h("h1", {}, "Ajouter à " + C.LISTS[s.list]), cross()), h("div", { class: "top" }, box("Titre à ajouter"))]; body = addBody(s); }
  else body = s.s === "title" ? titleBody(s) : whoBody(s);
  if (s.s === "add") root.replaceChildren(...[h("div", { class: "pane" }, head, notice && h("p", { class: "bar", role: "status" }, notice), h("div", { class: "body" }, body)), toastBox(), sheet].filter(Boolean));
  else root.replaceChildren(...[amb && iconBtn("back", "Retour", () => history.back(), "back", "back"), ...[head].flat(), notice && h("p", { class: "bar", role: "status" }, notice), h("div", { class: "body" }, body), nav(), s.s === "list" && h("button", { type: "button", class: "fab", id: "fab", "aria-label": "Ajouter un titre à " + C.LISTS[s.list], on: openAdd }, icon("plus")), toastBox(), sheet].filter(Boolean));
  const b = root.querySelector(".body"); b.scrollTop = s.y || 0; b.addEventListener("scroll", () => { if (top() === s) s.y = b.scrollTop; }, { passive: true });
  const to = document.getElementById(typeof focus === "string" ? focus : act || s.focus || ""); if (to) { to.focus({ preventScroll: true }); if (to.id === "q") to.setSelectionRange(99, 99); }
}
function nav() {
  const r = stack[0], on = r.s === "find" ? "find" : r.list;
  return h("nav", {}, [...Object.entries(C.LISTS), ["find", "Chercher"]].map(([k, n]) => h("button", { type: "button", id: "n-" + k, class: k === on ? "on" : "", "aria-current": k === on ? "page" : null, on: () => tab(k) }, n)));
}
let serial = 0;
function push(s, button) {      // button: the round button the page comes out of
  top().focus = document.activeElement?.id; let under, place;
  if (button) { s.from = mid(button) || { x: root.clientWidth / 2, y: root.clientHeight - 103, r: 31 }; if (moving()) { under = h("div", { class: "under", inert: true }); place = still(root); under.append(...root.childNodes); } }
  s.n = ++serial; stack.push(s); history.pushState({ depth: stack.length }, ""); document.activeElement?.blur(); draw();
  if (under) { root.prepend(under); place(); swell(root.querySelector(".pane"), s.from, true, s.s === "add").then(() => under.remove()); }
}
function tab(k, q) { stack = [{ ...(k === "find" ? { s: "find", q: q || "" } : { s: "list", list: k, q: null }), n: ++serial }]; history.replaceState({ depth: 1 }, ""); draw(q ? "q" : undefined); }
addEventListener("popstate", (e) => {
  const d = e.state?.depth || 1, was = top(), pane = stack.length > d && was.from && moving() && !e.hasUAVisualTransition && root.querySelector(".pane"), place = pane && still(pane);
  if (stack.length > d) { stack.length = d; document.activeElement?.blur(); } if (!stack.length) return; draw();
  if (pane) { const to = mid(root.querySelector(was.s === "add" ? "#fab" : "#more")) || was.from; root.append(pane); place(); swell(pane, to, false, was.s === "add").then(() => pane.remove()); }
});
let typing;
root.addEventListener("input", (e) => { if (e.target.id !== "q") return; const s = top(); s.q = e.target.value; s.y = 0; clearTimeout(typing); typing = setTimeout(() => { if (top() === s) draw("q"); }, s.s === "list" ? 60 : 350); });

// ---------- keyboard (big screen), same keys as the terminal
function move(key) {
  const cur = document.activeElement, c = cur.getBoundingClientRect(), side = key === "ArrowLeft" || key === "ArrowRight", dir = key === "ArrowRight" || key === "ArrowDown" ? 1 : -1; let best = 1e9, to;
  if (cur === document.body) { (root.querySelector(".body .it, .body .in") || root.querySelector("button"))?.focus(); return; }
  for (const b of (sheet || root).querySelectorAll("button, input")) {
    if (b === cur) continue; const q = b.getBoundingClientRect(), dx = q.left + q.width / 2 - c.left - c.width / 2, dy = q.top + q.height / 2 - c.top - c.height / 2, m = (side ? dx : dy) * dir, o = Math.abs(side ? dy : dx);
    if (m < 6 || (side && o > Math.max(c.height, q.height) / 2)) continue; const d = m + o * (side ? 3 : 1.2); if (d < best) { best = d; to = b; }
  }
  if (to) { to.focus({ preventScroll: true }); to.scrollIntoView({ block: "nearest", inline: "nearest" }); }
}
addEventListener("keydown", (e) => {
  const s = top(), text = e.target.tagName === "INPUT", k = e.key, does = (f) => { e.preventDefault(); f(); }, next = (o, x) => { const K = Object.keys(o); return K[(K.indexOf(x) + 1) % K.length]; };
  if (!s || s.s === "set" && text) return;
  if ((e.ctrlKey || e.metaKey) && k === "f" && s.s === "list") return does(() => (s.q == null ? lookIn(true) : draw("q")));
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (sheet) { if (k === "Escape") does(closeSheet); else if (k.startsWith("Arrow") && !text) does(() => move(k)); return; }
  if (k === "Escape") return does(() => { if (stack.length > 1) history.back(); else if (s.s === "list" && s.q != null) lookIn(false); else document.activeElement?.blur(); });
  if (k === "Enter" && text) return does(() => { if (matchMedia("(pointer:coarse)").matches) e.target.blur(); else root.querySelector(".body .it, .body .in, .body .pp, .body .go")?.focus(); });
  if (k.startsWith("Arrow") && !(text && (k === "ArrowLeft" || k === "ArrowRight"))) return does(() => move(k));
  if (text) return;
  const id = document.activeElement?.id || "", here = s.s === "title" ? entryOf(s) : lib.entries.find((x) => idOf(x) === id && x.list === s.list), going = here && here.list !== "voir";
  if (k === "a" && s.s === "list") return does(openAdd);
  if (k === "a" && s.s === "title" && !here) return does(() => where(s));
  if (going && here.media !== "films" && (k === "+" || k === "=")) return does(() => plus(here));
  if (going && here.media !== "films" && k === "-") return does(() => act(here, { t: "minus" }, "−1"));
  if (going && (here.media === "series" || here.media === "anime") && k === "n") return does(() => nextSeason(here));
  if (going && k === "r") return does(() => noteTitle(here));
  if (here && k === "e") return does(() => editForm(here));
  if (here && k === "m") return does(() => where(here));
  if (k === "/") does(() => { tab("find"); document.getElementById("q").focus(); });
  else if (stack.length === 1 && (k === "1" || k === "&")) does(() => tab(s.s === "find" ? "cours" : next(C.LISTS, s.list)));
  else if (s.s === "list" && s.list !== "cours" && (k === "2" || k === "é")) does(() => { prefs.media = next(C.MEDIA, prefs.media); savePrefs(); s.y = 0; draw(); });
  else if (s.s === "list" && (k === "3" || k === '"')) does(nextSort);
});

// ---------- my changes: shown at once, sent a few seconds later (time to undo)
let sheet = null, toast = null, timer;
const DELAY = 6000;
function commit(list, label) {
  const group = Date.now() + "-" + Math.random().toString(36).slice(2, 8), day = C.today();
  if (!N.ops.set([...N.ops.all(), ...list.map((o, i) => ({ id: group + "-" + i, day, ...o }))])) { notice = "Mémoire pleine : modification non enregistrée."; draw(); return; }
  toast = { label, group }; load(); later();
}
const act = (e, op, label) => { commit([{ ref: C.refOf(e), ...op }], label); draw(); };
function later() { clearTimeout(timer); timer = setTimeout(() => { toast = null; root.querySelector(".toast")?.remove(); refresh(); }, DELAY); }
function toastBox() { return toast && h("div", { class: "toast", role: "status" }, h("span", {}, toast.label), h("button", { type: "button", id: "undo", on: undo }, "Annuler")); }
function undo() {
  if (!toast) return; const g = toast.group; N.ops.set(N.ops.all().filter((o) => !o.id.startsWith(g))); toast = null; sheet = null; load(); draw();
  if (N.ops.all().length) later(); else clearTimeout(timer);
}
const again = (ref) => lib.entries.find((e) => e.media === ref.media && e.title === ref.title && (!ref.list || e.list === ref.list));

function plus(e) {
  act(e, { t: "plus" }, "Ajouté"); const n = again(C.refOf(e)); if (!n) return;
  toast.label = `${n.title}, ${C.position(n)}`; draw();
  if (n.media !== "scans") noteEpisode(n, n.season ?? 1, { n: n.episode }, true);
}
function nextSeason(e) { act(e, { t: "next" }, "Saison suivante"); const n = again(C.refOf(e)); if (n) noteEpisode(n, n.season, { n: 1 }, true); }
function add(c, list, close) {
  const ref = { media: c.media, list, title: c.title, tmdb: c.key ? c.key.slice(1) : "" };
  if (again(ref) && !c.key) { notice = ""; toast = null; showSheet("Déjà là", `« ${c.title} » est déjà dans ${C.LISTS[again(ref).list]}.`, [], null); return; }
  commit([{ ref, t: "add" }], `Ajouté à ${C.LISTS[list]}`);
  if (close && stack.length > 1) { prefs.media = c.media; savePrefs(); history.back(); } else draw();
  if (list !== "voir") afterAdd(ref, c.key);
}
async function afterAdd(ref, key) {        // where am I / which note, right after adding
  let d = null; if (ref.media !== "films" && ref.list === "vus" && key) d = await Promise.race([N.details(key).catch(() => null), new Promise((r) => setTimeout(r, 1500))]);
  const e = again(ref); if (!e || sheet) return;
  const last = d ? Object.entries(d.counts).filter(([, n]) => n).at(-1) : null;
  form(e, [...(ref.media === "films" ? [] : ref.media === "scans" ? ["Chapter"] : ["Season", "Episode"]), ...(ref.list === "vus" ? ["Rating", "Watch Date"] : [])], last ? { Season: last[0], Episode: last[1] } : ref.media === "films" || ref.media === "scans" || e.season != null ? {} : { Season: 1, Episode: 0 });
}
function openAdd() { const l = top().list; push({ s: "add", list: l, media: l === "cours" && prefs.media === "films" ? "series" : prefs.media, q: top().q || "" }, root.querySelector("#fab") || root); document.getElementById("q").focus({ preventScroll: true }); }

// ---------- panels
function showSheet(title, sub, content, ok, okText = "Valider") {
  const err = h("p", { class: "err", role: "alert" });
  const f = h("form", { class: "sh", on: (ev) => { ev.preventDefault(); const bad = ok?.(); if (bad) err.textContent = bad; } }, h("h2", {}, title), sub && h("p", { class: "mt" }, sub), content, ok && err,
    h("div", { class: "bts" }, h("button", { type: "button", class: "go alt", id: "sh-no", on: closeSheet }, ok ? "Annuler" : "Fermer"), ok && h("button", { type: "submit", class: "go", id: "sh-ok" }, okText)));
  sheet = h("div", { class: "veil", role: "dialog", "aria-modal": "true", "aria-label": title }, f); sheet.addEventListener("click", (ev) => { if (ev.target === sheet) closeSheet(); });
  root.querySelector(".veil")?.remove(); root.append(sheet);
  if (matchMedia("(pointer:fine)").matches) f.querySelector("input, .op, .go")?.focus();
}
function closeSheet() { sheet = null; root.querySelector(".veil")?.remove(); }
const done = (list, label) => { closeSheet(); commit(list, label); draw(); };

/** Note field: slider + exact number. value() -> "" | number | null when wrong. */
function noteField(v) {
  const box = h("input", { class: "big", inputMode: "decimal", type: "text", id: "f-note", "aria-label": "Note sur 10", placeholder: "–", value: C.fmt(v), autocomplete: "off" });
  const bar = h("input", { type: "range", min: 0, max: 10, step: 0.1, value: v ?? 7, "aria-label": "Note" });
  const paint = () => { const n = C.num(box.value); [box.style.background, box.style.color] = n != null && n >= 0 && n <= 10 ? C.noteColor(n) : ["", ""]; };
  bar.addEventListener("input", () => { box.value = C.fmt(+bar.value); paint(); }); box.addEventListener("input", () => { const n = C.num(box.value); if (n != null) bar.value = n; paint(); }); paint();
  return { el: [h("b", {}, "Ma note sur 10"), box, h("div", { class: "sl" }, bar, h("span", { class: "mt" }, "0"), h("span", { class: "mt" }, "glisse pour choisir, ou écris-la au-dessus"), h("span", { class: "mt" }, "10"))], value: () => { if (!box.value.trim()) return ""; const n = C.num(box.value); return n != null && n >= 0 && n <= 10 ? n : null; } };
}
const textField = (label, value, props = {}) => { const i = h("input", { type: "text", value: value ?? "", autocomplete: "off", ...props }); return { el: h("label", {}, label, i), value: () => i.value.trim() }; };
const WRONG = "La note va de 0 à 10.";
function noteSheet(title, sub, rating, comment, save) {
  const n = noteField(rating), c = textField("Commentaire", comment);
  showSheet(title, sub, [n.el, c.el], () => { const v = n.value(); if (v === null) return WRONG; save({ Rating: v, Comment: c.value() }); });
}
function noteEpisode(e, s, ep, fresh) {
  const ref = C.refOf(e);
  noteSheet(e.title, [`Saison ${s}, épisode ${ep.n}`, ep.date && "vu le " + C.showDate(ep.date)].filter(Boolean).join(", "), ep.rating, ep.comment, (fields) => done([{ ref, t: "ep", s, e: ep.n, fields }], "Note enregistrée"));
  if (fresh) root.querySelector("#sh-no").textContent = "Sans note";
}
const noteSeason = (e, s) => noteSheet(e.title, "Saison " + s.n, s.rating, s.comment, (fields) => done([{ ref: C.refOf(e), t: "season", s: s.n, fields }], "Note enregistrée"));
const noteTitle = (e) => (e.media === "series" || e.media === "anime" ? noteSheet(e.title, "Le titre entier", e.rating, e.comment, (fields) => done([{ ref: C.refOf(e), t: "edit", fields }], "Note enregistrée")) : form(e, ["Rating"]));

const FIELD = { Title: ["Titre", "title"], Season: ["Saison", "season"], Episode: ["Épisode vu", "episode"], Chapter: ["Chapitre", "chapter"], "Watch Date": ["Vu le (JJ/MM/AAAA)", "date"], "Date Added": ["Ajouté le (JJ/MM/AAAA)", "date"], Comment: ["Commentaire", "comment"] };
function form(e, cols, start = {}) {
  const parts = cols.map((c) => {
    const v = start[c] ?? (c === "Rating" ? e.rating : e[FIELD[c][1]]);
    if (c === "Rating") return [c, noteField(v)];
    if (c === "Season" || c === "Episode" || c === "Chapter") {
      const t = textField(FIELD[c][0], v, { inputMode: "decimal" }), i = t.el.querySelector("input"), low = c === "Season" ? 1 : 0;
      const step = (d) => h("button", { type: "button", class: "st", "aria-label": FIELD[c][0] + (d > 0 ? " plus" : " moins"), on: () => (i.value = Math.max(low, (C.num(i.value) ?? low) + d)) }, d > 0 ? "+" : "−");
      return [c, { el: h("div", { class: "stp" }, t.el, step(-1), step(1)), value: t.value }];
    }
    return [c, textField(FIELD[c][0], c.includes("Date") ? C.showDate(v) : v, c.includes("Date") ? { placeholder: "vide = inconnue" } : {})];
  });
  showSheet(e.title, C.ONE[e.media], parts.map(([, p]) => p.el), () => {
    const fields = {};
    for (const [c, p] of parts) {
      let v = p.value();
      if (c === "Rating" && v === null) return WRONG;
      if (c.includes("Date") && (v = C.parseDate(v)) === null) return "Date impossible. Écris JJ/MM/AAAA, ou juste l’année.";
      if (["Season", "Episode", "Chapter"].includes(c) && v !== "" && !(C.num(v) >= 0)) return FIELD[c][0] + " : il faut un nombre.";
      if (c === "Title" && !v) return "Il faut un titre.";
      fields[c] = v;
    }
    const s = top(); if (s.s === "title" && fields.Title) { s.title = fields.Title; s.media = e.media; s.entry = [e.media, e.list, fields.Title].join("|"); }
    done([{ ref: C.refOf(e), t: "edit", fields }], "Enregistré");
  });
}
const editForm = (e) => form(e, ["Title", ...(e.media === "films" ? [] : e.media === "scans" ? (e.list === "voir" ? [] : ["Chapter"]) : e.list === "voir" ? ["Season"] : ["Season", "Episode"]), ...(e.list === "voir" ? ["Date Added"] : ["Rating", "Watch Date", ...(e.media === "series" || e.media === "anime" ? ["Comment"] : [])])]);

/** Where to put a title: a card from TMDB, or one of my entries. */
function where(x) {
  const e = x.list ? x : mine(x), media = e?.media || x.media, opt = (label, sub, on) => h("button", { type: "button", class: "op", on }, label, h("span", {}, sub));
  const text = { voir: e && e.list !== "voir" ? "La note et la date de ce titre seront effacées" : "Pour plus tard", cours: "Tu choisis où tu en es", vus: "Tu mets une note dans la foulée" };
  showSheet(e?.title || x.title, e ? "Déplacer vers" : "Ajouter à", Object.entries(C.LISTS).reverse().filter(([l]) => l !== e?.list && (l !== "cours" || media !== "films")).map(([l, n]) => opt(n, text[l], () => { closeSheet(); if (e) moveTo(e, l); else add({ ...x, media }, l); })), null);
}
function moveTo(e, to) {
  const had = again({ media: e.media, title: e.title, list: "vus" }) || again({ media: e.media, title: e.title, list: "cours" }), key = e.key;
  act(e, { t: "move", to }, "Déplacé : " + C.LISTS[to]); if (to === "voir" || e.list !== "voir") return;
  const n = again({ media: e.media, title: e.title, list: to }); if (n) afterAdd(C.refOf(n), had ? null : key);
}
function more(e) {
  const show = e.media === "series" || e.media === "anime", opt = (label, on) => h("button", { type: "button", class: "op", on: () => { closeSheet(); on(); } }, label);
  showSheet(e.title, null, [opt("Modifier", () => editForm(e)), show && e.list !== "voir" && opt("Saison suivante", () => nextSeason(e)), e.media !== "films" && e.list !== "voir" && opt(show ? "Enlever un épisode" : "Enlever un chapitre", () => act(e, { t: "minus" }, "−1")), opt("Déplacer", () => where(e)), opt("Retirer de mes listes", () => act(e, { t: "del" }, "Retiré de tes listes"))], null);
}
function actions(e, c) {
  const b = (text, on, alt, id) => h("button", { type: "button", id: "b-" + id, class: "go" + (alt ? " alt" : ""), on }, text);
  if (!e) return c.media ? h("div", { class: "bts" }, b("Ajouter à À voir", () => add(c, "voir"), 0, "add"), b("Autre liste", () => where(c), 1, "where")) : null;
  const dots = b("Plus", () => more(e), 1, "more");
  if (e.list === "voir") return h("div", { class: "bts" }, b(e.media === "films" ? "Je l’ai vu" : "Je commence", () => moveTo(e, e.media === "films" ? "vus" : "cours"), 0, "start"), dots);
  return h("div", { class: "bts" }, e.media !== "films" && b(e.media === "scans" ? "+1 chapitre" : "+1 épisode", () => plus(e), 0, "plus"), b("Noter", () => noteTitle(e), e.media !== "films", "note"), dots);
}

// ---------- start
const load = () => { const T = C.readTables(N.savedTexts()); for (const o of N.ops.all()) C.applyOp(T, o); lib = C.buildLibrary(T); };
let queued = false;
/** Gets the last version of the lists; sends my changes unless they can still be undone. */
async function refresh() {
  if (!N.keys()) return; if (busy) { queued = true; return; }
  busy = true; const had = notice;
  try {
    const { changed, lost } = await N.sync(undefined, !toast); notice = lost.length ? "Introuvable, donc non modifié : " + lost.join(", ") + "." : "";
    if (changed) load(); if (changed || had !== notice) redraw();
  } catch (e) {
    const n = N.ops.all().length; notice = e.kind === "offline" ? "Hors connexion" + (n ? ` : ${n} modification${n > 1 ? "s" : ""} à envoyer.` : " : dernières listes connues.") : e.message; if (notice !== had) redraw();
  }
  busy = false; if (queued) { queued = false; refresh(); }
}
const redraw = () => { if (top().s !== "set") draw(); };
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { if (toast) { clearTimeout(timer); toast = null; root.querySelector(".toast")?.remove(); } if (N.ops.all().length) refresh(); }
  else if (N.ops.all().length || Date.now() - N.store.read("synced", 0) > 60000) refresh();
});
addEventListener("online", refresh);
if (window.top !== window.self) root.textContent = "Cette app ne s’ouvre pas dans une autre page.";
else if (!N.keys()) { stack = [{ s: "set", n: 0 }]; draw(); }
else { load(); tab("cours"); refresh(); }
