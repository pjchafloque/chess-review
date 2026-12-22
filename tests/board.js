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
  await tab(page, "review"); await page.click("#bEnd"); await page.click("#bStart"); await drag("board", "b1a3"); await until(page, () => !document.getElementById("xpanel").hidden && /Na3/.test(document.getElementById("xpanel").textContent));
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

test("Play it out: Stockfish answers, Undo, Start again, Back to the game", async t => {
  const page = await open(site, "#insights"); await until(page, () => document.getElementById("engine").dataset.state === "ready", null, 40000);
  await page.locator("#insSlip [data-iplay]").first().click(); const ttl = () => page.locator("#insight .ttl").textContent();
  const mine = () => until(page, () => /Your move|You won|won it back|Draw|draw|mate/i.test(document.querySelector("#insight .ttl").textContent)); await mine();
  const place = () => page.evaluate(() => [...document.querySelectorAll("#board .sq")].map(s => s.dataset.sq + (s.querySelector(".pc:not(.fading)") ? s.querySelector(".pc:not(.fading)").className.replace(/pc|moving/g, "").trim() : "")).sort().join()), start = await place();
  const mv = await page.evaluate(() => {   // any legal move, from what the board shows
    const b = document.getElementById("board"), rows = [];
    for (let r = 8; r >= 1; r--) { let s = "", gap = 0; for (const f of "abcdefgh") { const pc = b.querySelector('[data-sq="' + f + r + '"] .pc'); if (!pc) { gap++; continue; } const k = pc.className.match(/\b([wb])([kqrbnp])\b/); if (gap) { s += gap; gap = 0; } s += k[1] === "w" ? k[2].toUpperCase() : k[2]; } rows.push(s + (gap || "")); }
    const m = new Chess(rows.join("/") + " " + b.dataset.turn + " - - 0 1").moves({ verbose: true }).find(m => !m.promotion); return m.from + m.to;
  });
  await play(page, "board", mv); await until(page, () => document.querySelectorAll('#insight [data-act="pundo"]').length === 1); await mine();
  t.ok(await place() !== start, "the position moved on"); await until(page, () => (document.querySelector("#insight .xmoves").textContent.match(/[a-h][1-8]|O-O/g) || []).length >= 2); t.ok(true, "Stockfish answered: " + await ttl());
  await page.locator('#insight [data-act="pundo"]').click(); await page.waitForTimeout(300); t.same(await place(), start, "Undo goes back to your move");
  await page.locator('#insight [data-act="back"]').click(); await page.waitForTimeout(200); t.same(await page.locator("#evalbar.off").count(), 0, "the eval bar is back");
  t.ok(!page.errors.length, "page errors: " + page.errors.join(" / ")); await page.close();
});

if (require.main === module) (async () => { site = await serve(); const bad = await run(process.argv[2]); site.close(); process.exit(bad ? 1 : 0); })();
