// Screens and navigation. Everything is built with createElement: text coming
// from the lists or from TMDB is never read as HTML.
import * as C from "./core.js";
import * as N from "./net.js";

const root = document.getElementById("app");
let lib = { entries: [], episodes: [], seasons: [] }, stack = [], notice = "", busy = false;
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
const ICONS = { search: "M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13M15.5 15.5L21 21", back: "M15 4l-8 8 8 8", close: "M5 5l14 14M19 5L5 19", more: "M5 12h.01M12 12h.01M19 12h.01", sort: "M7 4v16M3 16l4 4 4-4M14 6h7M14 12h5M14 18h3" };
function icon(name) {
  const ns = "http://www.w3.org/2000/svg", s = document.createElementNS(ns, "svg"), p = document.createElementNS(ns, "path");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", ICONS[name]); s.append(p); return s;
}
const iconBtn = (name, label, on, id, cls = "") => h("button", { type: "button", class: "ic " + cls, "aria-label": label, on, id }, icon(name));
const tabs = (items, current, pick, name) => h("div", { class: "seg" }, items.map(([k, label]) => h("button", { type: "button", id: name + "-" + k, class: k === current ? "on" : "", "aria-pressed": String(k === current), on: () => pick(k) }, label)));
const msg = (...x) => h("div", { class: "em" }, x);

// ---------- pictures, loaded only when they come near the screen
const jobs = new WeakMap();
const eye = new IntersectionObserver((seen) => seen.forEach((s) => { if (s.isIntersecting) { eye.unobserve(s.target); jobs.get(s.target)?.(); } }), { rootMargin: "400px" });
function cover(title, path, size = "w342", large) {     // path: string, or function returning a promise; large: sharper version laid over it
  const box = h("span", { class: "cov" }, h("span", {}, title));
  const put = (p) => { if (!p) return; const img = h("img", { alt: "", decoding: "async" }); img.onload = () => box.classList.add("ok"); img.onerror = () => img.remove(); img.src = N.image(p, size); box.append(img);
    if (large) { const big = h("img", { alt: "", src: N.image(p, large) }); big.onerror = () => big.remove(); box.append(big); } };
  if (typeof path !== "function") put(path);
  else { jobs.set(box, () => path().then(put, () => {})); eye.observe(box); }
  return box;
}
const coverOf = (e, size) => { const k = e.key && N.known(e.key); return cover(e.title, k ? k.p : () => N.poster(e), size); };
function face(p) {
  const el = h("span", { class: "fc" }, h("span", {}, p.name.split(" ").map((x) => x[0]).slice(0, 2).join("")));
  if (p.photo) { const i = h("img", { alt: "", loading: "lazy", src: N.image(p.photo, "w185") }); i.onerror = () => i.remove(); el.append(i); }
  return el;
}

// ---------- links between my lists and TMDB
const mine = (c) => lib.entries.find((e) => e.key === c.key) || lib.entries.find((e) => !e.key && e.media === c.media && C.squash(e.title) === C.squash(c.title));
const tag = (e) => (e ? (e.list === "vus" ? ("Vu " + C.fmt(e.rating)).trim() : C.LISTS[e.list]) : "");
const tile = (c) => { const e = mine(c), t = tag(e); return h("button", { type: "button", class: "it", id: "x" + c.key, "aria-label": c.title + (t ? ", " + t : ""), on: () => push({ s: "title", key: c.key, title: c.title }) }, cover(c.title, c.poster), t && h("span", { class: "n st" }, t)); };
const personBtn = (p, i = "") => h("button", { type: "button", class: "pp", id: "w" + p.id + i, on: () => push({ s: "who", id: p.id, name: p.name }) }, face(p), h("b", {}, p.name), p.role && h("span", { class: "mt" }, p.role));

/** Shows a waiting line, then what the promise gives (if the screen is still there). */
function wait(promise, build, label = "Chargement…") {
  const box = h("div", {}, h("p", { class: "em mt" }, label));
  promise.then((x) => { box.replaceChildren(...[build(x)].flat(9).filter(Boolean)); restore(); }, (e) => box.replaceChildren(msg(e.kind === "nokey" ? "Ajoute ta clé TMDB dans les réglages pour voir les affiches et chercher des titres." : e.message)));
  return box;
}

