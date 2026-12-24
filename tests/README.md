# Tests

    node tests/run.js            # everything
    node tests/smoke.js          # every tab, on an iPhone and a laptop size
    node tests/sync.js           # sync between devices, against a pretend GitHub
    node tests/friends.js        # other players: the welcome screen, their games and reviews, progress in a file
    node tests/loading.js        # first visit, return visit, new games, old saved data, and how long it freezes
    node tests/board.js          # dragging, promotions, Play it out
    node tests/words.js          # the coach's sentences against the board ("all" for every game; needs only Node)
    node tests/replay.js         # the quick replay against chess.js ("all" for every game; needs only Node)
    node tests/smoke.js openings # only the tests with "openings" in their name

They need Node, Chrome and Playwright (`npm install --no-save playwright` if it isn't there). Each run serves
the site from this folder and blocks everything outside it, so nothing touches chess.com, GitHub or the real
sync file.
