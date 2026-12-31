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
    await page.locator('[data-iside="b"]').click(); if (await page.locator('[data-imore="open"]').count()) await page.click('[data-imore="open"]');
    const names = await page.locator("#insOpenings .oname").allTextContents(); t.same(names.filter(n => /Defence/.test(n)), [], "one spelling of Defense, so an opening has one row");
    // "+10.0 after …" was the bar's limit, not the score: next to it the end of the game could say +13.8.
    t.same(await page.evaluate(() => { const { S, slipOf } = window.__lp; return S.games.map(g => [g, slipOf(g)]).filter(([g, sl]) => { const e = sl && S.analyses[g.id].evals[sl.peakPly]; return e && e.mate == null && sl.peakTxt !== "+" + (Math.abs(e.cp) / 100).toFixed(1); }).length; }), 0, "a win that slipped shows Stockfish's own score");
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
    for (const v of ["puzzles", "blind", "openings", "punish", "playout", "practice", "insights", "game", "review"]) { await tab(page, v); const s = await sideways(page); t.ok(!s, device + " " + v + ": " + s); }
    t.ok(!page.errors.length, device + ": page errors: " + page.errors.join(" / ")); await page.close();
  }
});

test("phone: Play it out with no slipped wins says so", async t => {
  const page = await open(site, "", { device: "iphone" }); await page.evaluate(() => { const { S } = window.__lp; S.games = S.games.filter(g => g.res === "W"); });
  await tab(page, "playout"); await page.waitForTimeout(300); t.ok(/No lost or drawn games/.test(await page.locator("#insSlip").innerText()), "the card isn't blank: " + await page.locator("#insSlip").innerText()); await page.close();
});

test("laptop: Enter on a move of your own line goes to it", async t => {
  const page = await open(site, "", {}); for (const m of ["e2e4", "e7e5"]) { await play(page, "board", m); await page.waitForTimeout(600); }
  await page.locator("#xpanel [data-xi]").first().focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(1500);
  t.same(await page.locator("#xpanel .xm.cur").innerText(), "e4", "the move it went to"); t.ok(await page.evaluate(() => document.activeElement.matches(".xm.cur")), "the keyboard stays on it"); await page.close();
});

test("phone: with no games yet, the texts name the phone's tabs", async t => {
  const page = await open(site, "", { device: "iphone", nowait: true, before: p => p.route("**/data/**", r => r.abort()) }); await page.waitForFunction(() => document.querySelector("#games .game")); await page.waitForTimeout(500);
  await tab(page, "insights"); await tab(page, "game"); const txt = await page.evaluate(() => document.getElementById("viewInsights").textContent + document.getElementById("gdHead").textContent);
  t.ok(/Games tab first/.test(txt) && /from the Games tab/.test(txt), "Games is named"); t.ok(!/Game review tab|on the left/.test(txt), "nothing from the laptop's layout"); await page.close();
});

test("phone: Punish opened directly doesn't say there are no drills while the games load", async t => {
  const page = await open(site, "#punish", { device: "iphone", before: p => p.addInitScript(() => { window.__said = []; setInterval(() => { const a = document.querySelector("#oprompt .ask"); if (a && !__said.includes(a.textContent)) __said.push(a.textContent); }, 10); }) });
  await until(page, () => window.__op.O.pz && window.__op.O.status === "solving"); const said = await page.evaluate(() => __said);
  t.ok(!said.includes("No drills yet.") && said.includes("Loading your games…"), "what it said: " + said.join(" / ")); t.ok(await page.locator("#oNext").isEnabled(), "Next drill"); await page.close();
});

test("phone: Punish, Show solution right after a wrong move", async t => {
  const page = await open(site, "#punish", { device: "iphone" }), O = f => page.evaluate("(" + f + ")(window.__op.O)"); await until(page, () => window.__op.O.status === "solving");
  const slip = () => page.evaluate(() => { const { O } = window.__op, x = O.pz.games.find(x => !x.kept), m = new Chess(O.fen).move(x.played, { sloppy: true }); return m.from + m.to; });
  const best = await O(O => O.pline[0]), after = await page.evaluate(() => { const { O } = window.__op, c = new Chess(O.fen); for (const u of O.pline) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); return c.fen(); });
  await play(page, "oboard", await slip()); t.same(await O(O => O.status), "wrong", "the wrong move is on the board"); await page.click("#oShow"); await until(page, () => window.__op.O.status === "done"); await page.waitForTimeout(1000);
  t.same(await O(O => [O.status, O.fen]), ["done", after], "the solution (" + best + ") is played and stays"); t.same(page.errors, [], "page errors"); await page.close();
});

