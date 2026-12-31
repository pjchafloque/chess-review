// Moving pieces: dragging with a mouse and with a finger (the page must not scroll), promotions, and playing on
// against Stockfish, premoves included.
"use strict";
const { serve, open, tab, play, test, run } = require("./lib.js");
let site;
const until = (page, fn, arg, ms = 25000) => page.waitForFunction(fn, arg, { timeout: ms });
const at = (page, el, sq) => page.evaluate(([el, sq]) => { const r = document.querySelector("#" + el + ' [data-sq="' + sq + '"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, [el, sq]);
// A puzzle of our own, so the test knows the answer: Black moves, then White promotes.
async function puzzle(page, p) {
  await until(page, () => window.__lp.L.pool); await page.evaluate(p => { window.__lp.L.pool = [p]; }, p);
  await page.click("#lGoBtn"); await until(page, id => window.__lp.L.p.id === id && window.__lp.L.status === "solving" && !window.__lp.L.intro, p.id);
}
const PROMO = { id: "t1", fen: "6k1/P7/8/8/8/8/8/K7 b - - 0 1", moves: ["g8h7", "a7a8q"], r: 1500, themes: [] };
const L = (page, fn) => page.evaluate("(" + fn + ")(window.__lp.L)");

test("laptop: drag a piece with the mouse", async t => {
  const page = await open(site, "#puzzles"); await puzzle(page, { id: "t2", fen: "6k1/5ppp/8/8/8/8/5PPP/3R2K1 b - - 0 1", moves: ["g8f8", "d1d8"], r: 1500, themes: ["mateIn1"] });
  const a = await at(page, "tboard", "d1"), b = await at(page, "tboard", "d8"), off = await at(page, "tboard", "e4");
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(off.x, off.y, { steps: 5 }); await page.mouse.up();
  t.same(await L(page, L => L.status), "solving", "dropping on a square it can't go to changes nothing");
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 8 }); await page.mouse.up();
  await until(page, () => window.__lp.L.status !== "solving"); t.same(await L(page, L => L.fen.split(" ")[0]), "3R1k2/5ppp/8/8/8/8/5PPP/6K1", "the rook went where it was dropped");
  t.ok(!page.errors.length, "page errors: " + page.errors.join(" / ")); await page.close();
});

test("the confetti goes away, even when a frame's time is from before it started", async t => {
  const page = await open(site, "#puzzles", { device: "iphone", before: p => p.addInitScript(() => { const r = requestAnimationFrame.bind(window); window.requestAnimationFrame = f => r(t => f(t - (window.LATE || 0))); }) });
  await puzzle(page, { id: "t4", fen: "6k1/5ppp/8/8/8/8/5PPP/3R2K1 b - - 0 1", moves: ["g8f8", "d1d8"], r: 1500, themes: ["mateIn1"] });
  await page.evaluate(() => { window.LATE = 120; }); await play(page, "tboard", "d1d8"); await page.waitForTimeout(100); t.same(await page.locator("canvas.confetti").count(), 1, "a solved puzzle gets confetti");
  await page.waitForTimeout(4000); t.same(await page.locator("canvas.confetti").count(), 0, "and it's gone after a few seconds");
  t.ok(!page.errors.length, "page errors: " + page.errors.join(" / ")); await page.close();
});

test("iPhone: drag with a finger on every board without scrolling the page", async t => {
  const page = await open(site, "#puzzles", { device: "iphone" }), cdp = await page.context().newCDPSession(page);
  const drag = async (el, uci) => {
    const a = await at(page, el, uci.slice(0, 2)), b = await at(page, el, uci.slice(2, 4)), y0 = await page.evaluate(() => scrollY), ev = (type, p) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: p ? [{ x: p.x, y: p.y }] : [] });
    await ev("touchStart", a); for (let k = 1; k <= 8; k++) { await ev("touchMove", { x: a.x + (b.x - a.x) * k / 8, y: a.y + (b.y - a.y) * k / 8 }); await page.waitForTimeout(12); } await ev("touchEnd");
    await page.waitForTimeout(80); t.same(await page.evaluate(() => scrollY), y0, el + ": the page stayed where it was");
  };
  await puzzle(page, { id: "t3", fen: "6k1/5ppp/8/8/8/8/5PPP/3R2K1 b - - 0 1", moves: ["g8f8", "d1a1", "f8g8", "a1a8"], r: 1500, themes: [] });
  await drag("tboard", "d1a1"); await until(page, () => window.__lp.L.step === 3); t.ok(true, "Puzzles");
  await tab(page, "openings"); await until(page, () => window.__op.BK.data && !document.getElementById("oNext").disabled); await page.click("#oNext"); await until(page, () => window.__op.O.status === "mine");
  await drag("oboard", await page.evaluate(() => { const { O, bookOf } = window.__op, m = new Chess(O.fen).move(bookOf(O.side).N[O.cur.i].m, { sloppy: true }); return m.from + m.to; }));
  t.same(await page.evaluate(() => window.__op.O.status), "between", "Openings takes the move");
  await tab(page, "game"); await page.click("#bEnd"); await page.click("#bStart"); await drag("board", "b1a3"); await until(page, () => !document.getElementById("xpanel").hidden && /Na3/.test(document.getElementById("xpanel").textContent));
  t.ok(!page.errors.length, "page errors: " + page.errors.join(" / ")); await page.close();
});

