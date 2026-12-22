// One pass through the whole site, on an iPhone and on a laptop: every tab opens, the main thing in each tab
// works, nothing throws, and the page never gets wider than the screen.
"use strict";
const { serve, open, tab, still, sideways, cut, play, test, run } = require("./lib.js");
let site;
const until = (page, fn, arg, ms = 20000) => page.waitForFunction(fn, arg, { timeout: ms });

for (const device of ["iphone", "laptop"]) {
  const phone = device === "iphone";
  const check = async (t, page, where) => {
    const s = await sideways(page); t.ok(!s, where + ": " + s);
    t.ok(!page.errors.length, where + ": page errors: " + page.errors.join(" / ")); page.errors.length = 0;
  };

  test(device + ": Game review", async t => {
    const page = await open(site, "", { device });
    if (phone) { await check(t, page, "the list of games"); await page.click("#gNew"); await until(page, () => document.body.dataset.page === "game"); await still(page); }
    t.ok(await page.locator("#insight .ttl").textContent(), "the newest game opens on its summary");
    await check(t, page, "summary"); if (phone) t.same(await cut(page, "#cbTtl, #cbBrief, #pbTtl, #pbSub"), [], "the text fits: summary");
    if (phone) { await page.click("#pbBack"); await until(page, () => document.body.dataset.page === "review"); await still(page); }
    // A loss with a blunder in it: open it and go to the blunder.
    await page.locator('#games .game:has(.res.L)').first().click();
    await until(page, () => !document.body.classList.contains("sheet") && document.body.dataset.page !== "review" && document.querySelector("#insight .ttl")); await still(page);
    if (phone) await page.click("#cbStart"); else await page.click('#insight [data-act="start"]');
    const ply = () => page.evaluate(() => +(document.querySelector('#moves .mv[aria-current="true"]') || { dataset: { ply: 0 } }).dataset.ply);
    const at = await ply();
    await page.click("#bNext"); t.same(await ply(), at + 1, "Next move goes one move on");
    await page.click("#bPrev"); t.same(await ply(), at, "Previous move goes back");
    await check(t, page, "stepping through a game");
    const bad = page.locator("#keys .kchip").first();
    if (await bad.count()) {
      if (phone) { await page.click("#pbMore"); await page.waitForTimeout(400); await check(t, page, "game details"); }
      await bad.click(); if (phone) t.ok(await page.evaluate(() => !document.body.classList.contains("sheet-game")), "picking a moment closes the details");
      await until(page, () => /is (a|an) /.test(document.querySelector("#insight .ttl").textContent));
      await until(page, () => !document.querySelector("#insight .wait"));
      t.ok((await page.locator("#insight .say").textContent()).length > 10, "the coach says something about a key moment");
      await check(t, page, "a key moment");
    }
    await page.close();
  });

  test(device + ": try a move, play it out", async t => {
    const page = await open(site, "", { device });
    await until(page, () => document.getElementById("engine").dataset.state === "ready", null, 40000);
    if (phone) await tab(page, "game");
    await page.click("#bEnd"); await page.click("#bStart");
    await play(page, "board", "b1a3");   // from the starting position: nobody opens like this
    await until(page, () => !document.getElementById("xpanel").hidden && document.querySelectorAll("#xpanel .xline").length === 3);
    t.ok(true, "Stockfish's lines appear"); await check(t, page, "trying a move");
    if (phone) { await page.click("#cbStart"); t.ok(await page.evaluate(() => !window.__lp.X.on), "Back to the game leaves your own moves"); }
    await tab(page, phone ? "playout" : "insights");
    await page.locator("#insSlip [data-iplay]").first().click();
    await until(page, () => document.body.dataset.view === "review" && document.querySelector("#evalbar.off"));   // the eval bar is hidden while you play
    t.ok((await page.locator("#insight .ttl").textContent()).length > 3, "the card says what to do");
    await check(t, page, "Play it out"); await page.close();
  });

  test(device + ": Puzzles", async t => {
    const page = await open(site, "#puzzles", { device });
    const L = fn => page.evaluate("(" + fn + ")(window.__lp.L)");
    await until(page, () => window.__lp.L.pool); await check(t, page, "before Start");
    await page.click("#lGoBtn");
    await until(page, () => window.__lp.L.status === "solving" && !window.__lp.L.intro);
    if (phone) t.same(await cut(page, "#cbTtl, #cbBrief"), [], "the strip's text fits: a puzzle");
    await page.click("#tHint"); t.ok(await L(L => !!L.hint), "Hint points at a piece");
    for (let k = 0; k < 8 && !(await L(L => L.status === "solved")); k++) {
      await until(page, () => window.__lp.L.status === "solving"); await play(page, "tboard", await L(L => L.p.moves[L.step]));
      await until(page, () => window.__lp.L.status !== "replying");
    }
    t.same(await L(L => L.status), "solved", "the solution solves the puzzle"); await check(t, page, "solved");
    await page.click("#tNext"); await until(page, () => window.__lp.L.status === "solving" && !window.__lp.L.intro);
    await page.click("#tShow"); t.same(await L(L => L.status), "shown", "Show solution"); await page.waitForTimeout(200);
    await page.click("#tTry"); t.ok(await L(L => !!L.x), "Try moves opens"); await check(t, page, "Try moves"); await page.click("#lxDone");
    await page.locator('[data-lmode="60"]').click(); await page.click("#lGoBtn");
    await until(page, () => window.__lp.L.run && window.__lp.L.run.end);
    await check(t, page, "a timed run"); if (phone) t.same(await cut(page, "#cbTtl, #cbBrief"), [], "the strip's text fits: a timed run"); await page.click("#tNext"); t.ok(await L(L => L.run.stopped), "Stop ends the run");
    await page.click("#lGoBtn"); await until(page, () => window.__lp.L.run && window.__lp.L.run.end && window.__lp.L.status === "solving" && !window.__lp.L.intro);
    for (let k = 0; k < 8 && !(await L(L => L.run.solved)); k++) { await until(page, () => window.__lp.L.status === "solving" && !window.__lp.L.intro); await play(page, "tboard", await L(L => L.p.moves[L.step])); await page.waitForTimeout(350); }
    await page.evaluate(() => { window.__lp.L.run.end = Date.now() + 200; }); await until(page, () => window.__lp.L.run && window.__lp.L.run.over);
    t.same(await page.evaluate(() => window.__lp.store.get("lruns", []).map(x => [x.t, x.s, x.n])), [[60, 1, 1]], "the finished run is saved"); t.ok(/Play again/.test(await page.locator("#lGoBtn").textContent()), "Play again");
    t.ok(/1/.test(await page.locator("#lrecords").textContent()), "it's on the leaderboard"); await check(t, page, "the end of a run");
    await page.close();
  });

  test(device + ": Openings", async t => {
    const page = await open(site, "#openings", { device });
    const O = fn => page.evaluate("(" + fn + ")(window.__op)");
    await until(page, () => window.__op.BK.data && !document.getElementById("oNext").disabled); await check(t, page, "the tab"); if (phone) t.same(await cut(page, "#cbTtl"), [], "the strip's title fits: Openings");
    await page.click("#oNext");
    for (let k = 0; k < 3; k++) {
      await until(page, () => window.__op.O.status === "mine");
      const uci = await page.evaluate(() => { const { O, bookOf } = window.__op, m = new Chess(O.fen).move(bookOf(O.side).N[O.cur.i].m, { sloppy: true }); return m.from + m.to; });
      await play(page, "oboard", uci); await until(page, () => window.__op.O.status !== "mine");
      t.same(await O(o => o.O.status), "between", "book move " + (k + 1) + " is accepted");
    }
    await check(t, page, "a session");
    await page.click("#oNext");   // End session
    for (const side of ["b", "w"]) {
      if (phone) await tab(page, "punish");      // a page of its own there
      await page.locator('#oside [data-side="' + side + '"]').click();
      if (!phone) { await until(page, () => !document.querySelector('#omodes [data-mode="punish"]').disabled); await page.locator('#omodes [data-mode="punish"]').click(); }
      await until(page, () => window.__op.O.status === "solving");
      if (phone) t.same(await cut(page, "#cbTtl"), [], "the strip's title fits: Punish");
      for (let k = 0; k < 8 && (await O(o => o.O.status)) !== "done"; k++) {
        await until(page, () => ["solving", "done"].includes(window.__op.O.status));
        await play(page, "oboard", await O(o => o.O.pline[o.O.pstep])); await page.waitForTimeout(100);
        await until(page, () => ["solving", "done"].includes(window.__op.O.status));
      }
      t.same(await O(o => o.O.status), "done", "a Punish drill as " + side); await check(t, page, "Punish as " + side);
    }
    await page.close();
  });

  test(device + ": Insights", async t => {
    const page = await open(site, "#insights", { device });
    await until(page, () => document.querySelectorAll("#insTactics .hbar").length > 3);
    for (const id of ["insSlip", "insBlunders", "insOpenings", "insTactics"]) t.ok((await page.locator("#" + id).textContent()).length > 80, id + " has something in it");
    await check(t, page, "Insights");
    await page.locator("#insTactics [data-itac]").first().click(); await page.locator("#insTactics [data-igo]").first().click();
    await until(page, () => document.body.dataset.view === "review" && +document.querySelector('#moves .mv[aria-current="true"]').dataset.ply > 0);
    await check(t, page, "a tactic's example"); await page.close();
  });
}

