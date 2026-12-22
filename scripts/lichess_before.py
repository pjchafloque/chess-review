"""The moves before each puzzle, for Blind tactics (Practice, on phones).

A puzzle in the Lichess database starts one move early, so on its own it can only hide one move. The database also
says which game a puzzle comes from. This asks Lichess for those games, finds the puzzle's position in each one and
keeps the moves that led to it.

Input: the file scripts/lichess_puzzles.py writes with --games, {puzzle id: game id}, and its p<band>.json files.

Output: <dir>/b<band>.json, {"v": 1, "band": 1500, "month": "2026-12", "p": [[id, fen, moves, before, rating, themes], ...]}
sorted by rating. fen is the position BEFORE moves before the puzzle; moves are that many moves of the game (the
last one is the opponent's move the puzzle starts with), then the solution. Puzzles that come up earlier than that
in their game, and games that can't be matched, are left out.

Usage: python scripts/lichess_before.py --dir data/lichess --games /tmp/games.json
"""
import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.request

import chess

BEFORE = 8                # moves kept before the solution
LOW, HIGH = 1000, 2300    # bands: about 600 to 2300 on chess.com's scale
URL = "https://lichess.org/api/games/export/_ids?moves=true&tags=false&clocks=false&evals=false&opening=false"
BATCH = 300               # the most Lichess takes at once


def fetch(ids):
    req = urllib.request.Request(URL, data=",".join(ids).encode(), method="POST", headers={
        "Accept": "application/x-ndjson", "Content-Type": "text/plain",
        "User-Agent": "chess-review (github.com/pjchafloque/chess-review)"})
    for k in range(5):
        try:
            with urllib.request.urlopen(req, timeout=300) as r:
                return [json.loads(x) for x in r.read().decode().splitlines() if x.strip()]
        except urllib.error.HTTPError as e:
            print(f"  Lichess answered {e.code}", flush=True)
            if e.code not in (429, 500, 502, 503, 504):
                raise
            time.sleep(65 if e.code == 429 else 10)
        except (OSError, ValueError) as e:
            print(f"  {e!r}", flush=True)
            time.sleep(10)
    raise SystemExit("Lichess didn't answer. Nothing written.")


def before(puzzle, san):
    """[id, fen, moves, before, rating, themes], or None when the puzzle isn't in the game or comes too early."""
    pid, fen, moves, rating, themes = puzzle
    parts = fen.split()
    ply = (int(parts[5]) - 1) * 2 + (parts[1] == "b")     # moves played before the puzzle's first position
    k = BEFORE - 1                                        # the opponent's move comes with the puzzle
    if ply < k or len(san) < ply:
        return None
    b, start, played = chess.Board(), None, []
    try:
        for i in range(ply):
            if i == ply - k:
                start = b.fen()
            m = b.push_san(san[i])
            if start is not None:
                played.append(m.uci())
    except ValueError:
        return None
    if b.fen().split()[:2] != parts[:2]:
        return None
    try:
        for u in moves.split():
            b.push(b.parse_uci(u))
    except ValueError:
        return None
    return [pid, start, " ".join(played) + " " + moves, BEFORE, rating, themes]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", required=True)
    ap.add_argument("--games", required=True)
    a = ap.parse_args()
    with open(a.games, encoding="utf-8") as fh:
        game_of = json.load(fh)
    bands = {}
    for band in range(LOW, HIGH + 1, 100):
        with open(os.path.join(a.dir, f"p{band}.json"), encoding="utf-8") as fh:
            bands[band] = json.load(fh)
    ids = sorted({game_of[p[0]] for d in bands.values() for p in d["p"] if p[0] in game_of})
    san, t0 = {}, time.time()
    for i in range(0, len(ids), BATCH):
        for g in fetch(ids[i:i + BATCH]):
            if g.get("variant", "standard") == "standard":
                san[g["id"]] = g.get("moves", "").split()
        if not san:
            sys.exit("Lichess sent no games. Nothing written.")
        print(f"{len(san):,} of {len(ids):,} games, {time.time() - t0:.0f} s", flush=True)
        time.sleep(1)
    out = {}
    for band, d in bands.items():
        rows = [before(p, san[game_of[p[0]]]) for p in d["p"] if game_of.get(p[0]) in san]
        out[band] = [r for r in rows if r]
        print(f"  {band}: {len(out[band])} of {len(d['p'])}")
        if len(out[band]) < len(d["p"]) // 2:
            sys.exit("Fewer than half of the puzzles could be matched. Nothing written.")
    for band, rows in out.items():
        with open(os.path.join(a.dir, f"b{band}.json"), "w", encoding="utf-8") as fh:
            json.dump({"v": 1, "band": band, "month": bands[band]["month"], "p": rows}, fh, separators=(",", ":"))


if __name__ == "__main__":
    main()
