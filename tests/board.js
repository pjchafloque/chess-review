// Moving pieces: dragging with a mouse and with a finger (the page must not scroll), promotions, and playing on
// against Stockfish.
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
