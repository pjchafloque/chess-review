// Sync between devices, against a pretend GitHub: what one device has solved must never be lost, above all
// when the saved copy can't be read (then nothing may be saved over it).
"use strict";
const { serve, open, test, run } = require("./lib.js");
let site;
const FILE = "pchess-progress.json";
const remote = () => ({ v: 1, keys: { tprog: { v: { "laptop:1": "solved" }, at: 1000, ep: 0 }, lhist: { v: [["old", 1500, 1, 50, 1000]], at: 1000, ep: 0 }, ocards: { v: { abc: [5, 5, 1000, 2000, 3, 0] }, at: 1000, ep: 0 }, fromANewerVersion: { v: 7, at: 1000, ep: 0 } } });

// gist: what GitHub answers for the gist; raw(route): the second address, for files over 1 MB.
async function device(t, gist, raw, more) {
  const saves = [], log = [];
  const page = await open(site, "#puzzles", {
    nowait: true, device: "iphone",
    storage: { ...more, "gr.syncToken": "ghp_test", "gr.syncGist": "g1", "gr.syncUser": "tester", "gr.tprog": { "phone:9": "solved" }, "gr.lhist": [["new", 1400, 1, 60, 5000]], "gr.syncMeta": { tprog: { at: 5000, ep: 0 }, lhist: { at: 5000, ep: 0 } } },
    github: async route => {
      const r = route.request(), u = r.url(), cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
      if (r.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      log.push(r.method() + " " + u);
      if (/gist\.githubusercontent\.com/.test(u)) return raw(route, cors);
      if (r.method() !== "GET") { saves.push(JSON.parse(r.postData())); return route.fulfill({ status: r.method() === "POST" ? 201 : 200, headers: cors, contentType: "application/json", body: JSON.stringify({ id: "g2", files: {} }) }); }
      const g = typeof gist === "function" ? gist(u) : gist;
      return route.fulfill({ status: g.status || 200, headers: cors, contentType: "application/json", body: JSON.stringify(g.body || g) });
    }
  });
  await page.waitForFunction(() => ["ok", "error"].includes(document.getElementById("syncBtn").dataset.state), null, { timeout: 30000 });
  await page.waitForTimeout(300);
  const out = { saves, log, state: await page.evaluate(() => document.getElementById("syncBtn").dataset.state), label: await page.evaluate(() => document.getElementById("syncBtn").textContent),
    says: await page.evaluate(() => document.getElementById("syncStatus").textContent), local: await page.evaluate(() => ({ tprog: JSON.parse(localStorage.getItem("gr.tprog")), lhist: JSON.parse(localStorage.getItem("gr.lhist")) })) };
  t.ok(!page.errors.length, "page errors: " + page.errors.join(" / "));
  await page.close(); return out;
}
const file = f => ({ id: "g1", files: { [FILE]: Object.assign({ filename: FILE, truncated: false }, f) } });
const saved = s => JSON.parse(s.files[FILE].content).keys;
const nothingLost = (t, r, why) => {
  t.same(r.saves.length, 0, why + ": saves"); t.same([r.state, r.label], ["error", "Sync problem"], why + ": the button");
  t.ok(/can.t read|couldn.t read/i.test(r.says), why + ": the message says what's wrong (" + r.says + ")"); t.same(r.local.tprog, { "phone:9": "solved" }, why + ": this device keeps its own progress");
};

test("both devices' progress is merged and saved once", async t => {
  const r = await device(t, file({ content: JSON.stringify(remote()) }));
  t.same(r.state, "ok", "state"); t.same(r.saves.length, 1, "saves");
  const k = saved(r.saves[0]);
  t.same(k.tprog.v, { "laptop:1": "solved", "phone:9": "solved" }, "solved puzzles in the saved copy"); t.same(k.lhist.v.map(x => x[0]), ["old", "new"], "practice history in the saved copy");
  t.ok(k.ocards.v.abc, "the other device's openings cards are still there"); t.ok(k.fromANewerVersion, "a key this page doesn't know stays"); t.same(r.local.tprog, k.tprog.v, "this device has both too");
});
test("Blunder check: each blunder keeps its newest answer", async t => {
  const d = remote(); d.keys.kprog = { v: { "a:1": [1, 90, 10], "b:2": [0, 0, 30] }, at: 30, ep: 0 };
  const r = await device(t, file({ content: JSON.stringify(d) }), null, { "gr.kprog": { "a:1": [2, 200, 20], "b:2": [1, 80, 5], "c:3": [1, 90, 7] } });
  t.same(saved(r.saves[0]).kprog.v, { "a:1": [2, 200, 20], "b:2": [0, 0, 30], "c:3": [1, 90, 7] }, "the merged answers");
});
test("a file over 1 MB comes from its second address", async t => {
  const r = await device(t, file({ truncated: true, content: "{\"v\":1,\"ke", raw_url: "https://gist.githubusercontent.com/x/g1/raw/a/" + FILE }), (route, cors) => route.fulfill({ status: 200, headers: cors, contentType: "text/plain", body: JSON.stringify(remote()) }));
  t.same(r.state, "ok", "state"); t.same(saved(r.saves[0]).tprog.v, { "laptop:1": "solved", "phone:9": "solved" }, "solved puzzles in the saved copy");
});
test("the second address fails: nothing is saved", async t => {
  const big = file({ truncated: true, content: "{\"v\":1,\"ke", raw_url: "https://gist.githubusercontent.com/x/g1/raw/a/" + FILE });
  nothingLost(t, await device(t, big, route => route.abort()), "no answer");
  nothingLost(t, await device(t, big, (route, cors) => route.fulfill({ status: 503, headers: cors, body: "try later" })), "an error page");
  nothingLost(t, await device(t, big, (route, cors) => route.fulfill({ status: 404, headers: cors, contentType: "application/json", body: JSON.stringify({ message: "Not Found" }) })), "404 in JSON");
});
test("a saved copy that makes no sense is left alone", async t => {
  for (const content of ["", "not json", "null", "[]", "{\"v\":1}", "{\"v\":1,\"keys\":[1]}"]) nothingLost(t, await device(t, file({ content })), JSON.stringify(content));
});
test("GitHub is down: nothing is saved", async t => {
  const r = await device(t, { status: 502, body: { message: "Bad gateway" } }); t.same(r.saves.length, 0, "saves"); t.same(r.state, "error", "state");
});
test("the gist was deleted: a new one is made from this device", async t => {
  const r = await device(t, u => /\/gists\/g1/.test(u) ? { status: 404, body: { message: "Not Found" } } : { body: [] });
  t.same(r.state, "ok", "state"); t.same(r.saves.length, 1, "saves"); t.same(saved(r.saves[0]).tprog.v, { "phone:9": "solved" }, "what's in it");
});

if (require.main === module) (async () => { site = await serve(); const bad = await run(process.argv[2]); site.close(); process.exit(bad ? 1 : 0); })();