test("phone: the red ring of a wrong move doesn't stay on the next drill", async t => {
  const page = await open(site, "#punish", { device: "iphone" }), O = f => page.evaluate("(" + f + ")(window.__op.O)"); await until(page, () => window.__op.O.status === "solving");
  const slip = () => page.evaluate(() => { const { O } = window.__op, x = O.pz.games.find(x => !x.kept), m = new Chess(O.fen).move(x.played, { sloppy: true }); return m.from + m.to; });
  await play(page, "oboard", await slip()); await page.click("#oNext"); await until(page, () => window.__op.O.status === "solving"); await page.waitForTimeout(300);
  t.ok(!(await page.locator("#oboard").getAttribute("class")).includes("flash-bad"), "no ring"); await page.close();
});

test("phone: Openings says when a missed move really comes back", async t => {
  const page = await open(site, "#openings", { device: "iphone" }); await until(page, () => window.__op.BK.data && document.querySelector("#ocov .ovar-head"));
  for (const [card, says] of [[[3.7, 5, 4, 0, 1, 0], /again tomorrow\./], [[90, 5, 90, 0, 5, 0], /again in \d+ days\./]]) {      // one right answer so far, and five
    await page.evaluate(card => { const { bookOf, ocards } = window.__op, bk = bookOf("b"), i = bk.cards[0], now = Date.now(); card[2] = now - card[2] * 864e5; card[3] = now; ocards.set({ [bk.N[i].k]: card }); const b = document.createElement("button"); b.dataset.card = i; document.getElementById("ocov").append(b); b.click(); }, card);
    await until(page, () => window.__op.O.status === "mine"); await page.click("#oHint"); await play(page, "oboard", await page.evaluate(() => { const { O } = window.__op; return O.arrow.from + O.arrow.to; })); await page.waitForTimeout(100);
    const [said, days] = await page.evaluate(() => { const { O, bookOf, ocards } = window.__op, c = ocards.get()[bookOf("b").N[bookOf("b").cards[0]].k]; return [O.msg.html, Math.round((c[3] - c[2]) / 864e5)]; });
    t.ok(says.test(said) && (days === 1 || said.includes("in " + days + " days")), said + " (" + days + " days)"); await page.click("#oNext");
  }
  await page.close();
});

test("phone: Punish doesn't say the advantage is gone when he was still better", async t => {
  const page = await open(site, "#punish", { device: "iphone" }); await until(page, () => window.__op.O.status === "solving");
  const bad = await page.evaluate(() => { const { O, punishStart } = window.__op, { S } = window.__kp, s = O.side === "w" ? 1 : -1, out = [], seen = new Set();
    for (const d of O.pzc[O.side].filter(d => d.missed)) { punishStart(d.id); const left = d.games.filter(x => !x.kept).map(x => { const e = S.analyses[x.g.id].evals[x.j + 1]; return !!e && s * e.num >= 0.8; });
      const want = left.every(Boolean) ? "and part of the advantage" : left.some(Boolean) ? "and part or all of the advantage" : "and the advantage"; seen.add(want); if (!document.querySelector("#oprompt .onote").textContent.includes(want + " slipped away.")) out.push(d.id); }
    return [out.slice(0, 3), seen.size > 1]; });
  t.same(bad, [[], true], "every drill he missed"); await page.close();
});

test("phone: VoiceOver gets the line under the board, not just \"Coach\"", async t => {
  const page = await open(site, "", { device: "iphone" }); await tab(page, "game"); await page.click("#cbStart"); await page.waitForTimeout(500);
  const title = (await page.locator("#cbTtl").textContent()).trim(); t.ok(title && await page.getByRole("button", { name: title }).count() === 1, "a button that reads " + title); await page.close();
});

test("phone: the line under the board keeps a space between two sentences", async t => {
  const page = await open(site, "#openings", { device: "iphone" }); await until(page, () => window.__op.BK.data && document.querySelector("#ocov .ovar-head"));
  const i = await page.evaluate(() => { const bk = __op.bookOf("b"); return bk.cards.find(i => bk.N[i].note && bk.N[i].u); });      // a move with an idea and a second paragraph
  await page.evaluate(i => { const b = document.createElement("button"); b.dataset.card = i; document.getElementById("ocov").append(b); b.click(); }, i); await until(page, () => window.__op.O.status === "mine");
  const said = await page.locator("#coachbar").textContent(); t.ok(/\. You usually play/.test(said), said); await page.close();
});