for (const device of ["laptop", "iphone"]) test(device + ": a pawn that reaches the last rank asks what it becomes", async t => {
  const page = await open(site, "#puzzles", { device }); await puzzle(page, PROMO);
  await play(page, "tboard", "a7a8"); t.same(await page.locator("#tboard .promo button").count(), 4, "four pieces to pick from");
  const box = await page.evaluate(() => { const b = document.getElementById("tboard").getBoundingClientRect(); return [...document.querySelectorAll("#tboard .promo button")].every(x => { const r = x.getBoundingClientRect(); return r.left >= b.left - 4 && r.right <= b.right + 4 && r.top >= b.top - 4 && r.bottom <= b.bottom + 4; }); }); t.ok(box, "all four are on the board");
  await page.keyboard.press("Escape"); t.same([await page.locator("#tboard .promo").count(), await L(page, L => L.fen)], [0, "8/P6k/8/8/8/8/8/K7 w - - 1 2"], "Escape takes the pawn back");
  await play(page, "tboard", "a7a8n"); await until(page, () => window.__lp.L.msg); t.ok(/a8=N/.test(await page.locator("#tprompt").textContent()), "a knight isn't the answer");
  await until(page, () => window.__lp.L.status === "solving"); await play(page, "tboard", "a7a8q"); await until(page, () => window.__lp.L.status === "solved");
  t.ok(!page.errors.length, "page errors: " + page.errors.join(" / ")); await page.close();
});

// A legal move for the side to play in Play it out, not a promotion.
const anyMove = page => page.evaluate(() => { const m = new Chess(window.__lp.X.fen).moves({ verbose: true }).find(m => !m.promotion); return m.from + m.to; });
const X = (page, fn) => page.evaluate("(" + fn + ")(window.__lp.X)");

