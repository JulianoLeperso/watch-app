// node --test tests/      (made-up data only: this repo is public)
import test from "node:test"; import assert from "node:assert/strict";
import * as C from "../js/core.js";
const texts = {
  films: "\uFEFFTitle;Watch Date;Rating;tmdb_id\r\nBeta;2024-01-02;8,5;12.0\r\n\"A; \"\"B\"\"\";2019;;\r\n", to_watch_films: "Title;Date Added;tmdb_id\r\nGamma;2025-01-01;\r\n",
  series: "Title;Season;Episode;Watch Date;Rating;Status;tmdb_id;Comment\r\nShow;3;2;;9;in_progress;7;ok\r\n",
  episodes: "Media;Title;tmdb_id;Season;Episode;Watch Date;Rating;Comment\r\nseries;Old name;7;1;2;2024-01-01;6;\r\nseries;Show;;1;1;;8;\r\nanime;Show;;1;3;;1;\r\nseries;Show;7;3;4;;5;\r\n",
  seasons: "Media;Title;tmdb_id;Season;Episodes;Rating;Comment\r\nseries;Show;7;2;5;7;\r\n" };
const lib = C.buildLibrary(C.readTables(texts));
test("csv and lists", () => {
  const [a, b, g, s] = lib.entries;
  assert.deepEqual([a.title, a.rating, a.key, a.list], ["Beta", 8.5, "m12", "vus"]); assert.equal(b.title, 'A; "B"');
  assert.deepEqual([g.list, g.key, s.list, s.key, C.position(s)], ["voir", null, "cours", "t7", "S3 É2"]);
});
test("sort: blanks last", () => { assert.deepEqual(C.sortEntries(lib.entries.slice(0, 2), "rating").map((e) => e.title), ["Beta", 'A; "B"']); assert.equal(C.sortEntries(lib.entries, "title")[0].title, 'A; "B"'); });
test("grid", () => {
  const m = C.gridModel(lib, lib.entries[3], { 1: 3, 2: 9 });
  assert.deepEqual(m.seasons.map((s) => s.episodes.length), [3, 5, 4]); assert.deepEqual(m.seasons.map((s) => s.avg), [7, null, 5]);
  assert.deepEqual([m.avgOfAvgs, m.avgOfNotes, m.rating], [6, 7, 9]);
});
test("text", () => { assert.equal(C.showDate("2026-05-03"), "03/05/2026"); assert.equal(C.showDate("2019"), "2019"); assert.ok(C.matches("Shōgun: Été", "ete")); assert.ok(!C.matches("Beta", "zz")); });
test("changes", () => {
  const T = C.readTables(texts), ref = { media: "series", list: "cours", title: "Show", tmdb: "7" }, day = "2026-02-03", go = (o) => C.applyOp(T, { ref, day, ...o });
  go({ t: "plus" }); assert.match(C.writeCsv("series", T.series), /^Show;3;3;2026-02-03;9;in_progress;7;ok$/m); assert.match(C.writeCsv("episodes", T.episodes), /^series;Show;7;3;3;2026-02-03;;$/m);
  go({ t: "minus" }); assert.doesNotMatch(C.writeCsv("episodes", T.episodes), /;3;3;/);
  go({ t: "edit", fields: { Title: 'New; "x"' } }); assert.match(C.writeCsv("seasons", T.seasons), /^series;"New; ""x""";7;2;5;7;$/m);
  assert.equal(go({ t: "move", to: "voir", ref: { ...ref, tmdb: "", title: "Nope" } }), false);
  assert.equal(C.parseDate("3/5/2026"), "2026-05-03"); assert.equal(C.parseDate("31/02/2026"), null); assert.equal(C.parseDate("2019"), "2019");
});
test("posters follow a rename", () => {
  const T = C.readTables({ ...texts, posters: "Media;Title;Poster\nseries;Show;show.jpg\n" });
  assert.equal(C.buildLibrary(T).posters.get("series|Show"), "show.jpg");
  C.applyOp(T, { t: "edit", day: "2026-01-01", ref: { media: "series", list: "cours", title: "Show", tmdb: "7" }, fields: { Title: "New" } });
  assert.equal(C.writeCsv("posters", T.posters), "Media;Title;Poster\nseries;New;show.jpg\n");
});