// ---------- lists
function listBody(s) {
  const q = s.q || "", all = lib.entries.filter((e) => e.list === s.list && (!q || C.matches(e.title, q)));
  const by = prefs.sorts[s.list] || C.SORTS[s.list][0][0], date = (e) => (e.date && s.list !== "voir" ? C.showDate(e.date) : "");
  const none = () => (q ? msg(h("p", {}, `« ${q} » n’est pas dans ${C.LISTS[s.list]}.`), h("button", { type: "button", class: "go", on: () => tab("find", q) }, "Chercher partout")) : msg("Rien ici pour l’instant."));
  if (s.list === "cours") return all.length ? C.sortEntries(all, by).map((e) => h("button", { type: "button", class: "rw", id: "e" + e.id, on: () => openEntry(e) }, coverOf(e), h("span", {}, h("b", {}, e.title), h("span", { class: "mt" }, C.position(e)), h("span", { class: "mt" }, date(e))), h("b", { class: "note" }, C.fmt(e.rating)))) : none();
  const here = all.filter((e) => e.media === prefs.media), other = q && !here.length && Object.keys(C.MEDIA).find((m) => all.some((e) => e.media === m));
  const pick = (m) => { prefs.media = m; savePrefs(); top().y = 0; draw(); };
  return [tabs(Object.entries(C.MEDIA).map(([m, n]) => [m, n + " " + all.filter((e) => e.media === m).length]), prefs.media, pick, "m"),
    here.length ? h("div", { class: "wall" }, C.sortEntries(here, by).map((e) => h("button", { type: "button", class: "it", id: "e" + e.id, "aria-label": e.title + (e.rating != null ? ", " + C.fmt(e.rating) : ""), on: () => openEntry(e) }, coverOf(e), e.rating != null && h("span", { class: "n" }, C.fmt(e.rating)))))
      : other ? msg(h("p", {}, `Rien dans ${C.MEDIA[prefs.media]}, mais trouvé dans ${C.MEDIA[other]}.`), h("button", { type: "button", class: "go", on: () => pick(other) }, "Voir dans " + C.MEDIA[other])) : none()];
}
function nextSort() {
  const l = top().list, all = C.SORTS[l], now = prefs.sorts[l] || all[0][0];
  prefs.sorts[l] = all[(all.findIndex((x) => x[0] === now) + 1) % all.length][0]; savePrefs(); top().y = 0; draw();
}
const openEntry = (e) => push({ s: "title", entry: e.media + "|" + e.list + "|" + e.title, key: e.key, title: e.title });

// ---------- search everywhere
const KINDS = [["", "Tout"], ["films", "Films"], ["series", "Séries"], ["anime", "Animés"], ["gens", "Personnes"]];
function findBody(s) {
  const q = (s.q || "").trim(), f = s.f || "", head = tabs(KINDS, f, (k) => { s.f = k; s.y = 0; draw(); }, "k");
  if (!q) return [head, f === "gens" ? msg("Écris le nom d’un acteur, d’une actrice ou d’un réalisateur.") : [h("h2", {}, "Tendances de la semaine"), wait(N.trending(), (t) => h("div", { class: "wall" }, t.filter((c) => !f || c.media === f).map(tile)))]];
  return [head, wait(N.search(q), (r) => {
    const people = !f || f === "gens" ? r.people : [], titles = f === "gens" ? [] : r.titles.filter((c) => !f || c.media === f);
    if (!people.length && !titles.length) return msg(`Rien trouvé pour « ${q} ».`);
    const P = people.length && [h("h2", {}, "Personnes"), h("div", { class: "hs" + (f ? " many" : "") }, people.map((p) => personBtn(p)))];
    const T = titles.length && [h("h2", {}, "Titres"), h("div", { class: "res" }, titles.map((c) => h("button", { type: "button", class: "rw s", id: "x" + c.key, on: () => push({ s: "title", key: c.key, title: c.title }) }, cover(c.title, c.poster, "w185"), h("span", {}, h("b", {}, c.title), h("span", { class: "mt" }, C.ONE[c.media] + (c.year ? ", " + c.year : ""))), h("b", { class: "note mt" }, tag(mine(c))))))];
    return [T, P];
  }, "Recherche…")];
}

