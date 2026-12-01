# Rubik's Cube solver — make.fun entry

Solves every cube of a set (10 scrambled 3x3x3 cubes) as short as possible in
the half-turn metric, within one 60-second wall budget for the whole set.

## How it works

`main.ts` drives the kit's two-phase solver (`cube.mjs`, `twophase.mjs` —
Kociemba's algorithm as cubejs implements it, MIT, see NOTICE). For every
cube it searches in **three frames** and keeps the shortest solution:

1. **Home frame**: solve the cube as given, and solve its inverse (then
   invert that solution back). The inverse is a different state for the same
   subgroup search, so it often finds a shorter two-phase solution than the
   forward search alone.
2. **Relabeled frames**: solve the cube with a different pair of faces as the
   U/D axis — R/L as U/D, then F/B as U/D — again forward and inverse. A
   different U/D axis means a different phase-1 subgroup, so each frame
   explores a genuinely different part of the solution space. The relabeling
   is done at the colour level (rotate the facelet string in 3D, then rename
   colours so the centres are standard again), and every mapped-back solution
   is verified by replaying it on the original cube.

Each search gets a fixed **node budget** (25,000,000 nodes per search in the
home frame, 3,125,000 in each relabeled frame), never a time budget — so the
program is fully deterministic (the two grading runs produce byte-identical
outputs) and the whole set finishes in ~38 s at most.

One refinement on top of the plain three-frame search:

- **Targeted deep pass**: after the base search, cubes still at 18 moves or
  longer get a focused re-search in the two relabeled frames at
  `maxLength = best - 1` with 25,000,000 nodes per direction, drawing from a
  global 150,000,000-node cap (cubes closest to par first). The focused
  `maxLength` means the budget is spent only on shorter solutions. The
  two-phase core itself is the kit baseline byte-for-byte — the heuristic
  move ordering tried in v3 was reverted because it regressed on a fresh
  random set.

On the kit's practice set this scores **721,246** (mean 18.4 moves; the
house baseline, first solution ≤ 22 moves, scores 564,967) — the same as v2:
with the unordered core the deep pass finds nothing on the practice set (the
hidden 16-move solution for i003 needs 50M nodes per direction to be found
without the ordering). On five random 10-cube sets drawn the same way the
competition draws them it scored 727,713 / 765,239 / 774,465 / 824,510 /
811,908, against v2's 714,858 / 765,239 / 774,465 / 816,855 / 811,908 — no
regression anywhere, two small gains (i006 18→16 on the first set, i004
18→17 on the fourth). **v4 does not beat v2 on the practice set and costs
~8 s more wall, so v2 remains the entry to submit; v4 is kept as a measured
variant, not a replacement.**

## Run

```sh
MAKEFUN_INPUT_DIR=<input> MAKEFUN_OUTPUT_DIR=<output> node main.ts
```

Reads `<input>/<id>/cube.txt`, writes `<output>/<id>/solution.txt` (moves
separated by spaces, e.g. `R U R' U2`). Node 22+, no dependencies, no
network, no environment reads besides the two directories above.