// The website's deeper line can start with another move than its scores do. The arrow, the coach, Best line, Retry and
// Blunder check have to name the same one.
test("the better move is the same one everywhere", async t => {
  const page = await open(site, "", { device: "laptop" });
  const q = await page.evaluate(() => { const { S } = window.__rx; for (const g of S.games) { const a = S.analyses[g.id]; if (g.example || !g.me || !a || !a.pv) continue;
    for (const i of Object.keys(a.pv).map(Number)) { const pv = a.pv[i], e = a.evals[i], m = g.moves[i], u = m.from + m.to + (m.promotion || ""); if (pv && pv[0] && e && e.best && pv[0] !== e.best && pv[0] !== u && !pv[0][4] && Math.abs(e.num) < 5) return { id: g.id, i, line: pv[0], best: e.best, san: new Chess(g.fens[i]).move({ from: pv[0].slice(0, 2), to: pv[0].slice(2, 4) }).san }; } } return null; });
  if (!t.ok(q, "a game where the two differ")) return page.close();
  await page.evaluate(q => { const { S, go } = window.__rx; document.querySelector('#games .game[data-id="' + q.id + '"]').click(); go(q.i + 1); }, q);
  await until(page, () => document.querySelector("#insight .say") && !document.querySelector("#insight .wait"));
  t.ok((await page.locator("#insight .say").textContent()).includes(q.san), "the coach names " + q.san);
  t.same(await page.evaluate(() => { const l = document.querySelector("#board .arrows line"), b = document.getElementById("board"), n = v => Math.floor(+l.getAttribute(v) / (l.ownerSVGElement.viewBox.baseVal.width / 8)), flip = b.querySelector(".sq").dataset.sq === "h1", x = n("x1"), y = n("y1"); return "abcdefgh"[flip ? 7 - x : x] + (flip ? y + 1 : 8 - y); }), q.line.slice(0, 2), "the arrow starts where that move does");
  await page.click('#insight [data-act="line"]'); await until(page, () => window.__rx.X.hist.length); t.same(await page.evaluate(() => window.__rx.X.hist[0].san), q.san, "Best line starts with it");
  await page.evaluate(q => window.__rx.go(q.i + 1), q); await page.click('#insight [data-act="retry"]'); await page.click('[data-act="hint"]');
  t.ok((await page.evaluate(() => window.__rx.X.retry.hint)) === q.line.slice(0, 2), "Retry's hint is that piece");
  await page.click('[data-act="answer"]'); t.ok((await page.evaluate(() => window.__rx.X.retry.msg.html)).startsWith("The answer: <b>" + q.san + "</b>"), "Retry's answer is that move");
  await until(page, () => window.__rx.X.hist.length); t.same(await page.evaluate(() => window.__rx.X.hist[0].san), q.san, "and it plays it"); t.same(page.errors, [], "page errors"); await page.close();
});

test("Puzzles in a narrower window: nothing is wider than the page", async t => {
  const page = await open(site, "#puzzles", { device: "laptop" }); await until(page, () => window.__lp.L.pool);
  for (const w of [700, 768, 899, 900, 1024, 1120, 1122, 1280]) {
    await page.setViewportSize({ width: w, height: 830 }); await page.waitForTimeout(80); const s = await sideways(page); t.ok(!s, w + ": " + s);
    t.ok(await page.evaluate(() => { const r = document.getElementById("lpanel").getBoundingClientRect().right; return [...document.querySelectorAll(".llevels button")].every(b => b.getBoundingClientRect().right < r); }), w + ": the levels fit in their card");
  }
  await page.close();
});

test("phone: Puzzles, changing level on a slow or dropped connection", async t => {
  const page = await open(site, "#puzzles", { device: "iphone" }); await until(page, () => window.__lp.L.pool);
  let drop = false; await page.route("**/data/lichess/p*.json", async r => { const d = drop; await new Promise(ok => setTimeout(ok, 700)); return d ? r.abort() : r.continue(); });
  const got = () => page.evaluate(() => { const { L, lCc } = window.__lp; return [L.lo, document.getElementById("lGoBtn").textContent, (L.pool || []).length > 500 && L.pool.every(p => lCc(p.r) >= 1200 && lCc(p.r) < 1600)]; });
  for (const what of ["before the other one has loaded", "after the other one failed"]) {   // Medium, another level, and Medium again
    drop = /failed/.test(what); await page.click(drop ? '[data-llevel="4"]' : '[data-llevel="3"]');
    if (drop) await until(page, () => window.__lp.L.status === "error");
    await page.click('[data-llevel="2"]'); await page.waitForTimeout(1500);
    t.same(await got(), [1200, "Start", true], "back to Medium " + what);
  }
  drop = false;   // "Mate in N" is the number of moves you really play (Lichess's mateIn5 means five or more).
  t.same(await page.evaluate(async () => { const { lStart } = window.__lp, bad = [], d = await (await fetch("data/lichess/p2300.json")).json();
    for (const x of d.p) if (/mateIn5/.test(x[4])) { const p = { id: x[0], fen: x[1], moves: x[2].split(" "), r: x[3], themes: x[4].split(" ") }; lStart(p); if (p.mateIn !== p.moves.length / 2) bad.push(p.id + " " + p.mateIn); } return bad; }), [], "the number of moves in Mate in N");
  await page.close();
});

