// The only file that talks to the network: GitHub (my lists) and TMDB.
import { FILES, squash, readTables, writeCsv, applyOp } from "./core.js";

const GH = "https://api.github.com/repos/", TM = "https://api.themoviedb.org/3";
const read = (k, d) => { try { return JSON.parse(localStorage.getItem("wl." + k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem("wl." + k, JSON.stringify(v)); return true; } catch { return false; } };
export const store = { read, write };

export const keys = () => read("keys", null);

// Bigger things (title pages, my own posters) live in IndexedDB, on this device only.
let base;
const db = () => (base ??= new Promise((ok, no) => {
  const r = indexedDB.open("wl", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
}));
const dbDo = (mode, job) => db().then((d) => new Promise((ok, no) => { const r = job(d.transaction("kv", mode).objectStore("kv")); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
const dbGet = (k) => dbDo("readonly", (s) => s.get(k)).catch(() => undefined);
const dbSet = (k, v) => dbDo("readwrite", (s) => s.put(v, k)).catch(() => {});     // full or blocked: only slower

export function forget() {
  dbDo("readwrite", (s) => s.clear()).catch(() => {}); for (const k of Object.keys(localStorage)) if (k.startsWith("wl.")) localStorage.removeItem(k); }

export class NetError extends Error { constructor(kind, message) { super(message); this.kind = kind; } }

// ---------- GitHub
async function github(path, { repo, github: token }, { raw, method = "GET", body } = {}) {
  let r;
  try {
    r = await fetch(GH + repo + path, { method, body: body && JSON.stringify(body), cache: "no-store", credentials: "omit", headers: { Authorization: "Bearer " + token, Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json", ...(body ? { "Content-Type": "application/json" } : {}) } });
  } catch { throw new NetError("offline", "Pas de connexion."); }
  if (r.status === 401) throw new NetError("auth", "Clé GitHub refusée : elle est fausse ou a expiré.");
  if ((r.status === 403 || r.status === 404) && body) throw new NetError("readonly", "Ta clé GitHub est en lecture seule : passe « Contents » en « Read and write » sur GitHub. Tes modifications sont gardées ici.");
  if (r.status === 403 || r.status === 429) throw new NetError("limit", "GitHub refuse pour l’instant. Réessaie dans quelques minutes, ou vérifie les droits de la clé.");
  if (r.status === 404) throw new NetError("auth", "Dépôt introuvable avec cette clé. Vérifie son nom et le dépôt choisi pour la clé.");
  if ((r.status === 409 || r.status === 422) && method === "PATCH") throw new NetError("moved", "La liste a changé entre-temps.");
  if (!r.ok) throw new NetError("server", "GitHub ne répond pas correctement (" + r.status + ").");
  return raw === "blob" ? r.blob() : raw ? r.text() : r.json();
}

/** Refuses anything wider than a one-repository key on a private repository. */
export async function checkKeys(k) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(k.repo)) throw new NetError("form", "Le dépôt s’écrit nom/depot.");
  if (!k.github.startsWith("github_pat_")) throw new NetError("form", "Il faut une clé « fine-grained », qui commence par github_pat_. Les autres ouvrent tous tes dépôts.");
  const info = await github("", k);
  if (!info.private) throw new NetError("form", "Ce dépôt est public : tes listes seraient visibles par tout le monde.");
  if (k.tmdb) await tmdb("/configuration", {}, k.tmdb);
}

// Changes made here and not on GitHub yet. They survive closing the app.
export const ops = { all: () => read("ops", []), set: (list) => write("ops", list) };

async function pull(k) {
  const head = await github("/commits/HEAD", k), old = read("files", {}), now = {};
  const list = (await github("/git/trees/" + head.commit.tree.sha, k)).tree;
  await Promise.all(FILES.map(async (n) => {
    const f = list.find((x) => x.path === n + ".csv"); if (!f) return;
    now[n] = old[n]?.sha === f.sha ? old[n] : { sha: f.sha, text: await github("/git/blobs/" + f.sha, k, { raw: true }) };
  }));
  const dir = list.find((x) => x.path === "posters" && x.type === "tree"), had = read("pics", {});
  if (dir?.sha !== had.sha) write("pics", dir ? { sha: dir.sha, files: Object.fromEntries((await github("/git/trees/" + dir.sha, k)).tree.map((f) => [f.path, f.sha])) } : {});
  const changed = dir?.sha !== had.sha || FILES.some((n) => old[n]?.sha !== now[n]?.sha);
  write("files", now); write("synced", Date.now());
  return { head: head.sha, tree: head.commit.tree.sha, files: now, changed };
}

/**
 * Downloads what changed, then sends my changes as ONE commit on top of it.
 * If someone else pushed meanwhile, GitHub refuses (never forced) and the
 * changes are replayed on the new version. Returns {changed, lost}.
 */
export async function sync(k = keys(), send = true) {
  let changed = false; const lost = [];
  for (let attempt = 0; ; attempt++) {
    const base = await pull(k); changed ||= base.changed;
    const sent = read("sent", null);                       // a send whose answer never came back
    if (sent) {
      const c = sent.commit === base.head ? { status: "identical" } : await github(`/compare/${sent.commit}...${base.head}`, k).catch((e) => { if (e.kind === "auth") return {}; throw e; });
      if (c.status === "identical" || c.status === "ahead") ops.set(ops.all().filter((o) => !sent.ids.includes(o.id)));
      write("sent", null);
    }
    const mine = ops.all(); if (!send || !mine.length) return { changed, lost };
    const T = readTables(Object.fromEntries(Object.entries(base.files).map(([n, f]) => [n, f.text]))), touched = new Set();
    lost.length = 0; for (const o of mine) if (!applyOp(T, o, touched)) lost.push(o.ref.title);
    const out = [...touched].map((n) => ({ n, text: writeCsv(n, T[n], base.files[n]?.text.includes("\r\n") ? "\r\n" : "\n") })).filter((f) => f.text !== base.files[n(f)]?.text);
    const ids = mine.map((o) => o.id), done = () => ops.set(ops.all().filter((o) => !ids.includes(o.id)));
    if (!out.length) { done(); return { changed, lost }; }
    const tree = await github("/git/trees", k, { method: "POST", body: { base_tree: base.tree, tree: out.map((f) => ({ path: f.n + ".csv", mode: "100644", type: "blob", content: f.text })) } });
    const commit = await github("/git/commits", k, { method: "POST", body: { message: "App : " + [...new Set(mine.map((o) => o.ref.title))].slice(0, 5).join(", "), tree: tree.sha, parents: [base.head] } });
    let branch = read("branch", null); if (!branch) write("branch", (branch = (await github("", k)).default_branch));
    write("sent", { commit: commit.sha, ids });
    try { await github("/git/refs/heads/" + branch, k, { method: "PATCH", body: { sha: commit.sha, force: false } }); }
    catch (e) { if (e.kind !== "offline") write("sent", null); if (e.kind === "moved" && attempt < 3) continue; throw e; }
    const files = { ...base.files };
    for (const f of out) files[f.n] = { sha: tree.tree.find((x) => x.path === f.n + ".csv")?.sha, text: f.text };
    write("files", files); done(); write("sent", null);
    return { changed: true, lost };
  }
}
const n = (f) => f.n;
export const savedTexts = () => Object.fromEntries(Object.entries(read("files", {})).map(([n, f]) => [n, f.text]));

// ---------- TMDB
let active = 0; const queue = [];
async function slot(job) {                       // at most 6 requests at a time
  if (active >= 6) await new Promise((r) => queue.push(r));
  active++;
  try { return await job(); } finally { active--; queue.shift()?.(); }
}
export async function tmdb(path, params = {}, key = keys()?.tmdb) {
  if (!key) throw new NetError("nokey", "Pas de clé TMDB.");
  const q = new URLSearchParams({ language: "en-US", ...params }), v4 = key.length > 40;
  if (!v4) q.set("api_key", key);
  return slot(async () => {
    let r;
    try { r = await fetch(TM + path + "?" + q, { credentials: "omit", headers: v4 ? { Authorization: "Bearer " + key } : {} }); }
    catch { throw new NetError("offline", "Pas de connexion."); }
    if (r.status === 401) throw new NetError("auth", "Clé TMDB refusée.");
    if (!r.ok) throw new NetError("server", "TMDB ne répond pas correctement (" + r.status + ").");
    return r.json();
  });
}

export const image = (path, size) => path.startsWith("blob:") ? path : "https://image.tmdb.org/t/p/" + size + path;
const small = read("posters", {}), found = read("found", {}); let timer;
const later = () => { clearTimeout(timer); timer = setTimeout(() => { write("posters", small); write("found", found); }, 800); };
const remember = (key, d) => { small[key] = { p: d.poster_path || "", y: (d.release_date || d.first_air_date || "").slice(0, 4) }; later(); };
export const known = (key) => small[key];

/** TMDB key of an entry; looked up by title when the list has no id (like the terminal). */
export async function resolve(e) {
  if (e.key || e.media === "scans") return e.key;
  const id = e.media + "|" + e.title;
  if (id in found) return (e.key = found[id] || null);
  const year = e.title.match(/\((\d{4})\)\s*$/)?.[1];
  const title = e.title.replace(/(\s*\([^)]*\))+\s*$/, "") || e.title, film = e.media === "films";
  const ask = async (query, y) => (await tmdb(film ? "/search/movie" : "/search/tv", { query, ...(y ? { [film ? "year" : "first_air_date_year"]: y } : {}) })).results || [];
  let list = await ask(title, year);
  if (!list.length && year) list = await ask(title);
  const same = (r) => [r.title, r.name, r.original_title, r.original_name].some((t) => t && squash(t) === squash(title));
  // TMDB matches anime badly: exact title only.
  const hit = e.media === "anime" ? list.find((r) => same(r) && r.genre_ids?.includes(16)) : list.find(same) || list[0];
  found[id] = hit ? (film ? "m" : "t") + hit.id : "";
  if (hit) remember(found[id], hit); else later();
  return (e.key = found[id] || null);
}

const memo = new Map();
const once = (id, job) => { if (!memo.has(id)) { const p = job(); p.then((v) => (p.value = v), () => memo.delete(id)); memo.set(id, p); } return memo.get(id); };

/** An image of the posters/ folder of my lists: downloaded once, then kept here. */
export const ownPoster = (name) => once("o" + name, async () => {
  const sha = read("pics", {}).files?.[name]; if (!sha) { setTimeout(() => memo.delete("o" + name)); return ""; }
  let blob = await dbGet("i" + sha);
  if (!blob) { blob = await slot(() => github("/git/blobs/" + sha, keys(), { raw: "blob" })); dbSet("i" + sha, blob); }
  return URL.createObjectURL(new Blob([blob], { type: "image/jpeg" }));
});

// Title pages are kept for good; only what can still change is asked again after a week.
const WEEK = 7 * 864e5, full = new Map();
async function keep(key, load) {
  const old = await dbGet("d" + key);
  if (old && !(old.v.live && Date.now() - old.at > WEEK)) return old.v;
  try { const v = await load(); dbSet("d" + key, { v, at: Date.now() }); return v; } catch (e) { if (old) return old.v; throw e; }
}
export function details(key) {
  if (!full.has(key)) {
    const film = key[0] === "m";
    const job = keep(key, () => tmdb((film ? "/movie/" : "/tv/") + key.slice(1), { append_to_response: film ? "credits" : "aggregate_credits" }).then((d) => { remember(key, d); return normal(d, film, key); }));
    job.then((v) => (job.value = v), () => full.delete(key)); full.set(key, job);
  }
  return full.get(key);
}
export async function poster(e) {
  const key = await resolve(e);
  if (!key) return "";
  if (!small[key]) { const d = await details(key); small[key] ??= { p: d.poster || "", y: d.year }; later(); }
  return small[key].p;
}
export const kindOf = (r, film) => (film ? "films" : (r.genre_ids || r.genres?.map((g) => g.id) || []).includes(16) && r.original_language === "ja" ? "anime" : "series");
function normal(d, film, key) {
  const cr = (film ? d.credits : d.aggregate_credits) || {};
  const who = (p, role) => ({ id: p.id, name: p.name, photo: p.profile_path, role });
  return {
    key, title: film ? d.title : d.name, media: kindOf(d, film), live: film ? d.status !== "Released" : !/^(Ended|Canceled)$/.test(d.status), poster: d.poster_path, overview: d.overview, runtime: film ? d.runtime : null,
    year: (d.release_date || d.first_air_date || "").slice(0, 4), genres: (d.genres || []).map((g) => g.name),
    counts: Object.fromEntries((d.seasons || []).filter((s) => s.season_number > 0).map((s) => [s.season_number, s.episode_count])),
    people: [...(film ? (cr.crew || []).filter((p) => p.job === "Director") : d.created_by || []).map((p) => who(p, film ? "Réalisation" : "Création")),
      ...(cr.cast || []).slice(0, 15).map((p) => who(p, (p.character || p.roles?.[0]?.character || "").split("/")[0].trim()))],
  };
}
const card = (r) => {
  const film = r.media_type === "movie", key = (film ? "m" : "t") + r.id;
  return { key, title: film ? r.title : r.name, media: kindOf(r, film), poster: r.poster_path, year: (r.release_date || r.first_air_date || "").slice(0, 4), votes: r.vote_count || 0 };
};
export const trending = () => once("trend", async () => (await tmdb("/trending/all/week")).results.filter((r) => r.media_type !== "person" && r.poster_path).map(card));
export const search = (q) => once("q" + q, async () => {
  const all = (await tmdb("/search/multi", { query: q })).results || [];
  return { titles: all.filter((r) => r.media_type !== "person").map(card), people: all.filter((r) => r.media_type === "person").map((p) => ({ id: p.id, name: p.name, photo: p.profile_path })) };
});
export const person = (id) => once("p" + id, async () => {
  const d = await tmdb("/person/" + id, { append_to_response: "combined_credits" }), out = new Map();
  for (const r of d.combined_credits?.crew || []) if (r.job === "Director") out.set(card(r).key, { ...card(r), directed: true });
  for (const r of d.combined_credits?.cast || []) {
    const c = card(r), self = /\bself\b|himself|herself/i.test(r.character || "") || r.genre_ids?.some((g) => g === 10767 || g === 10763);
    if (!self && (!out.has(c.key) || c.key[0] === "t")) out.set(c.key, { ...c, directed: false });
  }
  return { id, name: d.name, photo: d.profile_path, titles: [...out.values()].sort((a, b) => (b.year || "9999").localeCompare(a.year || "9999") || b.votes - a.votes) };
});

/** Main hue of a poster: [hue, saturation %], for the background of a title page. */
export const tint = (path) => once("c" + path, () => new Promise((done) => {
  const img = new Image(); img.crossOrigin = "anonymous"; img.onerror = () => done([210, 12]);
  img.onload = () => {
    try {
      const c = document.createElement("canvas"); c.width = 16; c.height = 24;
      const x = c.getContext("2d"); x.drawImage(img, 0, 0, 16, 24);
      const d = x.getImageData(0, 0, 16, 24).data, bins = Array.from({ length: 18 }, () => [0, 0]);
      for (let i = 0; i < d.length; i += 4) {
        const [r, g, b] = [d[i] / 255, d[i + 1] / 255, d[i + 2] / 255], hi = Math.max(r, g, b), lo = Math.min(r, g, b), l = (hi + lo) / 2, v = hi - lo;
        if (l < 0.12 || l > 0.9 || !v) continue;
        const h = ((hi === r ? (g - b) / v : hi === g ? 2 + (b - r) / v : 4 + (r - g) / v) * 60 + 360) % 360, s = v / (1 - Math.abs(2 * l - 1)), bin = bins[Math.floor(h / 20)];
        bin[0] += s; bin[1]++;
      }
      const top = bins.reduce((m, b, i) => (b[0] > bins[m][0] ? i : m), 0), [sum, n] = bins[top];
      done(n ? [top * 20 + 10, Math.round(Math.min(60, 15 + (45 * sum) / n))] : [210, 8]);
    } catch { done([210, 12]); }
  };
  img.src = image(path, "w92");
}));
