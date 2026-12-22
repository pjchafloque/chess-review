// Runs every test file in this folder, one after the other.
"use strict";
const fs = require("fs"), path = require("path"), { spawnSync } = require("child_process");
const files = fs.readdirSync(__dirname).filter(f => f.endsWith(".js") && !["run.js", "lib.js"].includes(f)).sort();
let bad = 0;
for (const f of files) { console.log("== " + f); if (spawnSync(process.execPath, [path.join(__dirname, f)], { stdio: "inherit" }).status) bad++; }
console.log(bad ? "\n" + bad + " of " + files.length + " test files failed" : "\nEverything passed");
process.exit(bad ? 1 : 0);
