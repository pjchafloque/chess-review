// Other players: the welcome screen, their own games from a pretend chess.com, reviews and tactics made in the
// browser, a copy of the progress in a file, and that nothing of theirs mixes with the owner's (or the other way round).
"use strict";
const fs = require("fs"), path = require("path");
const { ROOT, serve, open, loaded, tab, still, sideways, test, run } = require("./lib.js");
let site;
const FRIEND = "Test_Friend", ID = FRIEND.toLowerCase(), CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
// The friend's games are the owner's shortest recent ones with another name on them, in four months ending now.
const all = JSON.parse(fs.readFileSync(path.join(ROOT, "data/games.json"), "utf8")).games.filter(g => { const n = (g.pgn.match(/\d+\. /g) || []).length; return n >= 14 && n <= 24 && !/\[FEN /.test(g.pgn); });
const ym = back => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - back); return d.toISOString().slice(0, 7); };
const months = {};
[0, 1, 2, 3].forEach(b => { months[ym(b).replace("-", "/")] = all.slice(b * 3, b * 3 + 3).map((g, i) => g.pgn.replace(/chaflox/gi, FRIEND).replace(/\[(UTC)?Date "[^"]*"\]/g, (_, u) => "[" + (u || "") + 'Date "' + ym(b).replace("-", ".") + ".01\"]").replace(/\[UTCTime "[^"]*"\]/, '[UTCTime "00:00:0' + i + '"]').replace(/\[Link "[^"]*"\]/, '[Link "https://www.chess.com/game/live/77' + b + i + '"]')); });
const calls = [];
const chesscom = (extra = {}) => route => {
  const u = route.request().url(), name = (/player\/([^/]+)/.exec(u) || [])[1], json = (x, status = 200) => route.fulfill({ status, headers: CORS, contentType: "application/json", body: JSON.stringify(x) });
  calls.push(u);
  if (extra.down) return route.abort();
  if (name === "nogames") return json({ archives: [] });
  if (name !== ID) return json({ code: 0, message: "not found" }, 404);
  if (/archives$/.test(u)) return json({ archives: Object.keys(months).sort().map(m => "https://api.chess.com/pub/player/" + ID + "/games/" + m) });
  if (/stats$/.test(u)) return json({ chess_rapid: extra.last ? { last: { date: extra.last } } : {} });
  if (/pgn$/.test(u)) return route.fulfill({ status: 200, headers: CORS, contentType: "application/x-chess-pgn", body: extra.pgn || "" });
  const m = /(\d{4}\/\d{2})$/.exec(u)[1]; return json({ games: (months[m] || []).map(pgn => ({ pgn, rules: "chess" })) });
};
const nobody = { "gr.music": undefined };      // a device that has never been here has no saved keys at all
const visit = (device, more) => open(site, "", { device, nowait: true, storage: nobody, chesscom: chesscom(more) });
const ready = page => page.waitForFunction(() => document.querySelectorAll("#games .game").length === 12 && !document.getElementById("loadbar").classList.contains("on"), null, { timeout: 60000 });
const enter = async (page, name) => { await page.fill("#wName", name); await page.click("#wGo"); };
const keys = page => page.evaluate(() => Object.keys(localStorage).sort());
const errs = (t, page) => t.ok(!page.errors.length, "page errors: " + page.errors.join(" / "));

for (const device of ["iphone", "laptop"]) test("the welcome screen on " + device, async t => {
  const page = await visit(device); site.log.length = 0;
  await page.waitForSelector("#welcome", { state: "visible" });
  t.ok(!await sideways(page), "wider than the screen"); t.same(await page.locator("#games .game").count(), 0, "no games are drawn behind it");
  await enter(page, ""); await page.waitForFunction(() => /Type your/.test(document.getElementById("wErr").textContent));
  await enter(page, "not a name!"); await page.waitForFunction(() => /only have letters/.test(document.getElementById("wErr").textContent));
  await enter(page, "nobody_here"); await page.waitForFunction(() => /no player called/.test(document.getElementById("wErr").textContent));
  await enter(page, "nogames"); await page.waitForFunction(() => /no games/.test(document.getElementById("wErr").textContent));
  t.same(await keys(page), [], "a wrong name saves nothing");
  await enter(page, "https://www.chess.com/member/" + FRIEND); await ready(page);
  t.ok(!site.log.some(x => /^data\/(parts|tactics|games)/.test(x.rel)), "none of the owner's games are downloaded");
  t.ok(!/chaflox/i.test(await page.locator("#games").textContent()), "the owner isn't in the list"); t.same(await page.inputValue("#username"), FRIEND, "the username");
  t.ok((await keys(page)).every(k => k === "gr.who" || k.startsWith("gr.@" + ID + ".")), "everything is saved under the friend's name: " + await keys(page));
  t.same((await page.evaluate(() => indexedDB.databases())).map(d => d.name), ["chess-review:@" + ID], "the databases");
  errs(t, page); await page.context().close();
});

test("the owner's name on a new device brings the owner's games", async t => {
  const page = await visit("laptop"); await enter(page, "chaflox"); await loaded(page);
  t.same((await page.evaluate(() => indexedDB.databases())).map(d => d.name), ["chess-review"], "the databases");
  t.ok((await keys(page)).every(k => !k.startsWith("gr.@")), "saved under the usual names"); errs(t, page); await page.context().close();
});

test("a device from before usernames is still the owner's", async t => {
  const page = await open(site, "", { chesscom: chesscom(), storage: { "gr.tprog": { "a:1": "solved" } } });
  t.ok(await page.locator("#welcome").isHidden(), "no welcome screen"); t.same(await page.inputValue("#username"), "Chaflox", "the username");
  // To the friend and back: each finds what they left.
  await page.fill("#username", "nobody_here"); await page.press("#username", "Tab"); await page.waitForSelector("#sayDlg[open]"); t.same(await page.inputValue("#username"), "Chaflox", "after a wrong name"); await page.click("#sayOk");
  await page.fill("#username", FRIEND); await page.press("#username", "Tab"); await ready(page);
  t.same(await page.evaluate(id => [localStorage.getItem("gr.tprog"), localStorage.getItem("gr.@" + id + ".tprog")], ID), ['{"a:1":"solved"}', null], "the owner's progress isn't the friend's");
  await page.fill("#username", "chaflox"); await page.press("#username", "Tab"); await loaded(page);
  t.same(await page.evaluate(() => localStorage.getItem("gr.tprog")), '{"a:1":"solved"}', "the owner's progress after coming back"); errs(t, page); await page.context().close();
});

test("a friend's reviews: grades, book, tactics, and a return visit", async t => {
  let page = await visit("iphone"); await enter(page, FRIEND); await ready(page);
  const months1 = calls.filter(u => /\d{2}$/.test(u)).length;
  await page.waitForFunction(() => [...document.querySelectorAll("#games .game .gacc b")].length >= 4, null, { timeout: 170000 });
  const recs = () => page.evaluate(id => new Promise(res => { const o = indexedDB.open("chess-review:@" + id, 1); o.onsuccess = () => { const q = o.result.transaction("kv").objectStore("kv").getAll(IDBKeyRange.bound("r:", "r;")); q.onsuccess = () => { o.result.close(); res(q.result.filter(r => r.a).map(r => ({ id: r.id, moves: r.pgn.split(/\n\s*\n/).pop().trim(), bn: r.a.bookNames, n: r.a.evals.length, book: r.a.book, names: Object.values(r.a.bookNames || {}), pv: Object.keys(r.a.pv), ref: Object.keys(r.a.ref), tm: r.a.tm.m }))); }; }; }), ID);
  const rs = await recs(); t.ok(rs.length >= 4, "reviews saved: " + rs.length); t.ok(rs.every(r => r.book > 0 && r.names.length), "each has its opening: " + JSON.stringify(rs.map(r => [r.book, r.names[0]])));
  const an = JSON.parse(fs.readFileSync(path.join(ROOT, "data/analysis.json"), "utf8")), web = new Map(all.map(g => [g.pgn.split(/\n\s*\n/).pop().trim(), an[g.id]]));
  for (const r of rs) t.same([r.book, r.bn], [web.get(r.moves).b, web.get(r.moves).bn], "book moves and names, as in the website's review");
  t.ok(rs.some(r => r.pv.length) && rs.some(r => r.tm.some(m => m[1] || m[2])), "costly moves have Stockfish's lines and a tactic"); t.ok(rs.every(r => r.tm.length >= r.pv.length), "every costly move with a line is tagged");
  await tab(page, "insights"); await still(page);
  await page.waitForFunction(() => document.querySelector("#insTactics .hbar, #insTactics .tother"), null, { timeout: 60000 }); t.ok(!/reviewed with Stockfish/.test(await page.locator("#insTactics").textContent()), "the tactics card has numbers");
  await tab(page, "blunders"); await still(page); t.ok(!(await page.evaluate(() => /undefined|NaN/.test(document.body.innerText))), "Blunder check draws");
  const ctx = page.context(); errs(t, page); await page.close(); calls.length = 0;
  page = await open(site, "", { context: ctx, nowait: true }); await ready(page); await page.waitForTimeout(1500);
  t.ok(await page.locator("#games .game .gacc b").count() >= 4, "the reviews are still there"); t.same(calls.filter(u => /\d{2}$/.test(u)).length, 1, "months asked for on a return visit (first visit: " + months1 + ")"); errs(t, page); await ctx.close();
});

test("a friend's Sync has its own file, even on the owner's GitHub account", async t => {
  const posts = [];
  const page = await open(site, "", { device: "laptop", nowait: true, chesscom: chesscom(), storage: { "gr.music": undefined, "gr.who": FRIEND, ["gr.@" + ID + ".syncToken"]: "ghp_test", ["gr.@" + ID + ".tprog"]: { "f:1": "solved" } },
    github: route => { const r = route.request(), h = { ...CORS, "access-control-allow-methods": "*" }; if (r.method() === "OPTIONS") return route.fulfill({ status: 204, headers: h }); if (r.method() !== "GET") posts.push(r.method() + " " + Object.keys(JSON.parse(r.postData()).files)); return route.fulfill({ status: 200, headers: h, contentType: "application/json", body: JSON.stringify(r.method() === "GET" ? [{ id: "owner", files: { "pchess-progress.json": {} } }] : { id: "g9", files: {} }) }); } });
  await page.waitForFunction(() => document.getElementById("syncBtn").dataset.state === "ok"); t.same(posts, ["POST pchess-progress-" + ID + ".json"], "what's saved"); errs(t, page); await page.context().close();
});

test("a long history downloads without freezing the page", async t => {
  const long = {}, src = all.slice(0, 40); let k = 0;
  for (let b = 0; b < 150; b++) long[ym(b).replace("-", "/")] = Array.from({ length: 15 }, (_, i) => ({ rules: "chess", pgn: src[k++ % src.length].pgn.replace(/chaflox/gi, FRIEND).replace(/\[(UTC)?Date "[^"]*"\]/g, (_, u) => "[" + (u || "") + 'Date "' + ym(b).replace("-", ".") + ".01\"]").replace(/\[UTCTime "[^"]*"\]/, '[UTCTime "00:00:' + String(i).padStart(2, "0") + '"]').replace(/\[Link "[^"]*"\]/, '[Link "https://www.chess.com/game/live/88' + b + "x" + i + '"]') }));
  const page = await open(site, "", { device: "iphone", nowait: true, storage: { "gr.music": undefined, "gr.who": FRIEND },
    chesscom: r => { const u = r.request().url(); r.fulfill({ status: 200, headers: CORS, contentType: "application/json", body: JSON.stringify(/archives$/.test(u) ? { archives: Object.keys(long).map(m => "https://api.chess.com/pub/player/" + ID + "/games/" + m) } : { games: long[(/(\d{4}\/\d{2})$/.exec(u) || [])[1]] }) }); },
    before: p => p.addInitScript(() => { window.__busy = 0; new PerformanceObserver(l => l.getEntries().forEach(e => __busy += e.duration)).observe({ type: "longtask", buffered: true }); }) });
  await loaded(page, 2249); const busy = Math.round(await page.evaluate(() => __busy)); console.log("       frozen for " + busy + " ms in all, while 2,250 games came in");
  t.ok(busy < 4000, "frozen for " + busy + " ms in all"); errs(t, page); await page.context().close();
});

test("chess.com is down", async t => {
  const page = await visit("iphone", { down: true }); await enter(page, FRIEND);
  await page.waitForFunction(() => /Couldn’t reach/.test(document.getElementById("wErr").textContent)); t.same(await keys(page), [], "nothing is saved"); t.same(await page.locator("#wGo").textContent(), "Show my games", "the button is ready to try again"); await page.context().close();
});

test("Save a copy, then Load a copy on another device", async t => {
  const store = o => Object.fromEntries(Object.entries(o).map(([k, v]) => ["gr.@" + ID + "." + k, v]));
  const here = (device, o) => open(site, "", { device, nowait: true, chesscom: chesscom(), storage: Object.assign({ "gr.music": undefined, "gr.who": FRIEND }, store(o)) });
  let page = await here("laptop", { tprog: { "one:1": "solved" }, lhist: [["pA", 1500, 1, 50, 1000]], syncMeta: { tprog: { at: 5, ep: 0 }, lhist: { at: 5, ep: 0 } } }); await ready(page);
  await page.click("#syncBtn"); const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#syncDlg [data-copy=save]")]);
  t.ok(new RegExp("^PChess-" + ID + "-\\d{4}-\\d\\d-\\d\\d\\.json$").test(dl.suggestedFilename()), "the file's name: " + dl.suggestedFilename());
  const text = fs.readFileSync(await dl.path(), "utf8"), file = JSON.parse(text); t.ok(!/sync|token/i.test(Object.keys(file.keys).join()) && !/ghp_/.test(text), "no token in the file"); errs(t, page); await page.context().close();

  page = await here("iphone", { tprog: { "two:2": "solved" }, syncMeta: { tprog: { at: 9, ep: 0 } } }); await ready(page);
  await page.click(".gearbtn >> visible=true"); await page.waitForTimeout(500); t.ok(await page.locator(".copyrow").isVisible(), "the row in Settings"); t.ok(!await sideways(page), "wider than the screen");
  const give = async body => { await page.setInputFiles("#copyFile", { name: "c.json", mimeType: "application/json", buffer: Buffer.from(body) }); await page.waitForSelector("#sayDlg[open]"); return page.locator("#say-h").textContent(); };
  const prog = () => page.evaluate(id => ["tprog", "lhist"].map(k => JSON.parse(localStorage.getItem("gr.@" + id + "." + k))), ID), was = await prog();
  const bad = { "not JSON": "hello", "another file": '{"a":1}', "someone else's": JSON.stringify({ ...file, user: "other" }), "wrong shape": JSON.stringify({ ...file, keys: { lhist: { v: { a: 1 }, at: 1, ep: 0 } } }), "HTML inside": JSON.stringify({ ...file, keys: { tprog: { v: { "<img src=x>": "solved" }, at: 1, ep: 0 } } }) };
  for (const k in bad) { t.same(await give(bad[k]), "Couldn’t load the copy", k); await page.click("#sayOk"); }
  t.same(await prog(), was, "after bad files, nothing changed");
  t.same(await give(text), "Your progress is here", "a good file"); await Promise.all([page.waitForNavigation(), page.click("#sayOk")]); await ready(page);
  t.same(await prog(), [{ "one:1": "solved", "two:2": "solved" }, [["pA", 1500, 1, 50, 1000]]], "both devices' progress");
  t.same(await give(text), "Nothing new in this copy", "the same file again"); errs(t, page); await page.context().close();
});

test("a friend's Openings: none of the owner's numbers, and Punish says when there are no drills", async t => {
  const page = await open(site, "#openings", { device: "iphone", nowait: true, chesscom: chesscom(), storage: { "gr.music": undefined, "gr.who": FRIEND } }); await ready(page);
  await page.waitForFunction(() => document.querySelector("#ocov .ovar-head") && __op.BK.data); await page.locator("#ocov .ovar-head").first().click(); await page.locator("#ocov .oline").first().click();
  await page.waitForFunction(() => __op.O.status === "mine"); const said = await page.evaluate(() => document.getElementById("ocov").textContent + document.getElementById("oprompt").textContent);
  t.ok(/about 1 in/.test(said), "how common each position is"); t.same(said.match(/[^.·]*(of your games|usual move|usually play)[^.·]*/g), null, "said about the owner's games");
  await tab(page, "practice"); await page.evaluate(() => { for (const g of __lp.S.games) delete __lp.S.analyses[g.id]; __op.O.pzc = {}; }); await tab(page, "punish");
  t.same(await page.evaluate(() => [__op.O.mode, document.querySelector("#oprompt .ask").textContent, document.getElementById("oNext").textContent, document.getElementById("oNext").disabled]), ["punish", "No drills yet.", "Next drill", true], "Punish with nothing reviewed");
  errs(t, page); await page.context().close();
});

(async () => { site = await serve(); const bad = await run(process.argv[2]); site.close(); process.exit(bad ? 1 : 0); })();