test("phone: Blind tactics", async t => {
  const page = await open(site, "#practice", { device: "iphone" }), at = p => until(page, p => document.body.dataset.page === p, p).then(() => still(page));
  const L = (fn, arg) => page.evaluate("(" + fn + ")(window.__lp.L, window.__lp.BT, " + JSON.stringify(arg) + ")"), fine = async where => { t.ok(!(await sideways(page)), where + ": wider than the screen"); t.same(page.errors, [], where + ": page errors"); };
  const shown = () => page.evaluate(() => { const o = {}; for (const s of document.querySelectorAll("#tboard > .sq")) { const p = s.querySelector(".pc:not(.fading)"); if (p) o[s.dataset.sq] = p.className.replace(/pc|moving/g, "").trim(); } return JSON.stringify(o); });
  const start = async () => { await page.click("#lGoBtn"); await until(page, () => window.__lp.L.status === "solving" && !window.__lp.L.armed); };
  const solve = async () => { for (let k = 0; k < 8 && (await L(L => L.status)) !== "solved"; k++) { await until(page, () => window.__lp.L.status === "solving"); await play(page, "tboard", await L(L => L.p.moves[L.step])); await until(page, () => window.__lp.L.status !== "replying"); } };
  // Puzzles is left on a timed run's setting: Blind tactics has no clock, and Puzzles gets its setting back.
  await page.evaluate(() => { window.__lp.L.mode = 60; });
  t.ok(/^Rated \d+–\d+ · 2 moves hidden$/.test(await page.locator("#prBlind").textContent()), "the card says the rating and how much is hidden");
  await page.click('.prow[href="#blind"]'); await at("blind"); await until(page, () => window.__lp.L.pool); await fine("before Start");
  t.ok(await page.evaluate(() => { const { L, BT, S } = window.__lp, me = g => +(g.me === "w" ? g.whiteElo : g.blackElo), g = S.games.filter(g => g.me && g.tclass === "rapid").sort((a, b) => a.sortKey < b.sortKey ? 1 : -1)[0]; return Math.abs(BT.rate - me(g)) <= 5 && L.pool.length > 500; }), "the level follows his newest rapid rating, with plenty of puzzles");
  // Only the newest games are in yet and none is rapid: the rating stays, it doesn't drop to his blitz one.
  t.same(await page.evaluate(() => { const { S, BT, L, bRange } = window.__lp, was = BT.rate, all = S.games; S.games = all.filter(g => g.tclass !== "rapid").slice(0, 120); S.full = false; bRange(); const now = BT.rate; S.games = all; S.full = true; bRange(); return now === was; }), true, "the level holds while the older games load");
  // 1,000 picks: never above his rating or more than 200 under it, and about 100 under while there are new ones
  t.ok(await page.evaluate(() => { const { L, BT, bPick, lCc } = window.__lp; for (let i = 0; i < 1000; i++) { const c = lCc(bPick().r); if (c < BT.rate - 151 || c > BT.rate - 49) return false; } return L.pool.every(p => lCc(p.r) >= BT.rate - 201 && lCc(p.r) <= BT.rate + 1); }), "100 under his rating, 200 at most");
  await start(); await page.waitForTimeout(300); const before = await shown();
  t.ok(await L(L => L.p.line.length === L.p.all.length && L.bi === L.p.at - 2 && L.fen === L.p.fen1), "the board is two moves behind");
  t.ok(await L(L => new Chess(L.p.line[L.bi - 1].fen).fen() === L.p.line[L.bi - 1].fen && L.p.line[L.bi - 1].fen.split(" ")[0] !== L.fen.split(" ")[0]), "and doesn't show the real position");
  t.same(await cut(page, "#cbTtl, #cbBrief"), [], "the strip's text fits"); t.ok(/hidden|Play these/.test(await page.locator("#ltop").textContent()), "the hidden moves are above the board"); await fine("solving");
  const bad = await L(L => { const c = new Chess(L.fen); return c.moves({ verbose: true }).map(m => m.from + m.to + (m.promotion || "")).find(u => { const d = new Chess(L.fen); d.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); return u !== L.p.moves[L.step] && !d.in_checkmate() && !u[4]; }); });
  await play(page, "tboard", bad); t.same(await L(L => L.tries), 1, "a wrong move counts"); await until(page, () => window.__lp.L.status === "solving"); t.same(await shown(), before, "the board stays behind after a wrong move");
  await solve(); t.same(await L(L => L.status), "solved", "the solution solves it"); await until(page, () => window.__lp.L.bi == null); await page.waitForTimeout(400);
  t.ok(await L(L => document.querySelectorAll("#tboard > .sq .pc:not(.fading)").length === L.fen.split(" ")[0].replace(/[\d/]/g, "").length), "then the board shows the final position"); await fine("solved");
  // A tap on a piece that isn't where the board shows it: it says whether it moved or was taken.
  for (const [all, says] of [["g3e4 d5e4 e1g1", /isn’t on <b>g3<\/b> anymore. It was taken/], ["g3f5 d5d4 e1g1", /Tap the square where the piece is now/]]) {
    await page.evaluate(all => window.__lp.lStart({ id: "tap", fen0: "4k3/8/8/3p4/8/4P1N1/8/4K2R w K - 0 1", all: all.split(" "), at: 2, r: 1500, themes: [] }), all);
    await page.waitForTimeout(300); await page.click('#tboard > [data-sq="g3"]'); t.ok(says.test(await L(L => L.msg && L.msg.html)), "a tap on g3 after " + all);
  }
  // a puzzle of two moves or more: the board doesn't move in between
  await page.evaluate(() => { const { L, lStart } = window.__lp; lStart(L.pool.find(p => p.all.length - p.at >= 3)); }); await page.waitForTimeout(300);
  const long = await shown(); await play(page, "tboard", await L(L => L.p.moves[1])); await until(page, () => window.__lp.L.status === "solving"); t.same([await L(L => L.step), await shown()], [3, long], "a longer puzzle goes on with the board where it was");
  await page.click("#tHint"); t.ok((await shown()) !== long, "Reveal plays a hidden move"); for (let k = 0; k < 12 && !(await page.locator("#tHint").isDisabled()); k++) await page.click("#tHint");
  t.ok(await L(L => L.p.line[L.bi - 1].fen === L.fen && L.hinted), "Reveal ends at the real position");
  await page.click("#tShow"); await until(page, () => window.__lp.L.bi == null); t.same(await L(L => [L.status, L.fen === L.p.line[L.p.line.length - 1].fen]), ["shown", true], "Solution plays the line to its end");
  await page.click("#tTry"); t.ok(await L(L => !!L.x), "Try moves opens afterwards"); await fine("Try moves"); await page.click("#lxDone");
  for (const n of [8, 1]) {
    await page.click('[data-bhide="' + n + '"]'); await start(); await page.waitForTimeout(250); t.same(await L(L => L.p.at - L.bi), n, n + " hidden"); await fine(n + " hidden");
    t.ok(await page.evaluate(() => { const a = document.querySelector(".ltmoves").getBoundingClientRect(), b = document.getElementById("tboard").getBoundingClientRect(), h = document.querySelector(".pagebar, #pbBack").getBoundingClientRect(); return a.bottom <= b.top + 1 && a.top >= h.bottom - 12; }), n + " hidden: the moves fit above the board");
  }
  t.same(await page.evaluate(() => [window.__lp.store.get("bhist", []).length, window.__lp.store.get("lhist", []).length]), [2, 0], "results are kept apart from Puzzles");
  await page.click("#pbBack"); await at("practice"); t.ok(/1 move hidden/.test(await page.locator("#prBlind").textContent()), "the card follows the setting"); t.same(await L(L => [L.mode, !!L.blind]), [60, false], "Puzzles has its own setting back");
  await page.click('.prow[href="#puzzles"]'); await at("puzzles"); await until(page, () => window.__lp.L.pool); t.ok(await page.locator("#lrecords").isVisible() && await page.locator("[data-llevel]").count() === 5, "Puzzles is as it was"); await fine("Puzzles after it");
  await page.close();
});

