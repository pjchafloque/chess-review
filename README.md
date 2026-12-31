# Chess review

Personal chess.com game review: https://pjchafloque.github.io/chess-review/

- `index.html` is the whole site. `CLAUDE.md` has the rules for changing it, and `tests/` checks it
  (`node tests/run.js`).
- Other people can use the site with their own chess.com username, no password (since December 24, 2026). A device
  that has never been here shows a welcome screen that asks for the name. Each username has its own saved data on the
  device, so nobody's games or progress mix; the username box (Settings on phones) switches. Only the owner's games
  come from `data/`. Another player's come from chess.com, newest first, up to 3,000, and Stockfish reviews them in
  their browser: the newest 20, older ones when they're opened, and the last 30 days while Insights is open. The rules
  are above `FRIEND_MAX` and under "players" in `index.html`.
- Progress can be kept in a file (Save a copy, Load a copy) or synced through a private gist. Loading a file merges it
  with what's on the device, the way Sync does.
- Phones (under 700 px) have their own layout: three tabs (Games, Practice, Insights), and pages that open over
  the whole screen with a Back button. `PAGES` in `index.html` lists them and their addresses (`#game`, `#puzzles`,
  `#punish`...), and `showView` puts one on the screen. Bigger screens keep the four tabs.
- Credits and licenses for everything the site uses (Stockfish, chess.js, the chess pieces, the music,
  Lichess data and ideas) are in `CREDITS.md`; the page links to it.
- `.github/workflows/update.yml` is asked to run every half hour (GitHub starts scheduled runs late and
  skips some). It downloads new chess.com games for `chaflox`; when there are any, it reviews them with
  Stockfish 19 at depth 18, two best lines per position (`scripts/update.py`), one machine per game, and
  saves them in `data/`. With nothing new it stops there.
- `data/games.json` and `data/analysis.json` have every game and review. The page reads the same thing from
  `data/parts/`, one file per month plus `index.json` with a hash for each: a device keeps the months it has
  and downloads only the ones that changed. A game is recognized by its start time and players, since
  chess.com changed its links in December 2026.
- Moves are graded like chess.com's Game Review: expected points (chance of winning, from Lichess's
  published win% curve) decide Best / Excellent / Good / Inaccuracy / Mistake / Blunder, with extra
  rules for Brilliant, Great, Miss, Book and Forced. The rules are written out above `computeGrade`
  in `index.html`.
- The Puzzles tab serves puzzles from the Lichess puzzle database (https://database.lichess.org/#puzzles,
  CC0) at five levels, from Beginner to Impossible, rated on chess.com's scale: untimed (Practice, with a
  stopwatch) or as 1 or 2-minute runs with a leaderboard for each clock and level. Try moves lets you play both
  sides from any point of a puzzle, with Stockfish. `.github/workflows/lichess-puzzles.yml` samples about
  1,000 well-tested puzzles per 100 rating points every month (`scripts/lichess_puzzles.py`) into
  `data/lichess/`; the page loads only the bands of the level you pick.
