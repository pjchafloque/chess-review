// Shared by the tests: a small web server for the site, Chrome with everything outside the site blocked,
// and the checks every page has to pass. Needs Playwright and Chrome (see README.md in this folder).
"use strict";
const fs = require("fs"), http = require("http"), path = require("path"), zlib = require("zlib");
const ROOT = path.join(__dirname, "..");
let pw;
for (const p of ["playwright", "playwright-core", "/opt/npm-tools/node_modules/playwright"]) { try { pw = require(p); break; } catch (e) {} }
if (!pw) { console.error("Playwright isn't installed: npm install --no-save playwright"); process.exit(2); }

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".mp3": "audio/mpeg", ".webmanifest": "application/manifest+json" };
// GitHub Pages sends an ETag and answers 304 when nothing changed; so does this. overrides: { "data/x.json": string }.
function serve(root = ROOT, overrides = {}) {
  const log = [];
  const srv = http.createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split("?")[0]).replace(/^\/+/, "") || "index.html", file = path.join(root, rel);
    if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
    let body;
    try { body = overrides[rel] != null ? Buffer.from(overrides[rel]) : fs.readFileSync(file); } catch (e) { log.push({ rel, status: 404, bytes: 0 }); res.writeHead(404); return res.end("404"); }
    const tag = '"' + zlib.crc32(body).toString(16) + "-" + body.length + '"';
    if (req.headers["if-none-match"] === tag) { log.push({ rel, status: 304, bytes: 0 }); res.writeHead(304, { ETag: tag }); return res.end(); }
    log.push({ rel, status: 200, bytes: body.length });
    res.writeHead(200, { "Content-Type": TYPES[path.extname(rel)] || "application/octet-stream", ETag: tag, "Cache-Control": "max-age=600" });
    res.end(body);
  });
  return new Promise(r => srv.listen(0, "127.0.0.1", () => r({ url: "http://127.0.0.1:" + srv.address().port + "/", log, overrides, close: () => srv.close() })));
}

let browser = null;
const launch = async () => browser || (browser = await pw.chromium.launch({ executablePath: process.env.CHROME || ["/usr/bin/google-chrome", "/opt/google/chrome/chrome"].find(f => fs.existsSync(f)) || undefined }));
// iphone: 393 x 852, the whole screen, since the site runs as a Home Screen app there.
const DEVICES = { iphone: { ...pw.devices["iPhone 15"], viewport: { width: 393, height: 852 } }, se: pw.devices["iPhone SE (3rd gen)"] || pw.devices["iPhone SE"], laptop: { viewport: { width: 1470, height: 830 } } };

// opts: device, dark, tz (time zone), storage (localStorage keys to start with), chesscom(route), github(route), context (reuse one)
async function open(site, hash, opts = {}) {
  const b = await launch();
  const ctx = opts.context || await b.newContext({ ...DEVICES[opts.device || "laptop"], colorScheme: opts.dark ? "dark" : "light", timezoneId: opts.tz, reducedMotion: opts.still ? "reduce" : "no-preference", serviceWorkers: "block" });
  if (!opts.context) {
    await ctx.route(u => !u.href.startsWith(site.url) && !/^(data|blob):/.test(u.href), route => {
      const u = route.request().url();
      if (/api\.chess\.com/.test(u) && opts.chesscom) return opts.chesscom(route);
      if (/(api\.github\.com|gist\.githubusercontent\.com)/.test(u) && opts.github) return opts.github(route);
      return route.abort();
    });
    await ctx.addInitScript(s => { for (const k in s) if (s[k] !== undefined && localStorage.getItem(k) == null) localStorage.setItem(k, JSON.stringify(s[k])); }, Object.assign({ "gr.music": false }, opts.storage));
  }
  const page = await ctx.newPage();
  page.errors = [];
  page.on("pageerror", e => page.errors.push(e.message));
  page.on("console", m => { if (m.type() === "error" && !/Failed to load resource|net::ERR_FAILED|CORS policy/.test(m.text())) page.errors.push("console: " + m.text()); });
  if (opts.before) await opts.before(page);
  await page.goto(site.url + "?debug" + (hash || ""));
  if (!opts.nowait) await loaded(page);
  return page;
}
// The games are in the list and the loading bar has finished.
const loaded = (page, n = 1000) => page.waitForFunction(n => document.querySelectorAll("#games .game").length > n && !document.getElementById("loadbar").classList.contains("on"), n, { timeout: 60000 });
// Go to a page by its address. Phones have more of them than the laptop's four: game, practice, punish, playout.
const tab = async (page, v) => { await page.evaluate(v => { location.hash = "#" + v; }, v); await page.waitForFunction(v => { const d = document.body.dataset; return d.page ? d.page === v : d.view === (v === "puzzles" ? "trainer" : v); }, v); await still(page); };
// The page has stopped sliding in or out.
const still = async page => { await page.waitForTimeout(150); await page.waitForFunction(() => !document.documentElement.dataset.slide); };