test("phone: Blunder check", async t => {
  const page = await open(site, "#practice", { device: "iphone" }), at = p => until(page, p => document.body.dataset.page === p, p).then(() => still(page));
  const K = (fn, arg) => page.evaluate("(" + fn + ")(window.__kp.K, " + JSON.stringify(arg) + ")"), fine = async where => { t.ok(!(await sideways(page)), where + ": wider than the screen"); t.same(page.errors, [], where + ": page errors"); };
  const prog = () => page.evaluate(() => window.__kp.store.get("kprog", {})), pick = k => page.click('[data-k="' + k + '"]');
  await until(page, () => /\d from your games/.test(document.getElementById("prBlunders").textContent)); await page.click('.prow[href="#blunders"]'); await at("blunders"); await until(page, () => window.__kp.K.q); await fine("first question");
  // Every question it could ask from his newest games: two legal moves, and his own is the bad one.
  t.same(await page.evaluate(() => { const out = [], { kPool, S } = window.__kp; for (const p of kPool().slice(0, 300)) { const e = S.analyses[p.g.id].evals, m = p.g.moves[p.i], s = p.g.me === "w" ? 1 : -1, c = new Chess(p.g.fens[p.i]), b = e[p.i].best;
    if (m.color !== p.g.me || s * (e[p.i].num - e[p.i + 1].num) <= 0 || !c.move({ from: b.slice(0, 2), to: b.slice(2, 4), promotion: b[4] })) out.push(p.id); } return out; }), [], "his move is worse and the safe one is legal");
  // The coach explains the move that's offered as the safe one, not another good one.
  t.same(await page.evaluate(() => { const { K, kAsk, kPool, kWhy } = window.__kp, out = []; for (const p of kPool()) { const q = kAsk(p); if (!q) continue; const x = kWhy(p); if (!x.html.includes(q.moves.find(m => m.k === "safe").san)) out.push(p.id); } return out.slice(0, 5); }), [], "the explanation names the safe move");
  t.same(await K(K => [K.list.length, new Set(K.list.map(q => q.p.g.id)).size]), [10, 10], "10 questions from 10 games"); t.same(await page.evaluate(() => document.getElementById("kboard").offsetWidth), 393, "the board is as wide as the screen");
  t.ok(await K(K => { const g = K.q.p.g; return new Chess(K.q.fen).turn() === g.me && document.querySelector("#kboard .sq").dataset.sq === (g.me === "w" ? "a8" : "h1"); }), "his side is at the bottom");
  await pick("slip"); const first = await K(K => K.q.p.id), r = (await prog())[first]; t.ok(r[0] === 1 && Math.abs(r[1] - r[2] - 3 * 864e5) < 1000, "a miss comes back in 3 days");
  t.ok(/You played/.test(await page.locator("#kcard").innerText()) && await page.locator("#kGo").isVisible(), "then why, and Next"); await fine("answered");
  t.ok(await page.evaluate(() => { const a = document.querySelector('#kcard [data-kdo="play"]').getBoundingClientRect(), b = document.getElementById("kGo").getBoundingClientRect(); return a.bottom < b.top; }), "Next doesn't cover See what happens");
  await page.click('[data-kdo="play"]'); await until(page, () => window.__kp.K.look && window.__kp.K.look.fen !== window.__kp.K.q.fen); await page.click('[data-kdo="back"]'); t.ok(await K(K => !K.look), "the line plays, and Back returns to the position");
  await page.click("#kGo"); await pick("safe"); t.same((await prog())[await K(K => K.q.p.id)][0], 0, "right the first time is done");
  await page.click('[data-kdo="game"]'); await at("game"); await page.goBack(); await at("blunders"); t.same(await K(K => [K.at, K.pick]), [1, "safe"], "Open the game and back keeps the place");
  for (let k = 1; k < 10; k++) { if (k > 1) await pick("safe"); await page.click("#kGo"); t.ok(!(await page.evaluate(() => /flash/.test(document.getElementById("kboard").className))), "the flash doesn't carry over to the next question"); }
  t.ok(/9 of 10/.test(await page.locator("#kcard").innerText()), "the score"); await fine("the end");
  // Three days later the missed one is first; right twice, 10 days apart, and it's done.
  for (const [state, days] of [[2, 10], [0, 0]]) {
    await page.evaluate(id => { const { store } = window.__kp, p = store.get("kprog", {}); p[id][1] = Date.now() - 1000; store.set("kprog", p); }, first);
    await page.click("#pbBack"); await at("practice"); await until(page, () => document.getElementById("prBlunders").textContent === "1 to try again");
    await page.evaluate(() => { window.__kp.K.list = []; }); await page.click('.prow[href="#blunders"]'); await at("blunders"); t.same(await K(K => K.q.p.id), first, "the one that's due comes first");
    await pick("safe"); const q = (await prog())[first]; t.ok(q[0] === state && (!days || Math.abs(q[1] - q[2] - days * 864e5) < 1000), state ? "right once: again in 10 days" : "right twice: done");
  }
  await page.close();
});