- Blind tactics (phones, in Practice) hides the last 1 to 8 moves before a puzzle: you read them, picture the
  position and solve it on a board that stays behind. The idea is from Listudy (https://listudy.org). The puzzles
  are about 100 points under your newest rapid rating, 200 at most. The same job keeps the moves before each puzzle
  (`scripts/lichess_before.py`, `data/lichess/b*.json`), which it gets from the Lichess games they come from.
- Blunder check (phones, in Practice) shows a position from one of your games and two moves, the blunder you played and
  Stockfish's move, and you pick the safe one. It uses the reviews and `data/tactics.json`, so it needs no job of its
  own. The ones you miss come back after 3 days, then once more after 10. The rules are above `kPool` in `index.html`.
- Gambits (phones, in Practice) teaches five gambits from both sides, playing them and beating them: learn a line with
  arrows, play it from memory on a schedule, then a game against Stockfish that starts in the gambit, where the other
  side plays what people rated 1300-1800 play while there are games to go by. The moves are in `data/gambits.json`,
  built by hand with `scripts/gambits.js` (which gambits, and which moves are fixed) and `scripts/gambit-notes.json` (the words). Help in those games is off, the eval
  bar, or Alerts (the bar, and a word when the other side makes a mistake); games with Alerts or a hint are counted apart. Hint works on every move: which piece,
  then the move and why.
- Two older sets from your own games, Win and Defend, have been hidden since December 5, 2026, and the updater
  stopped making them on December 22. Their code is still in the page, and the updater's part is in git
  before that date (`find_puzzles` in `scripts/update.py`).
- `engine/` holds Stockfish.js 19 Lite (single-threaded WebAssembly, GPLv3), which the page runs in the
  browser for Retry, exploring your own moves, and games the website hasn't reviewed yet.
- Book moves come from `scripts/openings.tsv`: the Lichess opening list
  (https://github.com/lichess-org/chess-openings, CC0) merged with eco.json
  (https://github.com/hayatbiralem/eco.json, MIT).
- The Openings tab trains `data/repertoire.json`, built by `scripts/repertoire.py` the way Chessbook builds
  a book: one move of yours per position (the move you usually play when Stockfish 19 rates it within
  0.35 pawns of its best, otherwise the move most players at your level choose, otherwise Stockfish's),
  and the replies people actually play, from Lichess rapid games between players rated 1300-1800
  (`scripts/lichess_sample.py`, the Lichess database is CC0) blended with your own opponents' moves.
  It keeps positions you reach at least once in 500 games; the page cuts it at the size you pick.
  Each of your moves is a flashcard scheduled with FSRS-4.5. `.github/workflows/book.yml` rebuilds the
  book every Monday with your newest games (Stockfish results are cached in `data/repertoire-evals.json`).
  The one-line plans shown in the tab are in `scripts/repertoire-notes.tsv`.
- Explanations: the coach explains every inaccuracy, mistake and blunder in words worked out from the
  Stockfish lines and checked on the board (what your move allowed, what the better move does, and the
  pattern when there is one: fork, pin, skewer, discovered attack, hanging or trapped piece, removing
  the defender, back-rank or smothered mate, promotion). The pattern definitions follow Lichess's
  puzzle tagger (https://github.com/ornicar/lichess-puzzler, `tagger/cook.py`). Code: the
  "move explanations" section of `index.html`.
- Sounds: the move sounds are synthesized in the page (no files). The background music in `music/` is
  Erik Satie's Gymnopédie No. 1 and No. 3 (1888, public domain), from the Mutopia Project's
  public-domain editions typeset by Evin Robertson, played on the Salamander Grand Piano samples by
  Alexander Holm (CC BY 3.0, https://creativecommons.org/licenses/by/3.0/) and rendered by
  `scripts/music/`. See `music/README.md`.
- Opening a game shows a summary first (result, both accuracies, the move where it turned). Start review
  goes to the last book move and the coach's Next key moment button takes it from there, like chess.com.
- The page checks chess.com for new games itself whenever you open it or come back to it, adds them
  with a dot in the game list, opens the newest one if you haven't picked a game, and reviews it with
  Stockfish in the browser until the next update brings the deeper review.
  chess.com can go on sending an old copy of the month after a game ends. The page compares it with the end time in
  chess.com's stats, asks for the month's PGN file if a game is missing, and says so and retries if that's old too.
- Moving pieces: tap a piece and then a square, or press and drag. Pieces slide when you step through a
  game (not with Reduce Motion on), and a pawn reaching the last rank asks which piece it becomes.
- Insights (your games of the last 30 days): wins you let slip (games where you were +6 or better and didn't win, each with Play it out:
  that position against Stockfish at the strength you pick, with the time you really had left; the clock can be
  turned off), where your blunders happen by move number,
  your score with each opening, and the tactics you miss and walk into most. The tactics come from
  `data/tactics.json`, which `scripts/tactics.js` builds after each update with the page's own
  explanation code (chess.js 0.10.3, BSD-2-Clause, is vendored in `scripts/vendor/` for it).
