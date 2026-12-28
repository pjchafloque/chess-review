// Loading: a new device gets every game, a return visit downloads almost nothing, only the month that changed is
// fetched again, games saved by the older version of the page carry over, and nothing freezes the page for long.
"use strict";
const fs = require("fs"), path = require("path");
const { ROOT, serve, open, loaded, test, run } = require("./lib.js");
const read = f => JSON.parse(fs.readFileSync(path.join(ROOT, "data", f), "utf8"));
const ALL = read("games.json").games.length, INDEX = read("parts/index.json"), MONTHS = Object.keys(INDEX.parts), LAST = MONTHS[0];
let site;
const full = page => page.waitForFunction(n => document.querySelectorAll("#games .game").length === n && !document.getElementById("loadbar").classList.contains("on"), ALL, { timeout: 90000 });
const note = page => page.locator("#updateNote").textContent();
const asked = () => site.log.filter(x => /^data\/parts/.test(x.rel) && x.status === 200).map(x => path.basename(x.rel, ".json"));
const kv = (page, fn) => page.evaluate("new Promise((res, rej) => { const o = indexedDB.open('chess-review', 1); o.onsuccess = () => { const t = o.result.transaction('kv', 'readwrite'), out = {}; (" + fn + ")(t.objectStore('kv'), out); t.oncomplete = () => { o.result.close(); res(out); }; t.onerror = () => rej(t.error); }; })");
const peek = page => kv(page, (st, out) => { st.get("fmt").onsuccess = e => out.fmt = e.target.result; st.get("parts").onsuccess = e => out.parts = e.target.result; st.getAllKeys().onsuccess = e => { out.games = e.target.result.filter(k => /^r:/.test(k)).length; out.old = e.target.result.filter(k => k === "games" || k === "analyses"); }; });

test("the month files hold exactly what games.json and analysis.json hold", async t => {
  const g = read("games.json").games, a = read("analysis.json"), seen = new Map(); let same = 0;
  for (const m of MONTHS) { const p = read("parts/" + m + ".json"); t.same(p.h, INDEX.parts[m], m + "'s hash"); for (const x of p.games) seen.set(x.id, [x.pgn, p.an[x.id]]); }
  for (const x of g) { const s = seen.get(x.id); if (s && s[0] === x.pgn && JSON.stringify(s[1]) === JSON.stringify(a[x.id])) same++; }
  t.same([seen.size, same], [g.length, g.length], "games in the month files, and how many match");
});