test("phone: Gambits", async t => {
  const page = await open(site, "#practice", { device: "iphone" }), at = p => until(page, p => document.body.dataset.page === p, p).then(() => still(page));
  const fine = async where => { t.ok(!(await sideways(page)), where + ": wider than the screen"); t.same(page.errors, [], where + ": page errors"); t.ok(!(await page.evaluate(() => /undefined|NaN/.test(document.getElementById("viewGambit").innerText + document.getElementById("viewGambits").innerText))), where + ": a hole in the text"); };
  const G = (fn, arg) => page.evaluate("(" + fn + ")(window.__gb, " + JSON.stringify(arg) + ")"), mine = () => until(page, () => ["mine", "end"].includes(window.__gb.GB.status));
  const move = async san => { const m = await G(({ GB }, san) => { const m = new Chess(GB.fen).move(san); return [m.from, m.to, m.promotion]; }, san); for (const sq of m.slice(0, 2)) await page.click('#gboard .sq[data-sq="' + sq + '"]'); if (m[2]) await page.click('.promo button[data-p="' + m[2] + '"]'); };
  await page.click('.prow[href="#gambits"]'); await at("gambits"); await until(page, () => document.querySelectorAll("[data-gid]").length === 5); await fine("the list");
  // The file: every move is legal, every card is found by its position, every line is made of cards.
  t.same(await G(({ GB, gCard }) => { const bad = []; for (const g of GB.data.gambits) for (const side of ["play", "meet"]) { GB.id = g.id; GB.side = side; const s = g.sides[side];
    for (const c of s.cards) { const b = new Chess(); if (!c.p.split(" ").every(m => b.move(m)) || b.turn() !== s.me || gCard(b.fen()) !== c || !b.move(c.m) || !c.t) bad.push(c.p); }
    for (const l of s.lines) if (!l.t || !s.starts.some(p => l.m.startsWith(p + " ")) || !s.cards.some(c => c.p + " " + c.m === l.m)) bad.push(l.m); } return bad; }), [], "the gambits' moves");
  t.ok((await G(({ GB, gMet }) => gMet(GB.data.gambits[0], "meet").n)) > 50, "his Englund games are counted");
  await page.click('[data-gid="albin"]'); await at("gambit"); await page.click('[data-gs="play"]'); await fine("a gambit"); t.same(await page.locator("#pbTtl").textContent(), "Albin Countergambit", "its name on top"); t.same(await page.evaluate(() => document.getElementById("gboard").offsetWidth), 393, "the board is as wide as the screen");
  // Learn a line with a promotion to a knight: arrows first, then from memory with one miss, then once more.
  const trap = await G(({ gSide }) => gSide().lines.findIndex(l => /=N/.test(l.m))); await page.click('[data-gl="' + trap + '"]'); const n = await G(({ GB }) => GB.line.m.split(" ").length); let missed = false;
  for (let k = 0; k < 30; k++) { await mine(); const x = await G(({ GB, gCard }) => ({ end: GB.status === "end", pass: GB.pass, arrow: !!GB.arrow, m: GB.status === "mine" && gCard(GB.fen).m })); if (x.end) break;
    if (x.pass === 1) t.ok(x.arrow, "a new move has an arrow"); else if (!missed) { t.ok(!x.arrow, "none from memory"); missed = true; await move("a6"); t.ok(await G(({ GB }) => GB.missed && !!GB.arrow), "a miss shows the move"); }
    await move(x.m); await until(page, () => window.__gb.GB.status !== "mine"); if (k === 1) await fine("learning"); }
  t.same(await G(({ GB }) => [GB.status, GB.pass, GB.hist.length]), ["end", 3, n], "a miss: once more"); await fine("the end of a line"); t.ok(await page.locator("#gGo").isVisible(), "Next line");
  const P = await G(({ store }) => store.get("gprog", {})); t.ok(Object.keys(P).length >= 5 && Object.values(P).filter(c => c[5] === 1).length === 1, "one move counts as missed");
  await page.click("#pbBack"); t.same(await G(({ GB }) => GB.mode), "home", "Back leaves the session first"); await at("gambit"); await page.reload(); await until(page, () => window.__gb && window.__gb.GB.data && document.querySelector("[data-gdo]")); await until(page, () => /of your games/.test(document.getElementById("gBody").innerText)); t.same(await G(({ GB, gCount, gCur }) => [GB.id, gCount(gCur(), "play").known.filter(Boolean).length]), ["albin", 1], "a reload keeps it");
  // Due the next day: From memory asks for them.
  await G(({ store }) => { const p = store.get("gprog", {}); for (const k in p) p[k][3] = Date.now() - 1000; store.set("gprog", p); }); await page.click('[data-gs="play"]'); await page.click('[data-gdo="drill"]'); await mine(); t.same(await G(({ GB, gCard }) => [GB.mode, !!GB.arrow, gCard(GB.fen).m]), ["drill", false, "d4"], "From memory"); await page.click("#pbBack");
  // A game against the Alien Gambit: White gives up the knight, then plays on with Stockfish; leaving the line is said.
  await page.click("#pbBack"); await at("gambits"); await page.click('[data-gid="alien"]'); await at("gambit"); await page.click('[data-gdo="play"]'); await mine(); await move("h6"); await mine(); t.ok(await G(({ GB }) => GB.hist.includes("Nxf7")), "White takes on f7"); await move("Kxf7"); await mine();
  for (let k = 0; k < 4; k++) { const san = await G(({ GB, gCard }) => { const c = gCard(GB.fen); return c ? c.m : new Chess(GB.fen).moves().find(m => !/=/.test(m)); }); await move(san); await until(page, () => ["mine", "end"].includes(window.__gb.GB.status)); }
  t.ok(await G(({ GB }) => GB.hist.length >= 20), "the game goes on past the known moves"); await fine("a game");
  const h = await G(({ GB }) => GB.hist.length); await page.click('[data-gdo="undo"]'); await mine(); t.same(await G(({ GB }) => [GB.hist.length, GB.game.history().length]), [h - 2, h - 2], "Undo takes back both moves");
  await page.click('[data-gdo="play"]'); await mine(); await move("a6"); await mine(); t.ok(/You left the line/.test(await page.locator("#gAsk").innerText()), "it says where he left the line");
  // Help: off to start with. Alerts show the bar and say when the other side slipped; two taps give the move; the game counts apart.
  t.ok(!(await page.locator("#gevalbar").isVisible()), "no eval bar without help"); await page.click('[data-ghelp="1"]'); t.ok(await page.locator("#gevalbar").isVisible(), "the bar"); t.ok(!(await G(({ GB }) => GB.helped)), "the bar alone doesn't mark the game");
  await page.click('[data-ghelp="2"]'); await page.click('[data-gdo="play"]'); await mine(); await move("h6"); await until(page, () => window.__gb.GB.alert); t.same(await page.locator("#gAsk").innerText().then(x => x.split("\n")[1]), "Can you punish Nxf7?", "the alert"); t.ok(!(await G(({ GB }) => GB.arrow)), "without the move"); await fine("an alert");
  await page.click('[data-gdo="tip"]'); t.ok(/your king on e8/.test(await page.locator("#gAsk").innerText()), "a hint"); await page.click('[data-gdo="tip"]'); t.same(await G(({ GB }) => GB.arrow), { from: "e8", to: "f7" }, "then the move"); t.ok(await page.locator('[data-gdo="tip"]').isDisabled(), "no more hints");
  await page.click('[data-gdo="undo"]'); await mine(); await move("h6"); await until(page, () => window.__gb.GB.alert); await move("a6"); await until(page, () => /Kxf7 was the move/.test(window.__gb.GB.was)); await mine(); await fine("a missed chance");
  // A hint on any move, with Help off too: the piece, then the move and why. It marks the game as one with help.
  await page.click('[data-ghelp="0"]'); await G(({ GB }) => { GB.tok++; const c = new Chess("rnbqkb1r/pppp1ppp/8/4p3/4n1Q1/8/PPPP1PPP/RNB1KBNR w KQkq - 0 1"); c.move("d3"); Object.assign(GB, { game: c, fen: c.fen(), hist: ["d3"], base: 0, status: "mine", ask: "Your move", alert: null, tip: null, chk: null, was: "", off: null, helped: false, last: { from: "d2", to: "d3" } }); document.querySelector('[data-ghelp="0"]').click(); });
  await page.click('[data-gdo="tip"]'); await until(page, () => /^Look at your/.test(window.__gb.GB.sub)); t.ok(await G(({ GB }) => GB.helped && !!GB.sel && GB.targets.length > 0 && !GB.arrow), "the piece, picked up"); await fine("a hint");
  await page.click('[data-gdo="tip"]'); t.ok(await G(({ GB }) => !!GB.arrow && /^Play \S+\. \S+/.test(GB.sub)), "the move and why"); await fine("the move"); t.ok(!/[<>]/.test(await page.locator("#gAsk").innerText()), "no code in the words");
  await page.click('[data-ghelp="2"]');
  // Far ahead, chances hardly change any more: a queen given away is still said.
  await G(({ GB, gLook }) => { GB.tok++; const c = new Chess("r2qk3/5ppp/8/8/8/8/5PPP/3Q2K1 w q - 0 1"); c.move("Qd7+"); Object.assign(GB, { game: c, fen: c.fen(), hist: ["Qd7+"], base: 0, status: "mine", alert: null, tip: null, chk: null, was: "", off: null, last: { from: "d1", to: "d7" } }); gLook(); }); await until(page, () => window.__gb.GB.alert); t.ok(/Can you punish Qd7\+\?/.test(await page.locator("#gAsk").innerText()), "a queen given away when he's winning");
  // Mate: counted as a game with help.
  await G(({ GB, gLook }) => { GB.tok++; GB.game = new Chess("r3k3/8/8/8/8/8/5PPP/6K1 b - - 0 1"); Object.assign(GB, { fen: GB.game.fen(), hist: [], base: 0, status: "mine", alert: null, tip: null, chk: null, was: "", off: null, last: null }); gLook(); }); await move("Ra1#"); await until(page, () => window.__gb.GB.status === "end");
  t.same(await G(({ GB, store }) => { const p = store.get("gplay"); return [GB.over, p["alien:meet:help"], p["alien:meet"]]; }), ["won", [1, 1], null], "a win with alerts is counted apart"); t.same(await page.locator("#gevaltxt").textContent(), "0-1", "the bar at mate");
  await page.click('[data-ghelp="0"]'); t.ok(!(await page.locator("#gevalbar").isVisible()), "off again"); await fine("help off");
  await page.click("#pbBack"); await page.click("#pbBack"); await at("gambits"); await page.click("#pbBack"); await at("practice"); await fine("back"); await page.close();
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
  for (const [p, id] of [["puzzles", "tboard"], ["blind", "tboard"], ["openings", "oboard"], ["blunders", "kboard"], ["punish", "oboard"], ["playout", null], ["gambits", null]]) {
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