for (const device of ["laptop", "iphone"]) test(device + ": Play it out with the clock", async t => {
  const phone = device === "iphone", page = await open(site, phone ? "#playout" : "#insights", { device }); await until(page, () => document.getElementById("engine").dataset.state === "ready", null, 40000);
  // A game he lost on time, where the clock version starts earlier than the other one.
  const id = await page.evaluate(() => { const { S, slipOf, timeLeft } = window.__lp; return [...document.querySelectorAll("#insSlip [data-iplay]")].map(b => b.dataset.iplay).find(id => { const g = S.games.find(g => g.id === id), sl = slipOf(g); return sl.cstart >= 0 && sl.cstart < sl.start && timeLeft(g, sl.cstart) > 10; }); });
  t.ok(id, "there's a game to try it on"); await page.locator('#insSlip [data-iplay="' + id + '"]').click(); await until(page, () => window.__lp.X.on);
  const g = await page.evaluate(id => { const { S, slipOf, timeLeft, X } = window.__lp, g = S.games.find(g => g.id === id), sl = slipOf(g); return { c: sl.cstart, s: sl.start, left: timeLeft(g, sl.cstart), ply: X.ply, clk: X.play.clk.left / 1000 }; }, id);
  t.same([g.ply, g.clk], [g.c, g.left], "it starts where he first got there, with the time he had"); t.ok(await page.locator("#pclock").isVisible(), "the clock shows"); t.same(await page.locator("#bNext").isVisible(), false, "the move buttons are gone");
  await page.waitForTimeout(700); t.same(await X(page, X => X.play.clk.left / 1000), g.left, "the first move is free");
  t.ok(await page.evaluate(() => { const c = document.getElementById("pclock").getBoundingClientRect(), b = document.getElementById("board").getBoundingClientRect(); return b.top >= 0 && c.bottom <= innerHeight; }), "the whole board and the clock are on the screen");
  const s = await require("./lib.js").sideways(page); t.ok(!s, s);
  await play(page, "board", await anyMove(page)); t.same(await X(page, X => X.play.clk.run), 0, "it doesn't run while Stockfish thinks");
  await until(page, () => window.__lp.X.play.clk.run || window.__lp.X.play.over); t.same(await page.locator('#insight [data-act="pundo"]').count(), 0, "no Undo with the clock on");
  if (!(await X(page, X => !!X.play.over))) {
    await page.waitForTimeout(600); const a = await page.locator("#pclock b").textContent(); await play(page, "board", await anyMove(page)); const left = await X(page, X => X.play.clk.left / 1000);
    t.ok(left < g.left - .5 && left > g.left - 6, "thinking takes time off (" + g.left + " to " + left + ", shown " + a + ")"); await until(page, () => window.__lp.X.play.clk.run || window.__lp.X.play.over);
    if (!(await X(page, X => !!X.play.over))) {
      await page.evaluate(() => { const c = window.__lp.X.play.clk; c.left = 900; c.run = Date.now(); }); await until(page, () => /Out of time/.test(document.querySelector("#insight .ttl").textContent));
      t.same(await X(page, X => [X.play.over.res, X.play.over.how]), ["lost", "time"], "running out loses"); t.same(await page.evaluate(id => { const r = window.__lp.store.get("slip", {})[id]; return [r.t, r.w || 0]; }, id), [1, 0], "it counts as a try");
      const f = await X(page, X => X.fen); await play(page, "board", await anyMove(page)); t.same(await X(page, X => X.fen), f, "no more moves after that");
    }
  }
  await page.evaluate(() => document.querySelector('#insight [data-act="prestart"]').click()); t.same(await X(page, X => [X.play.clk.left / 1000, X.hist.length]), [g.left, 0], "Start again gives the time back");
  await page.evaluate(() => document.querySelector('#insight [data-act="pclock"][data-on="0"]').click()); t.same(await X(page, X => [X.play.clk, X.ply]), [null, g.s], "Off starts from the last winning position"); t.ok(await page.locator("#bNext").isVisible(), "and the move buttons are back");
  await tab(page, "insights"); await tab(page, phone ? "game" : "review"); t.same(await page.evaluate(() => [document.body.classList.contains("playclk"), window.__lp.store.get("playClock")]), [false, false], "leaving ends it, and the choice is remembered");
  t.ok(!page.errors.length, "page errors: " + page.errors.join(" / ")); await page.close();
});

