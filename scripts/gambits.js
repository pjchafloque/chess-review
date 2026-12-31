/* Builds data/gambits.json, what the Gambits page (phones, in Practice) teaches: five gambits, each from both sides.

     STOCKFISH=/path/to/stockfish node scripts/gambits.js        (needs data/lichess-sample.json and data/repertoire.json)

   Run by hand when a gambit, a move or a note changes. For each side it follows the replies people rated 1300-1800
   play most (Lichess rapid games, CC0, the sample the openings book uses) and keeps one move of yours per position:
   the one set here ("set"), else your openings book's, else what most people play if Stockfish 19 likes it as much
   as its first choice, else that. With few games in a position, Stockfish's own first moves stand in for people's.
   "must" lines are always in (the traps). The words are in scripts/gambit-notes.json, by the moves that lead there;
   the script stops if a move has no words. */
"use strict";
const fs = require("fs"), path = require("path"), { spawn } = require("child_process");
const ROOT = path.join(__dirname, ".."), read = f => JSON.parse(fs.readFileSync(path.join(ROOT, f)));
const { Chess } = require("./vendor/chess.js");
const DEPTH = 18, TOL = 35, CACHE = process.env.CACHE || "/tmp/gambit-evals.json";

const E = "d4 e5", A0 = "e4 c6 d4 d5 Nc3 dxe4 Nxe4", U = "e4 c6 Nf3 d5 d4 dxe4", Q = "d4 d5 c4 dxc4", AL = "d4 d5 c4 e5";
// by: who offers it. starts: where a line begins, per side ("play" = the gambit's side). replies: what the other side plays when hardly
// anyone has been there.
const GAMBITS = [
  { id: "englund", by: "b", starts: { play: [E], meet: [E] }, cards: { play: 13, meet: 13 },
    set: { play: { [E + " dxe5"]: "Nc6", [E + " dxe5 Nc6 Nf3"]: "Qe7", [E + " dxe5 Nc6 Nf3 Qe7 Bf4"]: "Qb4+", [E + " dxe5 Nc6 Nf3 Qe7 Bf4 Qb4+ Bd2"]: "Qxb2", [E + " dxe5 Nc6 Nf3 Qe7 Bg5"]: "f6" } },
    must: { play: [E + " dxe5 Nc6 Nf3 Qe7 Bf4 Qb4+ Bd2 Qxb2 Bc3 Bb4 Qd2 Bxc3 Qxc3"], meet: [] } },
  { id: "alien", by: "w", starts: { play: [A0 + " Bf5", A0 + " Nf6"], meet: [A0 + " Bf5 Ng5", A0 + " Nf6 Ng5"] }, cards: { play: 15, meet: 13 },
    set: { play: { [A0 + " Bf5"]: "Ng5", [A0 + " Nf6"]: "Ng5", [A0 + " Bf5 Ng5 h6"]: "Nxf7", [A0 + " Nf6 Ng5 h6"]: "Nxf7", [A0 + " Bf5 Ng5 h6 Nxf7 Kxf7"]: "Nf3", [A0 + " Nf6 Ng5 h6 Nxf7 Kxf7"]: "Nf3" },
      meet: { [A0 + " Nf6 Ng5"]: "h6", [A0 + " Bf5 Ng5 h6 Nxf7 Kxf7 Nf3 Nd7 Bc4+ e6 O-O"]: "Bd6" } },
    must: { play: [A0 + " Bf5 Ng5 h6 Nxf7 Kxf7 Nf3 Nd7 Bc4+ e6 O-O Bg4 h3 Bxf3 Qxf3+ Ngf6 Re1 Qe8"], meet: [A0 + " Bf5 Ng5 h6 Nxf7 Kxf7 Nf3 Nd7 Bc4+ e6 O-O"] } },
  { id: "ulysses", by: "w", starts: { play: [U], meet: [U + " Ng5", U + " Ne5"] }, cards: { play: 11, meet: 12 },
    set: { play: { [U]: "Ng5" } }, replies: { [U + " Ne5 Nd7"]: ["Bf4", "Nxd7", "Bc4"] }, must: { play: [], meet: [] } },
  { id: "queens", by: "w", starts: { play: [Q], meet: [Q] }, cards: { play: 13, meet: 13 },
    set: { play: { [Q + " e4 b5 a4 c6 axb5 cxb5"]: "Nc3" }, meet: { [Q + " e4"]: "e5", [Q + " e3 Nf6 Bxc4 e6 Nf3"]: "c5" } },
    must: { play: [Q + " e4 b5 a4 c6 axb5 cxb5 Nc3 a6 Nxb5 axb5 Rxa8"], meet: [] } },
  { id: "albin", by: "b", starts: { play: [AL], meet: [AL] }, cards: { play: 14, meet: 11 },
    set: { play: { [AL + " dxe5"]: "d4", [AL + " dxe5 d4 Nf3"]: "Nc6", [AL + " dxe5 d4 e3"]: "Bb4+", [AL + " dxe5 d4 e3 Bb4+ Bd2"]: "dxe3" } },
    must: { play: [AL + " dxe5 d4 e3 Bb4+ Bd2 dxe3 Bxb4 exf2+ Ke2 fxg1=N+"], meet: [] } },
];

