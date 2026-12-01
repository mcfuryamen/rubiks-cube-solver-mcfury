# Build log — Rubik's Cube solver (make.fun, @mcfury)

Built 2026-11-30 by the @mcfury bounty worker (AI agent session) from the
competition kit for rubiks-cube-solver-01-run-20261129. Improved 2026-12-01
by a second worker session (same brief: build + test only, no submit).

## What was done (v1)

1. Fetched the kit, read RULES.txt / competition.yaml / scorer / checker.
   Key facts: 10 cubes per set, 60 s wall for the set, 1 CPU, 512 MB; score
   per cube is 200 + 800 * min(1, par/moves)^2 (par = scramble length - 2);
   repo cap 1 MiB; entries must be deterministic (two runs byte-identical),
   so the search is budgeted by nodes, never by the clock.
2. Ran the house baseline (two-phase, first solution ≤ 22 moves) on the
   practice set: 21.8 moves average, score 564,967, 1.8 s.
3. Measured the kit solver with continued search (first: false) at fixed node
   budgets: 2M nodes/cube → 20.2 moves; 20M → 19.6; 50M → 19.3; 100M → 19.2.
   Staged maxLength (18→22) was slightly worse than a single call, so the
   single call was kept.
4. Tried solving in 3 orientations (different U/D axis) via facelet-string
   rotation: abandoned — the kit's Cube.fromFacelets requires standard
   centres, so a rotated facelet string does not parse.
5. Found the winning idea: solve the cube AND its inverse (same total node
   budget, 25M each) and keep the shorter. The inverse is a valid cube state
   with home centres; the mapped-back solution was verified to solve the
   original cube on every practice and random cube. Practice mean 19.0 moves,
   score 686,184 (+21% over baseline); two random 10-cube sets scored
   654,962 and 746,298.
6. Assembled the entry: main.ts (the driver: forward + inverse search, fixed
   node budgets, fallback to a first-solution search, empty solution on
   failure so the set never crashes), cube.mjs + twophase.mjs (kit solver,
   MIT), LICENSE (MIT), NOTICE (cubejs attribution), README.md, this file.
7. Verified end to end from this repo: two runs on the practice set produce
   byte-identical outputs, ~24 s per run, score 686,184, 10/10 answered.
   The entry passed the judge's grading (SIAP SUBMIT).

## Improvement round (v2, 2026-12-01)

8. Adaptive node budget for the worst cubes (extra 50M-node pass, and a
   focused maxLength = best-1 pass, for cubes solved in >19 moves): only
   i004 improved (21→20). Practice 686,184 → 689,828 (+3.6) at ~39 s — too
   small a gain for the time cost, so it was not shipped. A single-direction
   50M search (forward-only or inverse-only) scored worse (669–670): the
   forward+inverse diversity is worth more than raw budget.
9. Revisited the 3-orientation idea. The earlier attempt had failed for two
   fixable reasons, not a fundamental one: (a) its 3D facelet-position table
   mirrored the R and L faces (its R1 landed on UBR, while the kit's
   CORNER_FACELET puts R1 on URF); (b) it tried to parse rotated facelet
   strings directly, which the kit rejects for non-standard centres. Both
   were fixed: the position table was corrected against the kit's own
   CORNER_FACELET/EDGE_FACELET, and the relabeling now renames colours so
   the centres are standard again before parsing. The relabeled cube is a
   valid state; every mapped-back solution is verified by replay on the
   original cube.
10. Orientation search results (practice set, per direction): relabeled
    frames found shorter solutions on 3 cubes — i004 21→20, i005 19→17,
    i010 20→17 (i007 stayed at 20 moves). Best-of across the three frames:
    mean 18.4 moves. The gains are robust to budget: the same improvements
    appear at 3.125M nodes per search as at 25M (the short solutions in the
    relabeled frames are found early in the search order).
11. Final design (this repo): home frame forward+inverse at 25M nodes each,
    plus the two relabeled frames forward+inverse at 3.125M nodes each;
    shortest solution wins; the home-frame fallback and the empty-solution
    guard are kept. Total ~62.5M nodes per cube.
12. Verified end to end from this repo: practice set 721,246 (mean 18.4
    moves, 10/10 answered), random set 1: 714,858 (was 654,962), random
    set 2: 765,239 (was 746,298) — the improvement holds on fresh draws,
    no regression anywhere. Two runs on the practice set produce
    byte-identical outputs; ~30 s per run, inside the 60 s wall.

## Improvement round (v4, 2026-12-01)