test("phone: the list of games, filters, dark mode, the smallest iPhone", async t => {
  for (const device of ["iphone", "se"]) {
    const page = await open(site, "", { device, dark: true });
    const all = await page.locator("#games .game").count();
    await page.click("#filterBtn"); await page.locator('#filterDlg [data-k="res"] [data-v="W"]').click(); await page.locator('#filterDlg [data-k="opp"] [data-v="100"]').click();
    await page.click("#fdShow");
    const n = await page.locator("#games .game").count();
    t.ok(n > 0 && n < all, device + ": the filters leave some games (" + n + " of " + all + ")");
    t.same(await page.locator("#games .game .res:not(.W)").count(), 0, device + ": only wins"); t.ok(!(await page.locator("#gNew").isVisible()), device + ": no newest game while filtering");
    await page.click("#fclear"); t.same(await page.locator("#games .game").count(), all, device + ": Clear brings them all back");
    await page.evaluate(() => { document.getElementById("games").scrollTop = 1e6; }); await page.waitForTimeout(200);
    t.ok(await page.evaluate(() => { const r = [...document.querySelectorAll("#games .game")].pop().getBoundingClientRect(); return r.bottom <= document.getElementById("tabbar").getBoundingClientRect().top + 1; }), device + ": the last game ends above the tab bar");
    for (const v of ["puzzles", "openings", "punish", "playout", "practice", "insights", "game", "review"]) { await tab(page, v); const s = await sideways(page); t.ok(!s, device + " " + v + ": " + s); }
    t.ok(!page.errors.length, device + ": page errors: " + page.errors.join(" / ")); await page.close();
  }
});