const key = f => f.split(" ").slice(0, 3).join(" ");
const hash = s => { let a = 0x811c9dc5, b = 0x1b873593; for (let i = 0; i < s.length; i++) { a = Math.imul(a ^ s.charCodeAt(i), 0x01000193) >>> 0; b = Math.imul(b ^ s.charCodeAt(i), 0x5bd1e995) >>> 0; } return a.toString(36) + b.toString(36).slice(0, 3); };   // hashPos in index.html
const at = p => { const c = new Chess(); for (const m of p.split(" ")) if (!c.move(m)) throw new Error("not legal: " + p + " (" + m + ")"); return c; };

// What people play, by position (the sample is by move order).
function people() {
  const S = read("data/lichess-sample.json"), M = new Map();
  for (const [side, pre] of [["b", ["e4", "c6"]], ["w", ["d4"]]]) {
    const C = S[side].counts, c0 = new Chess(); pre.forEach(m => c0.move(m));
    const fens = new Map([["", c0.fen()]]);
    for (const k of Object.keys(C).filter(k => k.split(" ").length <= 18).sort((a, b) => a.split(" ").length - b.split(" ").length)) {
      const i = k.lastIndexOf(" "), from = fens.get(i < 0 ? "" : k.slice(0, i)); if (!from) continue;
      const c = new Chess(from), m = c.move(k.slice(i + 1), { sloppy: true }); if (!m) continue;
      fens.set(k, c.fen()); const e = M.get(key(from)) || {}; e[m.san] = (e[m.san] || 0) + C[k]; M.set(key(from), e);
    }
  }
  return { M, meta: S.meta };
}
function book() {
  const R = read("data/repertoire.json"), B = {};
  for (const s of ["b", "w"]) {
    const N = R[s].nodes, seen = new Set(), c0 = new Chess(); R[s].start.forEach(m => c0.move(m));
    (function walk(i, fen) {
      if (N[i] == null || seen.has(i)) return; seen.add(i);
      const n = N[i], go = (san, j) => { const c = new Chess(fen); if (j != null && c.move(san, { sloppy: true })) walk(j, c.fen()); };
      if (n.m) { B[s + key(fen)] = n.m; go(n.m, n.c); } else if (n.r) for (const r of n.r) go(r[0], r[3]);
    })(0, c0.fen());
  }
  return B;
}
let cache = {}; try { cache = JSON.parse(fs.readFileSync(CACHE)); } catch (e) {}
const sf = (() => {
  let p, done, lines, buf = "";
  const start = () => {
    p = spawn(process.env.STOCKFISH || "stockfish"); p.stdin.write("setoption name Threads value 2\nsetoption name Hash value 256\nsetoption name MultiPV value 5\n");
    p.stdout.on("data", d => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1);
      if (/ multipv /.test(l) && / pv /.test(l) && !/bound/.test(l)) lines[+l.match(/multipv (\d+)/)[1] - 1] = l; else if (l.startsWith("bestmove")) done(); } });
  };
  return { async lines(fen) {   // [[san, centipawns for the side to move, the line], ...], best first
    if (cache[fen]) return cache[fen];
    if (!p) start(); lines = []; p.stdin.write("position fen " + fen + "\ngo depth " + DEPTH + "\n"); await new Promise(r => { done = r; });
    cache[fen] = lines.map(l => { const s = l.match(/score (cp|mate) (-?\d+)/), c = new Chess(fen), pv = l.split(" pv ")[1].trim().split(" ").slice(0, 8).map(u => (c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || "q" }) || {}).san); return [pv[0], s[1] === "mate" ? Math.sign(+s[2]) * (10000 - Math.abs(+s[2])) : +s[2], pv.join(" ")]; });
    fs.writeFileSync(CACHE, JSON.stringify(cache)); return cache[fen];
  }, quit() { if (p) p.kill(); } };
})();

