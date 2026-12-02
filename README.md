# Rubik's Cube solver — v5 (@mcfury)

Entry for make.fun `rubiks-cube-solver-01-run-20261129`.

## Design

A driver (`main.ts`, original work) around the kit's two-phase solver
(`cube.mjs`, `twophase.mjs` — MIT, see `NOTICE`; the kit baseline,
byte-for-byte — the v3 heuristic move ordering is NOT used).

For every cube: solve it in three frames — the cube as given, and the cube
relabeled so a different pair of faces is the U/D axis (R/L, then F/B) —
each frame forward AND inverse (NISS), and keep the shortest solution.
Every solution is verified by replaying it on the original cube.

Budgets are fixed node counts (never the wall clock), so two executions
are byte-identical: home frame 25M nodes/direction, relabeled frames
3.125M nodes/direction.

## Deep pass (the v5 change)

Cubes still at >= 18 moves get one focused re-search in relabeled frame
o1 only, at `maxLength = best - 1`. Queue order is best-ascending. The
first queued cube gets 25M nodes/direction; the second gets 50M
nodes/direction; further cubes get 25M if nodes remain under the 150M
global cap. Total worst case is ~775M nodes — the same as v4 — so v5 is
never slower than v4 in nodes. See `BUILD_LOG.md` for the probe evidence
(frame o2 never yielded; o1 yields at 25M and at 50M) and the measured
scores.

## Measured (kit `grade-local`, process driver)

- Practice set: **734,101** (v4: 721,246), mean 18.2 moves, 10/10 answered.
- Four random 10-cube sets: 727,713 / 765,239 / 805,862 / 790,778 —
  identical to v4 on every one (no regression anywhere).

## Files

- `main.ts` — driver (original work for this entry)
- `cube.mjs`, `twophase.mjs` — kit two-phase solver (MIT, see NOTICE)
- `LICENSE`, `NOTICE`, `README.md`, `BUILD_LOG.md`
