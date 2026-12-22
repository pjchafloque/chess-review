# Tests

    node tests/run.js            # everything
    node tests/smoke.js          # every tab, on an iPhone and a laptop size
    node tests/sync.js           # sync between devices, against a pretend GitHub
    node tests/smoke.js openings # only the tests with "openings" in their name

They need Node, Chrome and Playwright (`npm install --no-save playwright` if it isn't there). Each run serves
the site from this folder and blocks everything outside it, so nothing touches chess.com, GitHub or the real
sync file.
