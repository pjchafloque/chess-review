# PChess: rules for changing this repo

Pablo's chess review site. `index.html` is the whole page, `scripts/` runs in GitHub Actions, `data/` is written
by those jobs. How each part works is in `README.md`.

## Rules

- Change only what needs changing. Never rewrite `index.html` in full.
- Phone requests change only the phone layout (under 700px). The laptop stays as it is unless he says so.
- If a change alters how the site looks, show him a before and after and wait for his yes.
- One commit per fix, so a bad one can be undone alone.
- No scripts from other sites. New outside code, data or sounds go in `CREDITS.md`.

## Before pushing

    node tests/run.js

About 6 minutes. While working, run one part: `node tests/smoke.js puzzles`. `tests/README.md` lists them all.
Then `git fetch` and rebase on `origin/main` (the update job commits often). A push to `main` is live in a
minute or two; his phone can show the old page for about 10 minutes.

## Traps

- `scripts/tactics.js` cuts code out of `index.html` by its section comments, and one cut ends at
  `function parseGame`. That function looks unused. Don't delete it, and don't rename the section comments.
- The security policy at the top of `index.html` blocks every other host. Add a new one there.
- What a device stores: one IndexedDB record per game (`recKey`), and which months it has (`parts`). If `mergeSite`
  starts storing something new, raise `PART_FMT` so every month is read again.
- The site has other users. Saved keys go through `store` or `NS`, never a bare `"gr."`, and anything that reads
  `data/` made from Pablo's games needs a `MINE` check. `node tests/friends.js` checks that players don't mix.
- `data/parts/` is written by `write_parts` in `scripts/update.py`. Don't edit it by hand. To rebuild it, run
  `MODE=merge python scripts/update.py` (needs python-chess).
- A sync that can't read the saved copy must never save (`readRemote`). It would erase the other device's progress.
- `gh workflow run` fails in Claude sessions. Use
  `gh api -X POST repos/pjchafloque/chess-review/actions/workflows/update.yml/dispatches -f ref=main`.