// ---------- title page
function gridOf(e, counts) {
  if ((e.media !== "series" && e.media !== "anime") || e.list === "voir") return null;
  const m = C.gridModel(lib, e, counts), H = Math.min(25, Math.max(1, ...m.seasons.map((s) => s.episodes.length))), info = h("p", { class: "mt say", role: "status" }, "Touche une case pour le détail.");
  const lab = (t, c) => h("i", { class: c }, t), gap = () => h("i", {});
  const cell = (v, label, empty, c) => { const b = h("button", { type: "button", class: c, "aria-label": label, on: () => (info.textContent = label) }, v == null ? empty : C.fmt(v, 1)); if (v != null) [b.style.background, b.style.color] = C.noteColor(v); return b; };
  const say = (a, v, ...x) => [a, v == null ? "pas de note" : "note " + C.fmt(v), ...x].filter(Boolean).join(" · ");
  const cols = m.seasons.flatMap((s) => Array.from({ length: Math.max(1, Math.ceil(s.episodes.length / 25)) }, (_, k) => {
    const part = s.episodes.slice(k * 25, k * 25 + 25), first = k === 0;
    return h("div", {}, lab(first ? "S" + s.n : k * 25 + 1), Array.from({ length: H }, (_, i) => (part[i] ? cell(part[i].rating, say(`S${s.n} É${part[i].n}`, part[i].rating, part[i].date && "vu le " + C.showDate(part[i].date), part[i].comment), "·") : first && !i && s.unknown ? cell(null, `Saison ${s.n} : nombre d’épisodes inconnu`, "?") : gap())),
      first ? [cell(s.avg, say(`Moyenne saison ${s.n}`, s.avg), "–", "sep"), cell(s.rating, say(`Ma note saison ${s.n}`, s.rating, s.comment), "–"), gap()] : null);
  }));
  return h("div", { class: "gw" }, h("div", { class: "gr", tabIndex: -1 },
    h("div", {}, gap(), Array.from({ length: H }, (_, i) => lab(i + 1)), lab("moy", "sep"), lab("moi"), lab("sér")), cols,
    h("div", { class: "tot" }, lab("Tot"), Array.from({ length: H }, gap), cell(m.avgOfAvgs, say("Moyenne des saisons", m.avgOfAvgs), "–", "sep"), cell(m.avgOfNotes, say("Moyenne de mes notes de saison", m.avgOfNotes), "–"), cell(m.rating, say("Ma note", m.rating), "–"))), info);
}
function titleBody(s) {
  const e = s.entry ? lib.entries.find((x) => x.media + "|" + x.list + "|" + x.title === s.entry) || mine(s) : mine(s), key = s.key || e?.key;
  const page = (d) => {
    const media = e?.media || d?.media, seasons = d && Object.values(d.counts).filter(Boolean).length;
    const len = d?.runtime ? `${Math.floor(d.runtime / 60)} h ${String(d.runtime % 60).padStart(2, "0")}` : seasons ? seasons + (seasons > 1 ? " saisons" : " saison") : "";
    if (d?.poster) N.tint(d.poster).then(([a, b]) => { if (top() === s) color(a, b); });
    return h("div", { class: "fi" },
      h("div", { class: "hero" }, cover(e?.title || d?.title || s.title, d ? d.poster : key && N.known(key)?.p, "w342", "w780")),
      h("div", { class: "tx" }, h("h1", {}, e?.title || d?.title || s.title), h("p", { class: "mt" }, [d?.year, d?.genres.slice(0, 2).join(", "), len].filter(Boolean).join(" · ") || C.ONE[media] || ""),
        h("div", { class: "st1" }, e?.rating != null && h("strong", {}, C.fmt(e.rating)), h("span", {}, e ? [C.LISTS[e.list], C.position(e)].filter(Boolean).join(", ") : "Pas dans tes listes", e?.date && h("span", { class: "mt" }, (e.list === "voir" ? "Ajouté le " : "Vu le ") + C.showDate(e.date))))),
      h("div", { class: "rs" }, e?.comment && h("p", { class: "quote" }, e.comment), d?.overview && h("p", {}, d.overview)),
      d?.people.length ? h("div", { class: "bb" }, h("h2", {}, (media === "films" ? "Réalisation" : "Création") + " et acteurs"), h("div", { class: "hs" }, d.people.map((p, i) => personBtn(p, "-" + i)))) : null,
      e && gridOf(e, d?.counts));
  };
  const box = h("div", {}, page(null)), fill = (d) => { if (top() === s) { box.replaceChildren(page(d)); restore(); } };
  if (N.keys()?.tmdb) Promise.resolve(key || (e && N.resolve(e))).then((k) => (k ? N.details(k).then(fill) : null)).catch((x) => box.querySelector(".rs")?.append(h("p", { class: "mt" }, x.message)));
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
    try { await N.checkKeys(n); await N.sync(n); N.store.write("keys", n); navigator.storage?.persist?.(); load(); tab("cours"); } catch (x) { out.textContent = x.message; send.disabled = false; }
  };
  const wipe = h("button", { type: "button", class: "go alt", on: () => { if (wipe.dataset.sure) { N.forget(); location.reload(); } else { wipe.dataset.sure = 1; wipe.textContent = "Toucher encore pour tout effacer ici"; } } }, "Oublier cet appareil");
  const at = N.store.read("synced", 0);
  return h("form", { class: "set", on: save }, h("h1", {}, k.github ? "Réglages" : "Watchlist"),
    h("p", { class: "mt" }, k.github ? "Dernière mise à jour des listes : " + new Date(at).toLocaleString("fr-FR") + "." : "Les clés restent sur cet appareil. Elles ne sont envoyées qu’à GitHub et à TMDB."),
    field("s-repo", "Dépôt des listes", "nom/depot", { type: "text", value: k.repo || "", required: true }),
    field("s-gh", "Clé GitHub", k.github ? "Enregistrée. Laisse vide pour la garder." : "Commence par github_pat_, lecture seule, ce seul dépôt", { type: "password", required: !k.github }),
    field("s-tm", "Clé TMDB", k.tmdb ? "Enregistrée. Laisse vide pour la garder." : "Pour les affiches et la recherche", { type: "password" }), out, send, k.github && wipe);
}

