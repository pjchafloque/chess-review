// The coach's sentences against the board: the newest games' costly moves, explained by the page's own code, with
// the claims that can be checked worked out again here. ("all" checks every stored game.)
"use strict";
const fs = require("fs"), path = require("path"), { ROOT, page, readGame } = require("../scripts/tactics.js");
const { Chess } = require("../scripts/vendor/chess.js");
const read = f => JSON.parse(fs.readFileSync(path.join(ROOT, "data", f), "utf8")), an = read("analysis.json"), { ctx, x } = page();
const games = read("games.json").games.slice(0, process.argv[2] === "all" ? undefined : 250), bad = {};
let n = 0;
const no = (what, g, i, t) => { (bad[what] = bad[what] || []).push(g.id + " " + (i >> 1) + (i % 2 ? "... " : ". ") + g.moves[i].san + " | " + t.slice(0, 220)); };
for (const e of games) {
  const a = an[e.id], r = a && a.e && readGame(ctx, x, e, a); if (!r) continue;
  const { g, ev, me } = r;
  for (let i = 0; i < g.nply; i++) {
    if (x.moverAt(g, i) !== me || !ev[i] || !ev[i + 1]) continue;
    const b = x.epFor(ev[i], me), after = x.epFor(ev[i + 1], me); if (b - after < x.GRADE_INACC) continue;
    n++;
    let o; try { o = x.explainMove(g, i, x.gradeAt(g, ev, i), ev, a.r && a.r[i], a.p && a.p[i]); } catch (err) { no("threw " + err.message, g, i, ""); continue; }
    const t = o.html.replace(/<[^>]+>/g, ""), c = new Chess(g.fens[i + 1]);
    if (!t.trim() || !o.brief.trim()) no("nothing to say", g, i, t);
    if (/undefined|null|NaN|\[object/.test(t + o.brief)) no("a hole in the text", g, i, t);
    if (/the better game/.test(t) && after > .45) no("says they're better when they aren't", g, i, t);
    if (/your advantage is gone/.test(t) && (after < .4 || after > .6)) no("says it's even when it isn't", g, i, t);
    const sc = /\(([+\u2212]?)(\d+\.\d)\)/.exec(t + " " + o.brief), cp = ev[i].cp;   // the better move's score, from White's side like the eval bar
    if (sc && cp != null && (sc[1] !== (cp > 0 ? "+" : cp < 0 ? "\u2212" : "") || sc[2] !== Math.abs(cp / 100).toFixed(1))) no("the better move's score isn't the one on the eval bar", g, i, t);
    if (c.in_stalemate() && !/stalemate/i.test(t)) no("doesn't say it's stalemate", g, i, t);
    const h = /Your (\w+) on ([a-h][1-8]) was hanging/.exec(t);
    if (h) {   // it can be taken at once, and nothing takes back
      const u = a.r[i][0], took = u.slice(2, 4) === h[2] && c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: "q" });
      if (u.slice(2, 4) === h[2] && (!took || !took.captured || c.moves({ verbose: true }).some(m => m.to === h[2]))) no("'hanging' but it isn't", g, i, t);
    }
  }
  // The same moves with the players swapped: how the coach talks about an opponent's move.
  g.me = x.moverAt(g, 0) === me ? x.moverAt(g, 1) : x.moverAt(g, 0);
  for (let i = 0; i < g.nply; i++) {
    const q = x.moverAt(g, i) === me && x.gradeAt(g, ev, i); if (!q || !["inacc", "mistake", "blunder", "miss", "great", "brilliant"].includes(q.cls)) continue;
    let o; try { o = x.explainMove(g, i, q, ev, a.r && a.r[i], a.p && a.p[i]); } catch (err) { no("threw " + err.message, g, i, ""); continue; }
    const t = (o.html + " " + o.brief).replace(/<[^>]+>/g, "");
    if (/\byou (takes|keeps|wins|has|gets|loses)\b/i.test(t)) no("bad grammar on an opponent's move", g, i, t);
    if (/\byour (move|chances)\b/i.test(t)) no("calls an opponent's move or chances yours", g, i, t);
  }
  delete ctx.S.analyses[e.id];
}
const k = Object.keys(bad);
console.log((k.length ? "FAIL " : "ok   ") + "the coach's words: " + n + " costly moves in " + games.length + " games");
for (const w of k) { console.log("       " + w + ": " + bad[w].length); bad[w].slice(0, 3).forEach(s => console.log("         " + s)); }
process.exit(k.length ? 1 : 0);