test("phone: three tabs, pages over the whole screen, and the way back", async t => {
  const page = await open(site, "", { device: "iphone" }), at = p => until(page, p => document.body.dataset.page === p, p).then(() => still(page));
  const bar = () => page.locator("#tabbar").isVisible(), board = id => page.evaluate(id => document.getElementById(id).offsetWidth, id);
  t.same(await page.locator("#tabbar a").allTextContents(), ["Games", "Practice", "Insights"], "the tabs"); t.ok(await bar(), "Games has the tab bar");
  await page.click("#gNew .btn"); await at("game"); t.ok(!(await bar()), "a game hides it"); t.same(await board("board"), 393, "the board is as wide as the screen");
  t.ok(await page.evaluate(() => { const b = document.getElementById("cbStart").getBoundingClientRect(), s = document.getElementById("coachbar").getBoundingClientRect(); return s.bottom < b.top && b.bottom <= innerHeight; }), "the coach's line and the main button both show");
  for (let k = 0; k < 30 && (await page.locator("#cbStart").textContent()) !== "Done"; k++) { t.same(await page.locator("#cbStart").textContent(), "Next mistake", "the main button"); await page.click("#cbStart"); t.ok(/is a (mistake|miss|blunder)/.test(await page.locator("#cbTtl").textContent()), "it goes to a mistake"); }
  await page.click("#coachbar"); t.ok(await page.locator("#insight .say").isVisible(), "the line opens the full card"); await page.click("#insight .cpx");
  await page.click("#cbStart"); await at("review"); t.ok(await bar(), "Done goes back to the list");
  await page.locator("#tabbar a").nth(1).click(); await at("practice"); await until(page, () => /\d/.test(document.getElementById("prPlayout").textContent));
  const n = await page.evaluate(() => history.length);
  for (const [p, id] of [["puzzles", "tboard"], ["openings", "oboard"], ["punish", "oboard"], ["playout", null]]) {
    await page.click('.prow[href="#' + p + '"]'); await at(p); t.ok(!(await bar()), p + " hides the tab bar"); if (id) t.same(await board(id), 393, p + ": the board's width");
    if (p === "openings" || p === "punish") t.same(await page.evaluate(() => window.__op.O.mode), p === "punish" ? "punish" : "practice", p + ": the right kind of training");
    await page.click("#pbBack"); await at("practice");
  }
  await page.locator("#tabbar a").nth(2).click(); await at("insights"); t.ok((await page.evaluate(() => history.length)) <= n + 1, "tabs don't pile up in the history");
  await page.evaluate(() => scrollTo(0, 900)); const y = await page.evaluate(() => scrollY);
  await until(page, () => document.querySelectorAll("#insTactics .hbar").length > 3); await tab(page, "playout"); await page.goBack(); await at("insights"); t.same(await page.evaluate(() => scrollY), y, "Back keeps your place on the page");
  await page.evaluate(() => scrollTo(0, 0)); await page.click(".tabhead .gearbtn"); await page.waitForTimeout(400);
  const m = await page.locator("#bMusic2").getAttribute("aria-pressed"); await page.click("#bMusic2"); t.ok((await page.locator("#bMusic2").getAttribute("aria-pressed")) !== m, "the music switch in Settings"); await page.click("#bMusic2");
  await page.click("#top [data-shut]"); await page.waitForTimeout(400); t.ok(!(await page.locator("#username").isVisible()), "Done closes Settings");
  t.ok(!page.errors.length, "page errors: " + page.errors.join(" / ")); await page.close();
});

if (require.main === module) (async () => { site = await serve(); const bad = await run(process.argv[2]); site.close(); process.exit(bad ? 1 : 0); })();