// ---------- frame, navigation
const color = (a = 210, b = 12) => { root.style.setProperty("--h", a); root.style.setProperty("--s", b + "%"); };
function restore() { const b = root.querySelector(".body"), y = top()?.y; if (b && y && b.scrollTop < y) b.scrollTop = y; }
function draw(focus) {
  const s = top(), act = document.activeElement?.id, amb = s.s === "title" || s.s === "who"; let head, body;
  root.className = amb ? "amb" : ""; if (root.dataset.on !== String(s.n)) color(); root.dataset.on = s.n;
  const box = (label) => h("input", { id: "q", type: "text", inputMode: "search", enterKeyHint: "search", placeholder: label, "aria-label": label, value: s.q || "", autocomplete: "off", spellcheck: false });
  if (s.s === "set") { root.replaceChildren(h("div", { class: "body" }, setup()), N.keys() ? nav() : ""); return; }
  if (s.s === "list") {
    const by = prefs.sorts[s.list] || C.SORTS[s.list][0][0];
    head = s.q == null ? h("div", { class: "top" }, h("h1", {}, C.LISTS[s.list]), h("button", { type: "button", class: "sort", id: "sort", "aria-label": "Changer le tri", on: nextSort }, icon("sort"), C.SORTS[s.list].find((x) => x[0] === by)[1]), iconBtn("search", "Chercher dans " + C.LISTS[s.list], () => { s.q = ""; draw("q"); }, "loupe"), iconBtn("more", "Réglages", () => push({ s: "set" }), "more"))
      : h("div", { class: "top" }, box("Chercher dans " + C.LISTS[s.list]), iconBtn("close", "Fermer la recherche", () => { s.q = null; draw("loupe"); }, "shut"));
    body = listBody(s);
  } else if (s.s === "find") { head = h("div", { class: "top" }, box("Un film, une série, une personne"), s.q && iconBtn("close", "Effacer", () => { s.q = ""; draw("q"); }, "shut")); body = findBody(s); }
  else body = s.s === "title" ? titleBody(s) : whoBody(s);
  root.replaceChildren(...[amb && iconBtn("back", "Retour", () => history.back(), "back", "back"), head, notice && h("p", { class: "bar", role: "status" }, notice), h("div", { class: "body" }, body), nav()].filter(Boolean));
  const b = root.querySelector(".body"); b.scrollTop = s.y || 0; b.addEventListener("scroll", () => { if (top() === s) s.y = b.scrollTop; }, { passive: true });
  const to = document.getElementById(typeof focus === "string" ? focus : act || s.focus || ""); if (to) { to.focus({ preventScroll: true }); if (to.id === "q") to.setSelectionRange(99, 99); }
}
function nav() {
  const r = stack[0], on = r.s === "find" ? "find" : r.list;
  return h("nav", {}, [...Object.entries(C.LISTS), ["find", "Chercher"]].map(([k, n]) => h("button", { type: "button", id: "n-" + k, class: k === on ? "on" : "", "aria-current": k === on ? "page" : null, on: () => tab(k) }, n)));
}
let serial = 0;
function push(s) { top().focus = document.activeElement?.id; s.n = ++serial; stack.push(s); history.pushState({ depth: stack.length }, ""); document.activeElement?.blur(); draw(); }
function tab(k, q) { stack = [{ ...(k === "find" ? { s: "find", q: q || "" } : { s: "list", list: k, q: null }), n: ++serial }]; history.replaceState({ depth: 1 }, ""); draw(q ? "q" : undefined); }
addEventListener("popstate", (e) => { const d = e.state?.depth || 1; if (stack.length > d) { stack.length = d; document.activeElement?.blur(); } if (stack.length) draw(); });
let typing;
root.addEventListener("input", (e) => { if (e.target.id !== "q") return; const s = top(); s.q = e.target.value; s.y = 0; clearTimeout(typing); typing = setTimeout(() => { if (top() === s) draw("q"); }, s.s === "find" ? 350 : 60); });

