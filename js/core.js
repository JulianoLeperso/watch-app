// Pure logic: CSV, lists, sorting, episode grid. No network, no DOM.
// The grid follows build_model() of the terminal app (episode_grid.py).

export const FILES = ["films", "series", "anime", "scans", "to_watch_films", "to_watch_series",
  "to_watch_anime", "to_watch_scans", "episodes", "seasons", "posters"];
export const MEDIA = { films: "Films", series: "Séries", anime: "Animés", scans: "Scans" };
export const ONE = { films: "Film", series: "Série", anime: "Animé", scans: "Scan" };
export const LISTS = { cours: "En cours", vus: "Vus", voir: "À voir" };
export const SORTS = {
  cours: [["date", "Date"], ["title", "Titre"], ["rating", "Note"]],
  vus: [["rating", "Note"], ["date", "Date"], ["title", "Titre"]],
  voir: [["title", "Titre"], ["date", "Ajout"]],
};

export function parseCsv(text) {
  const rows = []; let row = [], cell = "", quoted = false;
  text = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += c; i++; }
      else quoted = false;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === ";") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const head = rows.shift() || [];
  return rows.filter((r) => r.some(Boolean)).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? "").trim()])));
}

export const num = (v) => {
  if (v == null || String(v).trim() === "") return null;
  const n = Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
export const showDate = (d) => (/^\d{4}(-\d{2}){0,2}$/.test(d || "") ? d.split("-").reverse().join("/") : d || "");
export const fmt = (v, digits = 2) => (v == null ? "" : String(Number(v.toFixed(digits))));
export const words = (s) => (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export const squash = (s) => words(s).replace(/ /g, "");
export const matches = (title, query) => (" " + words(title)).includes(" " + words(query)) || squash(title).includes(squash(query));

/** Tables (see readTables) -> {entries, episodes, seasons} */
export function buildLibrary(tables) {
  const table = (n) => tables[n];
  const entries = [];
  for (const media of Object.keys(MEDIA)) {
    for (const [name, waiting] of [[media, false], ["to_watch_" + media, true]]) {
      for (const r of table(name)) {
        const id = num(r.tmdb_id);
        entries.push({
          id: entries.length, media, title: r.Title, tmdb: r.tmdb_id || "",
          key: id ? (media === "films" ? "m" : "t") + id : null,
          list: waiting ? "voir" : r.Status === "in_progress" ? "cours" : "vus",
          rating: num(r.Rating), date: r["Watch Date"] || r["Date Added"] || "",
          season: num(r.Season), episode: num(r.Episode), chapter: num(r.Chapter), comment: r.Comment || "",
        });
      }
    }
  }
  return { entries, episodes: table("episodes"), seasons: table("seasons"), posters: new Map(table("posters").map((r) => [r.Media + "|" + r.Title, r.Poster])) };
}

// ---------- writing: same columns, cleaning, order and rules as watchlist_core.py
const COLUMNS = {
  films: "Title;Watch Date;Rating;tmdb_id", series: "Title;Season;Episode;Watch Date;Rating;Status;tmdb_id;Comment",
  anime: "Title;Season;Episode;Watch Date;Rating;Status;tmdb_id;Comment", scans: "Title;Chapter;Watch Date;Rating;Status",
  to_watch_films: "Title;Date Added;tmdb_id", to_watch_series: "Title;Season;Date Added;tmdb_id", to_watch_anime: "Title;Season;Date Added", to_watch_scans: "Title;Date Added",
  episodes: "Media;Title;tmdb_id;Season;Episode;Watch Date;Rating;Comment", seasons: "Media;Title;tmdb_id;Season;Episodes;Rating;Comment", posters: "Media;Title;Poster",
};
for (const n in COLUMNS) COLUMNS[n] = COLUMNS[n].split(";");
const NUMERIC = new Set(["Season", "Episode", "Episodes", "Chapter", "Rating", "tmdb_id"]);
export function clean(col, v) {
  const s = v == null ? "" : String(v).trim();
  if (/^(nan|none|<na>)$/i.test(s)) return "";
  const n = NUMERIC.has(col) ? num(s) : null;
  return n == null ? s : String(n);
}
const row = (table, v) => Object.fromEntries(COLUMNS[table].map((c) => [c, clean(c, v[c])]));
export const readTables = (texts) => Object.fromEntries(FILES.map((n) => [n, parseCsv(texts[n] || "").map((r) => row(n, r))]));
const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
export function writeCsv(table, rows, eol = "\n") {
  const log = COLUMNS[table][0] === "Media";
  const sorted = [...rows].sort(log ? (a, b) => order(a.Media, b.Media) || order(a.Title, b.Title) || (num(a.Season) || 0) - (num(b.Season) || 0) || (num(a.Episode) || 0) - (num(b.Episode) || 0)
    : (a, b) => !a.Title - !b.Title || order(a.Title, b.Title));
  const cell = (s) => (/[;"\r\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s);
  return [COLUMNS[table], ...sorted.map((r) => COLUMNS[table].map((c) => cell(clean(c, r[c]))))].map((r) => r.join(";") + eol).join("");
}
export const today = (d = new Date()) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
/** "3/5/2026", "05/2026", "2019" or "" -> stored form; null when impossible. */
export function parseDate(text) {
  const t = text.trim(); if (!t) return "";
  const p = t.includes("-") ? t.split("-") : t.split("/").reverse();
  if (p.length > 3 || !p.every((x) => /^\d+$/.test(x)) || p[0].length !== 4) return null;
  const [y, m, d] = [+p[0], +(p[1] ?? 1), +(p[2] ?? 1)], real = new Date(Date.UTC(y, m - 1, d));
  if (y < 1 || real.getUTCMonth() !== m - 1 || real.getUTCDate() !== d) return null;
  return [p[0], ...p.slice(1).map((x) => x.padStart(2, "0"))].join("-");
}

const tableOf = (ref) => (ref.list === "voir" ? "to_watch_" : "") + ref.media;
const findRow = (rows, { title, tmdb }) => rows.find((r) => r.Title === title && (!tmdb || !r.tmdb_id || r.tmdb_id === tmdb)) || (tmdb ? rows.find((r) => r.tmdb_id === tmdb) : null) || null;
const sameShow = (r, media, show) => r.Media === media && (show.tmdb_id && r.tmdb_id ? r.tmdb_id === show.tmdb_id : r.Title === show.Title);
export const refOf = (e) => ({ media: e.media, list: e.list, title: e.title, tmdb: e.tmdb });

/**
 * Applies one change to the tables. A change says what I did ("+1", "note 8"),
 * not what the file must contain, so it can be replayed on a newer version.
 * Returns false when its title no longer exists. `touched` collects table names.
 */
export function applyOp(T, op, touched = new Set()) {
  const { ref } = op, name = tableOf(ref), rows = T[name], r = findRow(rows, ref), shows = ref.media === "series" || ref.media === "anime";
  const entry = (table, s, e, create = true) => {
    let x = T[table].find((q) => num(q.Season) === s && (e == null || num(q.Episode) === e) && sameShow(q, ref.media, r));
    if (!x && create) T[table].push((x = row(table, { Media: ref.media, Title: r.Title, tmdb_id: r.tmdb_id, Season: s, Episode: e })));
    if (x && !x.tmdb_id && r.tmdb_id) x.tmdb_id = r.tmdb_id;
    if (x) touched.add(table);
    return x;
  };
  const set = (x, table, fields) => { for (const [c, v] of Object.entries(fields)) if (COLUMNS[table].includes(c)) x[c] = clean(c, v); };
  const seen = (s, e) => { const x = entry("episodes", s, e); x["Watch Date"] ||= op.day; };
  const status = { vus: "watched", cours: "in_progress" };
  if (op.t === "add") {
    if (r && ref.list === "voir") return true;
    const f = { ...(ref.list === "voir" ? { "Date Added": op.day } : { "Watch Date": op.day, Status: status[ref.list] }), ...op.fields };
    if (r) set(r, name, f); else rows.push(row(name, { Title: ref.title, tmdb_id: ref.tmdb, ...f }));
    touched.add(name); return true;
  }
  if (!r) return false;
  const col = ref.media === "scans" ? "Chapter" : "Episode", season = num(r.Season) ?? 1;
  touched.add(name);
  if (op.t === "plus") { r[col] = clean(col, (num(r[col]) || 0) + 1); r["Watch Date"] = op.day; if (shows) seen(season, num(r[col])); }
  else if (op.t === "minus") {
    const n = num(r[col]) || 0; if (n <= 0) return true;
    if (shows) { const x = entry("episodes", season, n, false); if (x && !x.Rating && !x.Comment) T.episodes.splice(T.episodes.indexOf(x), 1); }
    r[col] = clean(col, Math.max(0, n - 1));
  } else if (op.t === "next") { r.Season = clean("Season", season + 1); r.Episode = "1"; r["Watch Date"] = op.day; seen(season + 1, 1); }
  else if (op.t === "ep") set(entry("episodes", op.s, op.e), "episodes", op.fields);
  else if (op.t === "season") set(entry("seasons", op.s), "seasons", op.fields);
  else if (op.t === "edit") {
    const old = r.Title; set(r, name, op.fields);
    if (shows && r.Title !== old) for (const t of ["episodes", "seasons"]) for (const x of T[t]) if (x.Media === ref.media && x.Title === old) { x.Title = r.Title; touched.add(t); }
    const pic = (t) => T.posters.find((x) => x.Media === ref.media && x.Title === t), p = pic(old);
    if (p && r.Title !== old && !pic(r.Title)) {   // the poster follows; the old line stays if another row needs it
      if ([ref.media, "to_watch_" + ref.media].some((t) => T[t].some((x) => x.Title === old))) T.posters.push({ ...p, Title: r.Title }); else p.Title = r.Title;
      touched.add("posters");
    }
  } else if (op.t === "del") rows.splice(rows.indexOf(r), 1);
  else if (op.t === "move") {
    const to = tableOf({ media: ref.media, list: op.to });
    if (to === name) { r.Status = status[op.to]; return true; }
    touched.add(to);
    const have = ref.list === "voir" && shows ? findRow(T[to], { title: r.Title, tmdb: r.tmdb_id }) : null;
    if (have) {   // "Severance S2" from A voir while S1 is in Vus: same row
      const s = num(r.Season); if (s != null && s !== num(have.Season)) { have.Season = clean("Season", s); have.Episode = "0"; }
      have.Status = status[op.to]; have.tmdb_id ||= r.tmdb_id || "";
    } else T[to].push(row(to, { Title: r.Title, tmdb_id: r.tmdb_id, Season: r.Season, "Date Added": op.day, "Watch Date": op.day, Status: status[op.to] }));
    rows.splice(rows.indexOf(r), 1);
  }
  return true;
}

export function position(e) {
  if (e.media === "films") return "";
  if (e.media === "scans") return e.chapter == null ? "" : "Chapitre " + e.chapter;
  if (e.list === "voir") return e.season == null ? "" : "Saison " + e.season;
  return [e.season == null ? "" : "S" + e.season, e.episode == null ? "" : "É" + e.episode].filter(Boolean).join(" ");
}

export function sortEntries(entries, by) {
  const title = (a, b) => a.title.localeCompare(b.title, "fr", { sensitivity: "base" });
  const blank = (v) => v == null || v === "";
  return [...entries].sort((a, b) => {
    if (by === "title") return title(a, b);
    const x = a[by], y = b[by];
    if (blank(x) || blank(y)) return blank(x) - blank(y) || title(a, b);   // blanks last
    return (x < y ? 1 : x > y ? -1 : 0) || title(a, b);
  });
}

const mean = (list) => {
  const v = list.filter((x) => x != null);
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 100) / 100 : null;   // 2 decimals, like the terminal
};

/** counts = {season: number of episodes} from TMDB, possibly empty. */
export function gridModel(lib, show, counts = {}) {
  const same = (r) => r.Media === show.media && (show.tmdb && r.tmdb_id ? r.tmdb_id === show.tmdb : r.Title === show.title);
  const curS = show.season ?? 1, curE = show.episode ?? 0;
  const eps = lib.episodes.filter(same), notes = lib.seasons.filter(same);
  const numbers = new Set([...eps, ...notes].map((r) => num(r.Season) ?? 0));
  for (let s = 1; s <= curS; s++) numbers.add(s);
  numbers.delete(0);
  const seasons = [...numbers].sort((a, b) => a - b).map((n) => {
    const log = new Map(eps.filter((r) => num(r.Season) === n).map((r) => [num(r.Episode), r]));
    const mine = notes.findLast((r) => num(r.Season) === n) || {};
    const highest = Math.max(0, ...log.keys());
    const count = n < curS ? num(mine.Episodes) || counts[n] || highest : Math.max(n === curS ? curE : 0, highest);
    const episodes = Array.from({ length: count }, (_, i) => {
      const r = log.get(i + 1) || {};
      return { n: i + 1, rating: num(r.Rating), date: r["Watch Date"] || "", comment: r.Comment || "" };
    });
    return { n, episodes, unknown: n < curS && !count, rating: num(mine.Rating), comment: mine.Comment || "", avg: mean(episodes.map((e) => e.rating)) };
  });
  return { seasons, rating: show.rating, avgOfAvgs: mean(seasons.map((s) => s.avg)), avgOfNotes: mean(seasons.map((s) => s.rating)) };
}

const STOPS = [[0, 58, 0, 0], [3, 176, 24, 24], [5, 217, 138, 26], [6.5, 200, 192, 48], [8, 63, 160, 64], [10, 0, 61, 22]];
/** Red -> green gradient of the terminal: [background, text]. */
export function noteColor(v) {
  v = Math.min(10, Math.max(0, v));
  let i = 1; while (i < STOPS.length - 1 && v > STOPS[i][0]) i++;
  const a = STOPS[i - 1], b = STOPS[i], t = (v - a[0]) / (b[0] - a[0]);
  const c = [1, 2, 3].map((k) => Math.round(a[k] + (b[k] - a[k]) * t));
  return [`rgb(${c})`, 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2] > 140 ? "#000" : "#fff"];
}