(async () => {
  const { M, meta } = people(), B = book(), notes = (() => { try { return read("scripts/gambit-notes.json"); } catch (e) { return {}; } })(), missing = [];
  const out = { v: 1, sample: { month: meta.month, minElo: meta.minElo, maxElo: meta.maxElo }, gambits: [], people: {} };
  const count = fen => { const e = M.get(key(fen)) || {}, l = Object.entries(e).sort((a, b) => b[1] - a[1]); return { l, n: l.reduce((s, x) => s + x[1], 0) }; };
  for (const g of GAMBITS) {
    const words = notes[g.id] || {}, G = { id: g.id, by: g.by, name: words.name, first: words.first, sides: {} };
    // Where a game is this gambit, for "you've met it n times" (positions, so the order of moves doesn't matter).
    G.at = (g.id === "alien" ? [A0 + " Bf5 Ng5 h6 Nxf7", A0 + " Nf6 Ng5 h6 Nxf7"] : g.id === "ulysses" ? [U + " Ng5", U + " Ne5"] : g.starts.play).map(p => at(p).fen().split(" ").slice(0, 2).join(" "));
    G.fen = at(words.after).fen();
    // Moves the gambit's side always plays against you, so a game doesn't leave the gambit straight away.
    G.force = Object.fromEntries({ alien: [[A0 + " Bf5 Ng5 h6", "Nxf7"], [A0 + " Nf6 Ng5 h6", "Nxf7"]], albin: [[AL + " dxe5", "d4"]] }[g.id]?.map(([p, m]) => [hash(key(at(p).fen())), m]) || []);
    for (const side of ["play", "meet"]) {
      const me = side === "play" ? g.by : g.by === "w" ? "b" : "w", set = (g.set || {})[side] || {}, must = (g.must[side] || []).map(x => x.split(" "));
      const isMust = p => must.some(m => p.split(" ").every((s, i) => m[i] === s));
      const cards = [], have = new Map(), Qu = g.starts[side].map((p, i) => ({ p, w: i ? .5 : 1, d: 0 }));
      // The next position to look at: the likeliest one (a must line first).
      while (Qu.length) {
        Qu.sort((a, b) => (isMust(b.p) - isMust(a.p)) || b.w - a.w);
        const q = Qu.shift(), c = at(q.p), fen = c.fen(); if (c.game_over() || (cards.length >= g.cards[side] && !isMust(q.p))) continue;
        if (c.turn() === me) {
          if (have.has(key(fen)) || q.d >= 9) continue;
          const L = await sf.lines(fen), best = L[0][1], sound = L.filter(x => best - x[1] <= TOL).map(x => x[0]), ppl = count(fen);
          const mv = set[q.p] || (must.map(m => isMust(q.p) && m.length > q.p.split(" ").length && m.slice(0, q.p.split(" ").length).join(" ") === q.p ? m[q.p.split(" ").length] : null).find(Boolean))
            || (sound.includes(B[me + key(fen)]) ? B[me + key(fen)] : null) || (ppl.l.filter(x => x[1] >= 5 && sound.includes(x[0])).map(x => x[0])[0]) || L[0][0];
          const mine = L.find(x => x[0] === mv), n = new Chess(fen); if (!n.move(mv)) throw new Error("not legal: " + q.p + " " + mv);
          const cp = mine ? mine[1] : -(await sf.lines(n.fen()))[0][1];
          const k = q.p, card = { k: hash(key(fen)), p: q.p, m: mv, e: (me === "w" ? 1 : -1) * cp, w: Math.round(q.w * 1000) / 1000 };
          const ok = sound.filter(s => s !== mv); if (ok.length && mine && best - mine[1] <= TOL) card.ok = ok;
          const nt = (notes[g.id] || {})[side] || {}; if (nt[k]) card.t = nt[k]; else missing.push([g.id, side, k, mv, (cp / 100).toFixed(1), (mine || L[0])[2], "best " + L[0][0] + " " + (best / 100).toFixed(1)]);
          have.set(key(fen), 1); cards.push(card); Qu.push({ p: q.p + " " + mv, w: q.w, d: q.d + 1 });
        } else {
          const ppl = count(fen); let r = ppl.l.filter(x => x[1] >= 4 && x[1] / ppl.n >= .07).map(x => [x[0], x[1] / ppl.n]);
          if (ppl.n < 12) { const L = await sf.lines(fen), near = L.filter(x => L[0][1] - x[1] <= 40).slice(0, 2).map((x, i) => [x[0], i ? .25 : .5]); r = r.map(x => [x[0], x[1] * .5]).concat(near.filter(x => !r.some(y => y[0] === x[0]))); }
          if ((g.replies || {})[q.p]) r = g.replies[q.p].map((s, i) => [s, i ? .3 : .4]);
          for (const m of must) if (isMust(q.p) && m.length > q.p.split(" ").length && m.slice(0, q.p.split(" ").length).join(" ") === q.p && !r.some(x => x[0] === m[q.p.split(" ").length])) r.push([m[q.p.split(" ").length], .05]);
          for (const [s, share] of r) Qu.push({ p: q.p + " " + s, w: q.w * share, d: q.d });
        }
      }
      // A line is the way to a last move of yours; the likeliest first.
      const lines = [];
      for (const x of cards) { const end = x.p + " " + x.m; if (!cards.some(y => y.p.startsWith(end + " "))) lines.push({ m: end, w: x.w }); }
      lines.sort((a, b) => b.w - a.w);
      const nt = (notes[g.id] || {})[side] || {};
      for (const l of lines) { const t = (nt.lines || {})[l.m]; if (t) l.t = t; else missing.push([g.id, side, "LINE", l.m, l.w.toFixed(3)]); }
      G.sides[side] = { me, plan: nt.plan, starts: g.starts[side], cards, lines };
      // What people play from here on, for the games against Stockfish: 5 games at least, the 6 commonest moves.
      const seen = new Set(), todo = g.starts[side].map(p => [at(p).fen(), 0]);
      while (todo.length) {
        const [fen, d] = todo.pop(), k = key(fen); if (seen.has(k) || d > 14) continue; seen.add(k);
        const ppl = count(fen); if (ppl.n < 5) continue;
        const l = ppl.l.filter(x => x[1] >= 2).slice(0, 6); if (l.length) out.people[hash(k)] = l;
        for (const [s] of l) { const c = new Chess(fen); if (c.move(s)) todo.push([c.fen(), d + 1]); }
      }
    }
    out.gambits.push(G);
  }
  sf.quit();
  if (process.argv.includes("--show")) for (const m of missing) console.log(m.join(" | "));
  if (missing.length) { console.error(missing.length + " moves or lines without words in scripts/gambit-notes.json"); if (!process.argv.includes("--force")) process.exit(1); }
  fs.writeFileSync(path.join(ROOT, "data/gambits.json"), JSON.stringify(out));
  console.log("cards", out.gambits.map(g => g.id + " " + g.sides.play.cards.length + "/" + g.sides.meet.cards.length).join(", "), "positions", Object.keys(out.people).length);
})();
