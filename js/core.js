// Pure logic: CSV, lists, sorting, episode grid. No network, no DOM.
// The grid follows build_model() of the terminal app (episode_grid.py).

export const FILES = ["films", "series", "anime", "scans", "to_watch_films", "to_watch_series",
  "to_watch_anime", "to_watch_scans", "episodes", "seasons"];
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

/** {file name: csv text} -> {entries, episodes, seasons} */
export function buildLibrary(texts) {
  const table = (n) => parseCsv(texts[n] || "");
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
  return { entries, episodes: table("episodes"), seasons: table("seasons") };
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