// Anything wider than the screen lets the page slide sideways.
const sideways = page => page.evaluate(() => {
  const w = document.documentElement.clientWidth, over = document.documentElement.scrollWidth - w; if (over <= 0) return null;
  const el = [...document.querySelectorAll("body *")].filter(e => e.offsetParent && e.getBoundingClientRect().right > w + 1).slice(0, 3).map(e => e.tagName.toLowerCase() + (e.id ? "#" + e.id : "") + "." + e.className);
  return over + " px wider than the screen (" + el.join(", ") + ")";
});
// One-line texts that end in "…" because they don't fit.
const cut = (page, sel) => page.evaluate(sel => [...document.querySelectorAll(sel)].filter(e => e.offsetParent !== null || getComputedStyle(e).position === "fixed").filter(e => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2).map(e => e.textContent.trim()), sel);

// Tap a move on a board, whatever its size and side.
async function play(page, el, uci) {
  for (const sq of [uci.slice(0, 2), uci.slice(2, 4)]) {
    const p = await page.evaluate(([el, sq]) => {
      const b = document.getElementById(el), r = b.getBoundingClientRect(), s = b.querySelector('[data-sq="' + sq + '"]');
      if (s) { const q = s.getBoundingClientRect(); return { x: q.x + q.width / 2, y: q.y + q.height / 2 }; } return { x: r.x, y: r.y };
    }, [el, sq]);
    await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(40);
  }
  if (uci[4]) await page.click("#" + el + ' .promo [data-p="' + uci[4] + '"]');
}

// A tiny test runner: test("name", async t => { t.ok(cond, "what should hold") }).
const tests = [];
const test = (name, fn) => tests.push({ name, fn });
async function run(only) {
  let bad = 0, n = 0;
  for (const { name, fn } of tests) {
    if (only && !name.toLowerCase().includes(only.toLowerCase())) continue;
    n++; const fails = [], t0 = Date.now();
    const t = { ok(c, what) { if (!c) fails.push(what); return !!c; }, same(a, b, what) { const x = JSON.stringify(a), y = JSON.stringify(b); return this.ok(x === y, what + ": got " + x + ", expected " + y); } };
    try { await Promise.race([fn(t), new Promise((_, no) => setTimeout(() => no(new Error("still not done after 3 minutes")), 180000).unref())]); } catch (e) { fails.push("stopped: " + (e.stack || e.message).split("\n").slice(0, 4).join(" | ")); }
    console.log((fails.length ? "FAIL " : "ok   ") + name + " (" + ((Date.now() - t0) / 1000).toFixed(1) + " s)");
    fails.forEach(f => console.log("       " + f)); if (fails.length) bad++;
  }
  if (browser) await browser.close();
  console.log(bad ? bad + " of " + n + " failed" : "All " + n + " passed");
  return bad;
}
module.exports = { ROOT, serve, open, loaded, tab, still, sideways, cut, play, test, run, launch, DEVICES };