// ---------- keyboard (big screen), same keys as the terminal
function move(key) {
  const cur = document.activeElement, c = cur.getBoundingClientRect(), side = key === "ArrowLeft" || key === "ArrowRight", dir = key === "ArrowRight" || key === "ArrowDown" ? 1 : -1; let best = 1e9, to;
  if (cur === document.body) { (root.querySelector(".body .it, .body .rw") || root.querySelector("button"))?.focus(); return; }
  for (const b of root.querySelectorAll("button, input")) {
    if (b === cur) continue; const q = b.getBoundingClientRect(), dx = q.left + q.width / 2 - c.left - c.width / 2, dy = q.top + q.height / 2 - c.top - c.height / 2, m = (side ? dx : dy) * dir, o = Math.abs(side ? dy : dx);
    if (m < 6 || (side && o > Math.max(c.height, q.height) / 2)) continue; const d = m + o * (side ? 3 : 1.2); if (d < best) { best = d; to = b; }
  }
  if (to) { to.focus({ preventScroll: true }); to.scrollIntoView({ block: "nearest", inline: "nearest" }); }
}
addEventListener("keydown", (e) => {
  const s = top(), text = e.target.tagName === "INPUT", k = e.key, does = (f) => { e.preventDefault(); f(); }, next = (o, x) => { const K = Object.keys(o); return K[(K.indexOf(x) + 1) % K.length]; };
  if (!s || s.s === "set" && text) return;
  if ((e.ctrlKey || e.metaKey) && k === "f" && s.s === "list") return does(() => { s.q ??= ""; draw("q"); });
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (k === "Escape") return does(() => { if (stack.length > 1) history.back(); else if (s.s === "list" && s.q != null) { s.q = null; draw("loupe"); } else document.activeElement?.blur(); });
  if (k === "Enter" && text) return does(() => { if (matchMedia("(pointer:coarse)").matches) e.target.blur(); else root.querySelector(".body .it, .body .rw, .body .pp, .body .go")?.focus(); });
  if (k.startsWith("Arrow") && !(text && (k === "ArrowLeft" || k === "ArrowRight"))) return does(() => move(k));
  if (text) return;
  if (k === "/") does(() => { tab("find"); document.getElementById("q").focus(); });
  else if (stack.length === 1 && (k === "1" || k === "&")) does(() => tab(s.s === "find" ? "cours" : next(C.LISTS, s.list)));
  else if (s.s === "list" && s.list !== "cours" && (k === "2" || k === "é")) does(() => { prefs.media = next(C.MEDIA, prefs.media); savePrefs(); s.y = 0; draw(); });
  else if (s.s === "list" && (k === "3" || k === '"')) does(nextSort);
});

// ---------- start
const load = () => { lib = C.buildLibrary(N.savedTexts()); };
async function refresh() {
  if (busy || !N.keys()) return; busy = true;
  try { const changed = await N.sync(), had = notice; notice = ""; if (changed) load(); if ((changed || had) && top().s !== "set") draw(); }
  catch (e) { notice = e.kind === "offline" ? "Hors connexion : dernières listes connues." : e.message; if (top().s !== "set") draw(); }
  busy = false;
}
document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - N.store.read("synced", 0) > 60000) refresh(); });
if (window.top !== window.self) root.textContent = "Cette app ne s’ouvre pas dans une autre page.";
else if (!N.keys()) { stack = [{ s: "set", n: 0 }]; draw(); }
else { load(); tab("cours"); refresh(); }
