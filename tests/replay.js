// The page's quick way of replaying a game (qbMove) has to give exactly what chess.js gives: the same position
// after every move, and the same move details. Checked on the stored games (every 7th; "all" checks each one).
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), ROOT = path.join(__dirname, "..");
const { Chess } = require(path.join(ROOT, "scripts/vendor/chess.js"));
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i + a.length); if (i < 0 || j < 0) throw new Error("index.html has no " + JSON.stringify(i < 0 ? a : b)); return html.slice(i, j); };
const ctx = { Chess }; vm.createContext(ctx);
vm.runInContext(cut("const SEE_VAL", "// Material won by capturing") + cut("/* ---------- PGN parsing", "function parseGame") + ";globalThis.x = { lexGame, qbStart, qbMove, qbFen, replay };", ctx);
const { lexGame, qbStart, qbMove, qbFen, replay } = ctx.x;

// Games typed in by hand: castling both ways, en passant, promotions with capture, a pinned second knight.
const extra = ["1. e4 d5 2. e5 f5 3. exf6 e.p. Kf7 4. fxg7 Kg6 5. gxh8=N+ Kg7 6. Nf3 Kxh8 7. Be2 e5 8. O-O e4 9. d4 exd3 10. Bxd3 Nf6 11. Re1 Nc6 12. Nc3 Bg4 13. Bg5 Qd7",
  "1. d4 Nf6 2. c4 e6 3. Nc3 Bb4 4. Nf3 O-O 5. Nd2 c5 6. e3 cxd4 7. exd4 d5 8. a3 Bxc3 9. bxc3 Nc6", "1. e4 e5 2. Nf3 Nc6 3. d4 exd4 4. Nxd4 Bb4+ 5. Nc3 Nf6 6. Ne2 O-O 7. Bg5 d5 8. Qd3 d4 9. O-O-O Bxc3 10. Nxc3 Qe7"].map(m => ({ id: m.slice(0, 20), pgn: '[White "a"]\n\n' + m.replace(" e.p.", "") }));
const all = JSON.parse(fs.readFileSync(path.join(ROOT, "data/games.json"), "utf8")).games, every = process.argv[2] === "all" ? 1 : 7;
let n = 0, plies = 0, bad = 0, slow = 0, tq = 0, tc = 0;
for (const e of extra.concat(all.filter((_, i) => i % every === 0))) {
  let g; try { g = lexGame(e.pgn); } catch (x) { continue; }
  if (g.headers.FEN) continue;
  n++;
  let t0 = process.hrtime.bigint(); const st = qbStart(), quick = [], qf = [qbFen(st)];
  for (const t of g.tokens) { const m = qbMove(st, t); if (!m) break; quick.push(m); qf.push(qbFen(st)); }
  tq += Number(process.hrtime.bigint() - t0);
  t0 = process.hrtime.bigint(); const c = new Chess(), moves = [], fens = [c.fen()];
  for (const t of g.tokens) { const m = c.move(t, { sloppy: true }); if (!m) break; moves.push({ san: m.san, from: m.from, to: m.to, promotion: m.promotion || "", color: m.color, captured: m.captured || "", flags: m.flags }); fens.push(c.fen()); }
  tc += Number(process.hrtime.bigint() - t0); plies += moves.length;
  if (quick.length < g.tokens.length) { slow++; if (moves.length === g.tokens.length) { bad++; console.log("quick stopped", e.id, quick.length, g.tokens[quick.length], qf[qf.length - 1]); } continue; }
  for (let i = 0; i < Math.max(moves.length, quick.length); i++) {
    const a = JSON.stringify(moves[i]), b = JSON.stringify(quick[i]);
    if (a !== b || fens[i + 1] !== qf[i + 1]) { if (++bad < 6) console.log("differs", e.id, i, a, b, fens[i + 1], qf[i + 1]); break; }
  }
  replay(g); if (g._fens[g._fens.length - 1] !== fens[fens.length - 1]) { bad++; console.log("replay() differs", e.id); }
}
console.log((bad ? "FAIL " : "ok   ") + "quick replay: " + n + " games, " + plies + " moves, " + bad + " differ, " + slow + " left to chess.js; " + Math.round(tq / 1e6) + " ms against " + Math.round(tc / 1e6) + " ms");
process.exit(bad ? 1 : 0);