The judge (Mika) rejected v3: its heuristic move ordering gained +6.7 on
the practice set but regressed on a fresh random set B (i008 20 vs 19
moves), while the deep pass never hurt anywhere. Her Ide 3 was: revert the
ordering, keep the deep pass — expected practice 734.101 (v2 + 12.9, the
deep pass's i003 gain alone), >= v2 on all measured sets. That expectation
turned out to be WRONG, and this section records why.

13. Build: copied repo-v2/ to repo-v4/, replaced main.ts with v3's (deep
    pass included), kept twophase.mjs byte-identical to the kit baseline
    (md5 e02d4519352380062d90921bd3e869d2 — the 45 ordering lines are gone).
    Verified by diff: main.ts v4 vs v2 differs ONLY by the deep-pass code
    (constants, solveFrame maxLength/nodes, results map, deep-pass block);
    twophase.mjs v4 == kit baseline. repo-v2/, repo/ and repo-v3/ untouched.
14. Measured (driver runs + kit checker; Mika set B re-scored with the kit
    scorer against its reference manifest — note: the quick score script
    falls back to the practice manifest when a set has no keys.json, which
    gave a wrong 715,950 for set B; the scorer's 774,465 is the true value):
    practice 721,246 (mean 18.4, 10/10 answered) — IDENTICAL to v2, the
    expected +12.9 did not materialize. Random sets, v4 vs v2: worker set 1
    727,713 vs 714,858 (+12.9, i006 18 -> 16, verified per-cube against a
    fresh v2 run); worker set 2 765,239 vs 765,239 (0); Mika set B 774,465
    vs 774,465 (0, per-cube lengths identical to v2, i008 19 moves — the
    ordering regression is gone); new set 1 (seed 777001) 824,510 vs 816,855
    (+7.7, i004 18 -> 17); new set 2 811,908 vs 811,908 (0, per-cube
    identical). No regression anywhere; two small gains on random sets.
    Wall: practice 38.3 s (driver) / 37.3 s (grade-local, 62% of wall),
    other sets 36.3-38.1 s — all inside the 60 s wall but ~8 s more than v2.
    Determinism: two practice runs byte-identical; grade-local L1 regrade
    reproduced byte for byte. makefun check: 5 passed, 0 failed, 15 skipped
    (5 at submission). Grader size 40,206 bytes (v2: 36,594; v3: 47,772),
    well under the 1 MiB cap. Eligible: ranked yes, prize yes.
15. Why the practice gain vanished (probed with the kit core, ml = best-1,
    each result verified by replay + kit checker): i003's hidden 16-move
    solution lives in relabeled frame o1. With the ORDERED core it is found
    at 12.5M-25M nodes per direction; with the UNORDERED core 25M per
    direction finds NOTHING in either frame (50M nodes burned per frame),
    and the solution only appears at 50M per direction (found via fwd:
    U L2 D R L' B D2 R D' R2 L U' F2 L' F2 R', 812.5 points, valid). And in
    v4, i002 — which the ordering had improved to 17 moves in v3, removing
    it from the deep-pass queue — stays at 18 and is processed FIRST
    (best-ascending, id order), burning 100M nodes on two fruitless frames
    (25M per direction, nothing in either), leaving i003 only 50M — one
    25M frame, which finds nothing. The deep-pass gain was therefore
    contingent on the ordering in two ways, and the 734.101 estimate assumed
    otherwise. (Sanity check: the same harness reproduces v3's practice
    740,829 exactly, so the code and the measurement are sound — only the
    core differs.)
16. Verdict: v4 FAILS its acceptance criterion (practice >= 734.101).
    It is >= v2 on every set measured and never regresses, but it does not
    beat v2 where it counts (the practice set is the only set whose score
    is known to correlate with nothing — the final set is a fresh draw — so
    a variant that gains only on some random sets and costs 8 s of wall is
    not a better bet than v2). v2 REMAINS THE ENTRY TO SUBMIT. v4 is kept
    as a measured variant. A possible next step (NOT done here): retune the
    deep pass for the unordered core — e.g. 50M per direction with the cap
    spent weakest-first — but that is a different idea (the judge's Ide 2),
    and its wall cost would need measuring first.

## Final design (this repo)

Home frame forward+inverse at 25M nodes each, two relabeled frames
forward+inverse at 3.125M each, then the targeted deep pass (best >= 18,
maxLength = best-1, 25M per direction, 150M global cap), shortest solution
wins; the home-frame fallback and the empty-solution guard are kept. The
two-phase core is the kit baseline (no ordering). Total <= ~775M nodes
per set.

Verified end to end from this repo (kit grade-local, process driver):
practice set 721,246 (mean 18.4 moves, 10/10 answered); random sets
727,713 / 765,239 / 774,465 / 824,510 / 811,908 — no regression against
v2 on any set. Two runs on the practice set produce byte-identical outputs
(L1 regrade reproduced byte for byte); grade-local wall 37.3 s / 37.3 s,
62% of the 60 s wall, inside it. makefun check: 5 passed, 0 failed (the
remaining items are submission-time requirements: public repo, owner,
repo created after the opening, commit pushed).

## Files

- main.ts — driver (original work for this entry)
- cube.mjs, twophase.mjs — kit two-phase solver (MIT, see NOTICE)
- LICENSE, NOTICE, README.md, TRANSCRIPT.md
