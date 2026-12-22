// node --test tests/      (made-up data only: this repo is public)
import test from "node:test"; import assert from "node:assert/strict";
import * as C from "../js/core.js";
const lib = C.buildLibrary({
  films: "\uFEFFTitle;Watch Date;Rating;tmdb_id\r\nBeta;2024-01-02;8,5;12.0\r\n\"A; \"\"B\"\"\";2019;;\r\n", to_watch_films: "Title;Date Added;tmdb_id\r\nGamma;2025-01-01;\r\n",
  series: "Title;Season;Episode;Watch Date;Rating;Status;tmdb_id;Comment\r\nShow;3;2;;9;in_progress;7;ok\r\n",
  episodes: "Media;Title;tmdb_id;Season;Episode;Watch Date;Rating;Comment\r\nseries;Old name;7;1;2;2024-01-01;6;\r\nseries;Show;;1;1;;8;\r\nanime;Show;;1;3;;1;\r\nseries;Show;7;3;4;;5;\r\n",
  seasons: "Media;Title;tmdb_id;Season;Episodes;Rating;Comment\r\nseries;Show;7;2;5;7;\r\n" });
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