test("a new device, then a return visit, then one new game", async t => {
  site.log.length = 0; let page = await open(site, "", { device: "iphone", nowait: true }); await full(page);
  t.same(asked().sort(), MONTHS.concat("index").sort(), "a new device downloads every month once");
  t.same(await note(page), ALL + " games, " + ALL + " reviewed.", "every game is reviewed");
  let db = await peek(page); t.same([db.fmt, db.games, db.old, Object.keys(db.parts).length], [2, ALL, [], MONTHS.length], "what's stored");
  const ctx = page.context(); t.ok(!page.errors.length, "page errors: " + page.errors.join(" / ")); await page.close();

  site.log.length = 0; page = await open(site, "", { context: ctx, nowait: true }); await full(page);
  t.same(asked().filter(x => x !== "index"), [], "a return visit downloads no month"); t.same(await note(page), ALL + " games, " + ALL + " reviewed.", "all the games are there"); await page.close();

  const p = read("parts/" + LAST + ".json"), g = p.games[0], pgn = g.pgn.replace(/\[Link "[^"]*"\]/, '[Link "https://www.chess.com/game/live/1"]').replace(/\[White "[^"]*"\]/, '[White "Chaflox"]').replace(/\[Black "[^"]*"\]/, '[Black "BrandNewOpponent"]').replace(/\[UTCDate "[^"]*"\]/, '[UTCDate "' + LAST.replace("-", ".") + '.31"]');
  site.overrides["data/parts/" + LAST + ".json"] = JSON.stringify({ h: "new", games: [{ id: "lnewgame", pgn }, ...p.games], an: Object.assign({ lnewgame: p.an[g.id] }, p.an) });
  site.overrides["data/parts/index.json"] = JSON.stringify({ v: 1, parts: Object.assign({}, INDEX.parts, { [LAST]: "new" }) });
  site.log.length = 0; page = await open(site, "", { context: ctx, nowait: true }); await page.waitForFunction(() => /BrandNewOpponent/.test((document.querySelector("#games .game") || {}).textContent) && /BrandNewOpponent/.test(document.getElementById("gNew").textContent), null, { timeout: 30000 });
  t.same(asked().filter(x => x !== "index"), [LAST], "only the month that changed is downloaded"); t.same(await note(page), ALL + 1 + " games, " + (ALL + 1) + " reviewed.", "one game more"); await page.close();

  // The index is ahead of the month file (GitHub's servers don't refresh together): the next visit asks again.
  site.overrides["data/parts/index.json"] = JSON.stringify({ v: 1, parts: Object.assign({}, INDEX.parts, { [LAST]: "newer" }) });
  for (let k = 0; k < 2; k++) { site.log.length = 0; page = await open(site, "", { context: ctx }); t.ok(site.log.some(x => x.rel.includes(LAST)), "visit " + (k + 1) + " after a stale copy asks for the month again"); await page.close(); }
  site.overrides["data/parts/index.json"] = undefined; site.overrides["data/parts/" + LAST + ".json"] = undefined;

  // The website can't be reached: everything saved here still shows.
  page = await open(site, "", { context: ctx, nowait: true, before: p => p.route("**/data/parts/**", r => r.abort()) }); await loaded(page);
  t.same(await note(page), ALL + 1 + " games, " + (ALL + 1) + " reviewed.", "without the website"); t.ok(!page.errors.length, "page errors: " + page.errors.join(" / ")); await page.close(); await ctx.close();
});

test("a game saved here under its old link and again under its new one shows once", async t => {
  for (const k in site.overrides) delete site.overrides[k];
  const p = read("parts/" + LAST + ".json"), twin = p.games.slice(0, 3).map((g, i) => ({ id: "l0twin" + i, pgn: g.pgn.replace(/\[Link "[^"]*"\]/, '[Link "https://www.chess.com/game/live/9' + i + '"]') }));
  twin[2].pgn = twin[2].pgn.replace(/^\[(White|Black) "(?!chaflox)[^"]*"\]/im, '[$1 "ChangedTheirName"]');   // this opponent took a new name in between
  site.overrides["data/parts/" + LAST + ".json"] = JSON.stringify({ h: "both", games: twin.concat(p.games), an: Object.assign({}, p.an, Object.fromEntries(twin.map((g, i) => [g.id, p.an[p.games[i].id]]))) });
  site.overrides["data/parts/index.json"] = JSON.stringify({ v: 1, parts: Object.assign({}, INDEX.parts, { [LAST]: "both" }) });
  // This device got them twice (as before the fix) and played one out under the copy that goes away.
  let page = await open(site, "", { nowait: true, storage: { "gr.slip": { l0twin1: { t: 2, w: 1, d: 5 } } }, before: p => p.route("**/*", async r => { if (r.request().url() !== site.url + "?debug") return r.fallback(); const x = await r.fetch(); r.fulfill({ response: x, body: (await x.text()).replace("if (twins.length) dropTwins(twins);", "twins.length = 0;") }); }) });
  await loaded(page); t.same(await note(page), ALL + 3 + " games, " + (ALL + 3) + " reviewed.", "before"); const ctx = page.context(); await page.close();
  // While the website still has both copies, neither goes (dropping each for the other would lose the game).
  site.overrides["data/parts/index.json"] = JSON.stringify({ v: 1, parts: Object.assign({}, INDEX.parts, { [LAST]: "both2" }) });
  site.log.length = 0; page = await open(site, "", { context: ctx }); for (let k = 0; k < 100 && !asked().includes(LAST); k++) await page.waitForTimeout(100); await loaded(page); await page.waitForTimeout(1000); t.same(await note(page), ALL + 3 + " games, " + (ALL + 3) + " reviewed.", "the website has both"); await page.close();
  for (const k in site.overrides) delete site.overrides[k];
  page = await open(site, "", { context: ctx, nowait: true }); await page.waitForFunction(n => document.getElementById("updateNote").textContent.startsWith(n + " games"), ALL, { timeout: 30000 });
  await full(page); t.same(await page.evaluate(() => JSON.parse(localStorage.getItem("gr.slip"))[document.querySelectorAll("#games .game")[1].dataset.id]), { t: 2, w: 1, d: 5 }, "what was played out moved to the copy that stays");
  t.same((await peek(page)).games, ALL, "games stored"); t.ok(!page.errors.length, "page errors: " + page.errors.join(" / ")); await page.close(); await ctx.close();
});

test("a new game on chess.com shows up by itself, is reviewed here, and stays", async t => {
  for (const k in site.overrides) delete site.overrides[k];
  const g = read("games.json").games, day = new Date().toISOString().slice(0, 10).replace(/-/g, "."), rename = (x, i) => x.pgn.replace(/\[Link "[^"]*"\]/, '[Link "https://www.chess.com/game/live/new-code-' + i + '"]').replace(i === 1 ? /^\[(White|Black) "(?!chaflox)[^"]*"\]/im : /^$/, '[$1 "ChangedTheirName"]');
  const short = g.find(x => (x.pgn.match(/\{\[%clk/g) || []).length < 30 && (x.pgn.match(/\{\[%clk/g) || []).length > 12);
  const fresh = short.pgn.replace(/\[Link "[^"]*"\]/, '[Link "https://www.chess.com/game/live/brand-new"]').replace(/\[(UTCDate|Date) "[^"]*"\]/g, '[$1 "' + day + '"]').replace(/\[(UTCTime|StartTime) "[^"]*"\]/g, '[$1 "23:59:59"]').replace(/\[(White|Black) "(?!chaflox)[^"]*"\]/i, '[$1 "BrandNewOpponent"]');
  const month = g.filter(x => x.key.startsWith(LAST.replace("-", ""))).map((x, i) => ({ pgn: rename(x, i), rules: "chess" })).concat({ pgn: fresh, rules: "chess" });   // the old ones come back under new links, one with a new name for the opponent
  const chesscom = route => route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(/archives$/.test(route.request().url()) ? { archives: ["https://api.chess.com/pub/player/chaflox/games/" + LAST.replace("-", "/")] } : { games: month }) });
  let page = await open(site, "", { nowait: true, chesscom }); await page.waitForFunction(() => /BrandNewOpponent/.test(document.getElementById("head").textContent), null, { timeout: 60000 });
  t.ok(/BrandNewOpponent/.test(await page.locator("#toast").textContent()), "a message says so"); t.same(await page.locator("#games .game").count(), ALL + 1, "one game more, none of the renamed ones");
  await page.waitForFunction(() => /accuracy/i.test(document.getElementById("insight").textContent), null, { timeout: 90000 }); const ctx = page.context(); t.ok(!page.errors.length, "page errors: " + page.errors.join(" / ")); await page.waitForTimeout(500); await page.close();
  page = await open(site, "", { context: ctx, nowait: true, before: p => p.route("**/data/parts/**", r => r.abort()) }); await loaded(page);
  await page.waitForFunction(n => document.querySelectorAll("#games .game").length === n, ALL + 1, { timeout: 30000 });
  t.ok(/^\d+$/.test((await page.locator("#games .game .gacc").first().textContent()).trim()), "still there, with its accuracy, on the next visit"); await page.close(); await ctx.close();
});

test("the update button when chess.com sends an old copy of the month", async t => {
  for (const k in site.overrides) delete site.overrides[k];
  const g = read("games.json").games, now = new Date(Date.now() - 6e5), day = now.toISOString().slice(0, 10).replace(/-/g, "."), at = now.toISOString().slice(11, 19), url = "https://api.chess.com/pub/player/chaflox";
  const short = g.find(x => (x.pgn.match(/\{\[%clk/g) || []).length < 30 && (x.pgn.match(/\{\[%clk/g) || []).length > 12);
  const fresh = short.pgn.replace(/\[Link "[^"]*"\]/, '[Link "https://www.chess.com/game/live/just-played"]').replace(/\[(UTCDate|Date|EndDate) "[^"]*"\]/g, '[$1 "' + day + '"]').replace(/\[(UTCTime|StartTime|EndTime) "[^"]*"\]/g, '[$1 "' + at + '"]').replace(/\[(White|Black) "(?!chaflox)[^"]*"\]/i, '[$1 "JustPlayed"]');
  const old = g.filter(x => x.key.startsWith(LAST.replace("-", ""))).map(x => x.pgn), headers = { "access-control-allow-origin": "*" }, asks = [];
  for (const [device, listed] of [["iphone", true], ["laptop", false]]) {      // listed: the month is in chess.com's list; on the first of a month it may not be yet
    let played = false, file = false, stats = true, down = false; asks.length = 0;
    const chesscom = route => {
      const u = route.request().url(), json = x => route.fulfill({ status: 200, contentType: "application/json", headers, body: JSON.stringify(x) }); asks.push(u.slice(url.length)); if (down) return route.abort();
      if (/archives$/.test(u)) return json({ archives: listed ? [url + "/games/" + day.slice(0, 7).replace(".", "/")] : [] });
      if (/stats$/.test(u)) return stats ? json({ chess_rapid: { last: { date: played ? Math.floor(now / 1000) : 1 } }, chess_blitz: {} }) : route.abort();
      if (/pgn$/.test(u)) return route.fulfill({ status: 200, contentType: "application/x-chess-pgn", headers, body: old.concat(file ? fresh : []).join("\n\n\n") });
      return json({ games: old.map(pgn => ({ pgn, rules: "chess" })) });       // never has the new game
    };
    const page = await open(site, "", { device, chesscom, before: p => p.addInitScript(() => { const st = window.setTimeout; window.setTimeout = (f, ms, ...a) => st(f, ms === 60e3 ? 4000 : ms, ...a); }) });
    const press = async () => { await page.evaluate(() => document.getElementById(document.body.dataset.page ? "gRefresh" : "update").click()); await page.waitForFunction(() => !document.getElementById("update").disabled && !/^(Checking chess|Downloading)/.test(document.getElementById("updateNote").textContent), null, { timeout: 20000 }); return note(page); };
    await page.waitForFunction(() => /^Up to date/.test(document.getElementById("updateNote").textContent), null, { timeout: 20000 });
    t.same(await press(), "Up to date. " + ALL + " games saved in this browser.", "nothing new"); t.ok(!asks.some(u => /pgn$/.test(u)), "the second copy isn't asked for without a reason");
    stats = false; t.ok(/^Up to date/.test(await press()), "without the stats it works as before"); stats = true;
    played = true; const said = await press();
    t.ok(/^chess.com hasn’t sent your last game yet \(it ended at .+\)\. Checking again every minute\.$/.test(said), device + ", both copies old: " + said);
    down = true; const k = asks.length; await page.waitForTimeout(9000); t.ok(asks.length >= k + 2, "no answer on a retry: it goes on asking"); down = false;
    file = true; await page.waitForFunction(() => /JustPlayed/.test(document.getElementById("toast").textContent), null, { timeout: 20000 });
    t.same(await note(page), "1 new game added. " + (ALL + 1) + " games saved in this browser.", "it came by itself");
    t.ok(/JustPlayed/.test(await page.locator("#games .game").first().textContent()), "at the top of the list"); const n = asks.length; await page.waitForTimeout(5000); t.same(asks.length, n, "and it stops asking");
    t.same(await press(), "Up to date. " + (ALL + 1) + " games saved in this browser.", "after that"); t.ok(!page.errors.length, "page errors: " + page.errors.join(" / ")); await page.close();
  }
});

test("games saved by the version before December 22 carry over", async t => {
  for (const k in site.overrides) delete site.overrides[k];
  let page = await open(site, "", { nowait: true }); await full(page); const ctx = page.context();
  await kv(page, st => { st.getAll(IDBKeyRange.bound("r:", "r;")).onsuccess = e => { const r = e.target.result, a = {}; r.forEach(x => { if (x.a) a[x.id] = x.a; }); st.put(r.map(x => ({ id: x.id, pgn: x.pgn })), "games"); st.put(a, "analyses"); st.delete(IDBKeyRange.bound("r:", "r;")); st.delete("fmt"); st.delete("parts"); }; }); await page.close();
  // Without the website, so what shows can only come from the old copy.
  page = await open(site, "", { context: ctx, nowait: true, before: p => p.route("**/data/parts/**", r => r.abort()) }); await full(page);
  t.same(await note(page), ALL + " games, " + ALL + " reviewed.", "every game and review is there");
  await page.waitForTimeout(4000); const db = await peek(page); t.same([db.fmt, db.games, db.old], [2, ALL, []], "one record per game now, the old copy gone"); await page.close();
  page = await open(site, "", { context: ctx, nowait: true }); await full(page); t.same(await note(page), ALL + " games, " + ALL + " reviewed.", "and on the visit after"); await page.close(); await ctx.close();
});

test("a first visit without the website shows the example game", async t => {
  const page = await open(site, "", { nowait: true, before: p => p.route("**/data/**", r => r.abort()) });
  await page.waitForFunction(() => !document.getElementById("loadbar").classList.contains("on"), null, { timeout: 30000 });
  t.ok(/Morphy/.test(await page.locator("#head").textContent()), "the example"); t.ok(!page.errors.length, "page errors: " + page.errors.join(" / ")); await page.close();
});

test("the opening screen covers a phone's page until the games are there, never the example game", async t => {
  const page = await open(site, "", { device: "iphone", nowait: true, before: p => p.addInitScript(() => {
    window.__seen = []; const look = () => { const s = document.getElementById("splash"), l = document.getElementById("games"); if (l && l.firstChild && (!s || s.classList.contains("off"))) window.__seen.push(document.querySelector("#games .game .opp").textContent); if (window.__seen.length < 5) requestAnimationFrame(look); }; look();
  }) });
  t.ok(await page.locator("#splash").isVisible(), "it's there at first"); await loaded(page); await page.waitForFunction(() => window.__seen.length >= 5 && !document.getElementById("splash"));
  t.ok(!(await page.evaluate(() => window.__seen)).some(x => /Morphy/.test(x)), "what shows when it goes is one of his games"); await page.close();
  const lap = await open(site, "", { nowait: true }); t.ok(!(await lap.locator("#splash").isVisible()), "the laptop doesn't have it"); await lap.close();
});

test("a month that couldn't be saved is asked for again on the next visit", async t => {
  const BIG = MONTHS.map(m => [read("parts/" + m + ".json").games.length, m]).sort((a, b) => b[0] - a[0])[0][1].replace("-", "");
  let page = await open(site, "", { before: p => p.addInitScript(m => {
    const put = IDBObjectStore.prototype.put; let hit = false;      // the first try at that month fails, as when there's no room
    IDBObjectStore.prototype.put = function (v, k) { if (!hit && String(k).startsWith("r:" + m)) { hit = true; this.transaction.abort(); throw new DOMException("no room", "QuotaExceededError"); } return put.call(this, v, k); };
  }, BIG) });
  const ctx = page.context(); await page.waitForTimeout(500); t.ok((await peek(page)).games < ALL, "a month didn't get saved"); await page.close();
  page = await open(site, "", { context: ctx }); await page.waitForTimeout(500);
  t.same(await note(page), ALL + " games, " + ALL + " reviewed.", "all the games are back"); t.same((await peek(page)).games, ALL, "and saved"); await page.close(); await ctx.close();
});

test("storage that opens late doesn't hide the games or wipe their reviews", async t => {
  let page = await open(site, ""); const ctx = page.context(); await page.waitForTimeout(500); await page.close();
  const month = JSON.stringify({ games: read("parts/" + LAST + ".json").games.map(g => ({ pgn: g.pgn, rules: "chess" })) }), headers = { "access-control-allow-origin": "*" };
  page = await open(site, "", { context: ctx, nowait: true, before: async p => {
    await p.route(/api\.chess\.com/, r => r.fulfill({ status: 200, contentType: "application/json", headers, body: /archives$/.test(r.request().url()) ? JSON.stringify({ archives: ["https://api.chess.com/pub/player/chaflox/games/" + LAST.replace("-", "/")] }) : month }));
    await p.route("**/data/parts/index.json", r => setTimeout(() => r.fallback(), 700));
    await p.addInitScript(() => { const o = IDBFactory.prototype.open; IDBFactory.prototype.open = function (...a) { const r = o.apply(this, a), late = {}; r.onsuccess = () => setTimeout(() => { late.result = r.result; late.onsuccess(); }, 3300); return late; }; });
  } });
  await loaded(page); await page.waitForTimeout(1500); t.same(await page.locator("#games .game").count(), ALL, "games on that visit"); await page.close();
  page = await open(site, "", { context: ctx }); t.same(await note(page), ALL + " games, " + ALL + " reviewed.", "the visit after"); await page.close(); await ctx.close();
});

test("a game's date is the day it was played where you are", async t => {
  // chess.com's dates are UTC: a game started at 03:12 UTC on the 26th was played at 10:12 pm on the 25th in Lima.
  const g = read("games.json").games, late = g.findIndex(x => +x.key.slice(8, 10) < 5 && +x.key.slice(6, 8) > 1), k = g[late].key, two = n => String(n).padStart(2, "0");
  const row = page => page.locator("#games .game").nth(late).locator(".sub").textContent(), day = n => k.slice(0, 4) + "." + k.slice(4, 6) + "." + two(n);
  for (const [tz, d] of [["America/Lima", +k.slice(6, 8) - 1], ["UTC", +k.slice(6, 8)]]) {
    const page = await open(site, "", { tz }); t.ok((await row(page)).startsWith(day(d)), "in " + tz + " it says " + (await row(page)) + ", expected " + day(d)); await page.close();
  }
});

test("speed on a phone four times slower than this computer", async t => {
  let page = await open(site, "", { device: "iphone" }); const ctx = page.context(); await page.waitForTimeout(500); await page.close();
  page = await open(site, "", { context: ctx, before: async p => {
    const c = await p.context().newCDPSession(p); await c.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await p.addInitScript(() => { window.__long = []; new PerformanceObserver(l => l.getEntries().forEach(e => window.__long.push(Math.round(e.duration)))).observe({ entryTypes: ["longtask"] }); const iv = setInterval(() => { if (document.querySelector("#games .game")) { window.__first = Math.round(performance.now()); clearInterval(iv); } }, 20); });
  } });
  await page.waitForTimeout(2500); const boot = await page.evaluate(() => [window.__first, Math.max(...window.__long)]);
  await page.evaluate(() => { window.__long = [0]; location.hash = "#openings"; }); await page.waitForTimeout(3000);
  const op = await page.evaluate(() => Math.max(...window.__long));
  console.log("       first game on the screen at " + boot[0] + " ms, longest freeze " + boot[1] + " ms; opening Openings " + op + " ms");
  t.ok(boot[0] < 2500, "the first game shows within 2.5 s"); t.ok(boot[1] < 900, "no freeze over 0.9 s while loading"); t.ok(op < 600, "Openings opens without a freeze over 0.6 s"); await page.close(); await ctx.close();
});

if (require.main === module) (async () => { site = await serve(); const bad = await run(process.argv[2]); site.close(); process.exit(bad ? 1 : 0); })();