for (const device of ["laptop", "iphone"]) test(device + ": premoves in Play it out", async t => {
  const page = await open(site, device === "iphone" ? "#playout" : "#insights", { device }); await until(page, () => document.getElementById("engine").dataset.state === "ready", null, 40000);
  await page.locator("#insSlip [data-iplay]").first().click(); await until(page, () => window.__lp.X.on);
  await require("./lib.js").still(page); await page.waitForTimeout(400);
  // Our own positions, and a Stockfish that answers with the move we give it, when we say so.
  const setup = (fen, left = 5000) => page.evaluate(([fen, left]) => {
    const { X } = window.__lp, P = X.play, el = document.getElementById("board"); X.token++;
    window.__rx.engine.analyse = (f, d, o) => new Promise(r => { if (!o || o.lane !== "bg") window.reply = u => r({ best: u }); });   // not a review in the background
    Object.assign(X, { start: fen, fen, hist: [], idx: 0 }); Object.assign(P, { side: fen.split(" ")[1], over: null, thinking: false, pre: [], saved: true, clk: { from: 5, left, inc: 0, run: 0 } }); window.__rx.BOARD_API.board.clear();
  }, [fen, left]);
  const reply = async u => { await page.waitForTimeout(450); await page.evaluate(u => window.reply(u), u); await page.waitForTimeout(60); };
  const red = () => page.evaluate(() => [...document.querySelectorAll("#board .sq.prem")].map(s => s.dataset.sq).sort()), sans = () => X(page, X => X.hist.map(h => h.san)), left = () => X(page, X => X.play.clk.left);
  const tap = async sq => { const p = await at(page, "board", sq); await page.mouse.click(p.x, p.y); await page.waitForTimeout(30); };
  const KQ = "8/8/4k3/8/8/8/8/KQ6 w - - 0 1";

  await setup(KQ); await play(page, "board", "b1b5"); await play(page, "board", "a1b2"); t.same(await red(), ["a1", "b2"], "the premove shows in red");
  t.same([await sans(), await X(page, X => X.play.thinking)], [["Qb5"], true], "and waits for Stockfish"); t.ok(/Premove set/.test(await page.evaluate(() => document.body.textContent)), "the strip says so");
  await reply("e6f6"); t.same([await sans(), await red(), await left()], [["Qb5", "Kf6", "Kb2"], [], 4900], "it's played as soon as Stockfish moves, for 0.1 s");
  await tap("b2"); await reply("f6e6"); t.same(await X(page, X => X.hist.length), 4, "a piece picked up while Stockfish thinks isn't moved"); await tap("b3"); t.same((await sans()).pop(), "Kb3", "and can go on once it has moved");

  await setup(KQ); await play(page, "board", "b1b5"); await play(page, "board", "b5d5"); await tap("h1"); t.same(await red(), [], "a tap on the board cancels it"); await reply("e6f6"); t.same(await sans(), ["Qb5", "Kf6"], "nothing is played then");
  await setup("4k3/8/8/8/8/8/3r4/R3K3 w - - 0 1"); await play(page, "board", "a1a7"); await play(page, "board", "e1d2"); t.same(await red(), ["d2", "e1"], "a premove that takes"); await reply("d2d8"); t.same([await sans(), await red()], [["Ra7", "Rd8"], []], "one that isn't legal any more is dropped"); t.ok(await X(page, X => X.play.clk.run > 0), "and the clock runs");
  await setup("4k3/8/2p5/3p4/8/2N1P3/8/4K3 w - - 0 1"); await play(page, "board", "c3d5"); await tap("e3"); t.same(await X(page, () => document.querySelectorAll("#board .sq.tgt").length), 1, "a pawn shows only where it could go"); await tap("e4"); await reply("c6d5"); t.same(await sans(), ["Nxd5", "cxd5", "e4"], "a pawn");
  await setup("3rk3/8/8/3p4/8/2N5/8/3QK3 w - - 0 1"); await play(page, "board", "c3d5"); await play(page, "board", "d1d5"); t.same(await red(), ["d1", "d5"], "onto your own piece, to take back"); await reply("d8d5"); t.same(await sans(), ["Nxd5", "Rxd5", "Qxd5"], "it takes back");
  await setup("8/P7/8/4k3/8/8/8/K7 w - - 0 1"); await play(page, "board", "a1b1"); await play(page, "board", "a7a8"); t.same(await page.locator("#board .promo").count(), 0, "no question about the piece"); await reply("e5e4"); t.ok(/^a8=Q/.test((await sans()).pop()), "a pawn becomes a queen");
  await setup("k7/8/8/8/8/2q5/8/7K b - - 0 1"); await play(page, "board", "c3d3"); await play(page, "board", "a8b7"); await reply("h1g1"); t.same(await sans(), ["Qd3", "Kg1", "Kb7"], "as Black too");

  await setup(KQ); await play(page, "board", "b1b5"); const a = await at(page, "board", "a1"), b = await at(page, "board", "a2");
  if (device === "iphone") {
    const cdp = await page.context().newCDPSession(page), ev = (type, p) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: p ? [p] : [] }), y0 = await page.evaluate(() => scrollY);
    await ev("touchStart", a); for (let k = 1; k <= 6; k++) { await ev("touchMove", { x: a.x, y: a.y + (b.y - a.y) * k / 6 }); await page.waitForTimeout(12); } await ev("touchEnd"); await page.waitForTimeout(60); t.same(await page.evaluate(() => scrollY), y0, "the page stayed where it was");
  } else { await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 6 }); await page.mouse.up(); }
  t.same(await red(), ["a1", "a2"], "dragging sets one too"); await reply("e6f6"); t.same(await sans(), ["Qb5", "Kf6", "Ka2"], "and it's played");
  // Several in a row: the board shows them as played, and one goes each time Stockfish has moved.
  const on = sq => page.evaluate(sq => { const p = document.querySelector('#board [data-sq="' + sq + '"] .pc:not(.fading)'); return p ? p.className.replace(/pc|moving/g, "").trim() : ""; }, sq);
  await setup(KQ); await play(page, "board", "b1b5"); for (const m of ["a1b2", "b2c3", "b5h5"]) await play(page, "board", m);
  t.same([await red(), await on("c3"), await on("h5"), await on("a1")], [["a1", "b2", "b5", "c3", "h5"], "wk", "wq", ""], "three premoves, each from where the last one ended"); t.ok(/3 premoves set/.test(await page.evaluate(() => document.body.textContent)), "the strip counts them");
  await reply("e6f6"); t.same([await sans(), await red(), await on("h5")], [["Qb5", "Kf6", "Kb2"], ["b2", "b5", "c3", "h5"], "wq"], "the first is played, the others wait"); await reply("f6e6"); await play(page, "board", "c3d4"); await reply("e6f6");
  t.same([await sans(), await red()], [["Qb5", "Kf6", "Kb2", "Ke6", "Kc3", "Kf6", "Qh5"], ["c3", "d4"]], "one more can join the line"); await reply("f6g7"); t.same([(await sans()).pop(), await red(), await left()], ["Kd4", [], 4600], "all four are played, 0.1 s each");
  await setup("4k3/8/8/8/8/8/3r4/R3K3 w - - 0 1"); for (const m of ["a1a7", "e1d2", "d2d3"]) await play(page, "board", m); await tap("d3"); await reply("d2h2"); t.same([await sans(), await red(), await on("e1"), await X(page, X => X.play.pre.length)], [["Ra7", "Rh2"], [], "wk", 0], "when one isn't legal any more, the rest go too and the board is right again");
  t.same(await page.locator("#board .sq.sel").count(), 0, "with nothing picked up"); await play(page, "board", "a7b7"); t.same((await sans()).pop(), "Rb7", "and it's your move");
  await setup(KQ); for (const m of ["b1b5", "a1b2", "b2c3"]) await play(page, "board", m); await tap("c3"); await tap("h1"); t.same((await red()).length, 3, "a tap with a piece picked up only puts it down"); await tap("h1"); t.same([await red(), await on("a1")], [[], "wk"], "the next one cancels them all");
  await setup("4k3/8/8/8/8/8/P7/R3K2R w KQ - 0 1"); for (const m of ["a2a3", "a3a4", "e1g1", "f1f7"]) await play(page, "board", m); t.same([await on("g1"), await on("f7"), await on("h1")], ["wk", "wr", ""], "castling in a premove moves the rook too");
  await reply("e8d7"); await reply("d7d6"); await reply("d6d5"); t.same(await sans(), ["a3", "Kd7", "a4", "Kd6", "O-O", "Kd5", "Rf7"], "and it's played");
  await setup("7k/P7/8/8/8/8/8/K7 w - - 0 1"); for (const m of ["a1b1", "a7a8", "a8f3"]) await play(page, "board", m); t.same(await on("f3"), "wq", "a pawn that will be a queen moves like one"); await reply("h8g7"); await reply("g7g6"); t.same(await sans(), ["Kb1", "Kg7", "a8=Q", "Kg6", "Qf3"], "and does");

  await setup(KQ, 80); await play(page, "board", "b1b5"); await play(page, "board", "a1b2"); await reply("e6f6"); t.same(await X(page, X => [X.play.over.how, X.hist.length]), ["time", 2], "with under 0.1 s left the time runs out");
  await setup(KQ); await play(page, "board", "b1b5"); await play(page, "board", "a1b2"); await page.evaluate(() => document.querySelector('#insight [data-act="prestart"]').click()); t.same([await red(), await X(page, X => X.play.pre)], [[], []], "Start again clears it");
  t.ok(!page.errors.length, "page errors: " + page.errors.join(" / ")); await page.close();
});

test("Play it out: Stockfish answers, Undo, Start again, Back to the game", async t => {
  const page = await open(site, "#insights", { storage: { "gr.playClock": false } }); await until(page, () => document.getElementById("engine").dataset.state === "ready", null, 40000);
  await page.locator("#insSlip [data-iplay]").first().click(); const ttl = () => page.locator("#insight .ttl").textContent();
  const mine = () => until(page, () => /Your move|You won|won it back|Draw|draw|mate/i.test(document.querySelector("#insight .ttl").textContent)); await mine();
  const place = () => page.evaluate(() => [...document.querySelectorAll("#board .sq")].map(s => s.dataset.sq + (s.querySelector(".pc:not(.fading)") ? s.querySelector(".pc:not(.fading)").className.replace(/pc|moving/g, "").trim() : "")).sort().join()), start = await place();
  const mv = await anyMove(page);
  await play(page, "board", mv); await until(page, () => document.querySelectorAll('#insight [data-act="pundo"]').length === 1); await mine();
  t.ok(await place() !== start, "the position moved on"); await until(page, () => (document.querySelector("#insight .xmoves").textContent.match(/[a-h][1-8]|O-O/g) || []).length >= 2); t.ok(true, "Stockfish answered: " + await ttl());
  await page.locator('#insight [data-act="pundo"]').click(); await page.waitForTimeout(300); t.same(await place(), start, "Undo goes back to your move");
  await page.locator('#insight [data-act="back"]').click(); await page.waitForTimeout(200); t.same(await page.locator("#evalbar.off").count(), 0, "the eval bar is back");
  t.ok(!page.errors.length, "page errors: " + page.errors.join(" / ")); await page.close();
});

if (require.main === module) (async () => { site = await serve(); const bad = await run(process.argv[2]); site.close(); process.exit(bad ? 1 : 0); })();
