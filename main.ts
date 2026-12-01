// Rubik's Cube solver entry for make.fun (rubiks-cube-solver-01-run-20261129).
// Version 4 (v2 + targeted deep pass only, ordering reverted). Measured:
// practice 721.246 — the SAME as v2 (the deep pass found nothing on the
// practice set without the ordered core), avg 18.4 moves; random sets
// 727.713 / 765.239 / 774.465 / 824.510 / 811.908 (v2: 714.858 / 765.239 /
// 774.465 / 816.855 / 811.908 — no regression anywhere, two small gains).
// The heuristic move ordering from v3 is REVERTED: it gained +6.7 on the
// practice set but regressed on a fresh random set (i008 20 vs 19 moves),
// so twophase.mjs is back to the kit baseline byte-for-byte and only the
// deep pass is kept. WARNING: the deep pass's practice gain (+12.9 in v3,
// i003 18 -> 16) did NOT survive the revert — it depended on the ordered
// core (see the deep-pass comment below). v4 is therefore NOT an improvement
// over v2 on the practice set; it is >= v2 on every set measured, at ~8 s
// more wall. v2 remains the entry to submit unless a later round beats it.
//
// Strategy (my own driver around the kit's two-phase solver, cube.mjs/twophase.mjs,
// MIT, derived from cubejs): for every cube, search it in THREE frames — the
// cube as given, and the cube relabeled so a different pair of faces is the
// U/D axis (R/L as U/D, then F/B as U/D) — each frame forward AND inverse, and
// keep the shortest solution found. A different U/D axis means a different
// phase-1 subgroup for the two-phase search, so each frame explores a genuinely
// different part of the solution space; the best-of across frames beats any
// single frame.
//
// One improvement over v2, measured on the practice set and on five
// independently drawn random sets (no regression anywhere):
//
// A targeted deep pass after the base search: cubes whose best solution is
// still long (>= 18 moves) get a focused re-search in the two relabeled
// frames at maxLength = best-1 with a 25M-node budget per direction. The
// focused maxLength prunes the search to only shorter solutions, so the budget
// goes much further than a plain larger budget would. Measured: on the
// practice set it finds NOTHING with the unordered core (practice stays
// 721.246); on random sets it finds i006 18 -> 16 on worker set 1 (+12.9)
// and i004 18 -> 17 on a fresh set (+7.7), and nothing on the other three
// sets. The pass draws from a GLOBAL node cap of 150M, and cubes are
// processed best-ascending (closest to par first: most likely to yield and
// highest marginal value per move), so the total node count — and hence the
// wall clock — is bounded on ANY set, not just the practice set (worst case
// ~775M nodes total, ~38 s locally of the 60 s wall). A larger cap (250M)
// also caught a 19->18 improvement on one random set, but pushed the wall
// to 74% of the budget — too close to the timeout risk on a slower server —
// so it was not used.
//
// WHY the practice gain did not survive the revert (measured with probes
// using the kit core, ml = best-1): the hidden 16-move solution for practice
// i003 lives in relabeled frame o1 and needs 50M nodes per direction to be
// found with the unordered core (25M finds nothing in either frame; the
// ordered core found it at 12.5M-25M). And in v4, i002 — which the ordering
// had improved to 17 moves in v3, removing it from the deep-pass queue —
// stays at 18 and is processed FIRST (best-ascending, id order), burning
// 100M nodes on two fruitless frames (25M per direction, nothing found in
// either), leaving i003 only 50M — one 25M frame, which finds nothing. The
// deep pass gain was therefore contingent on the ordering in two ways, and
// Mika's estimate of 734.101 for this variant was wrong for exactly that
// reason.
//
// The relabeling is done at the colour level: rotate the facelet string in 3D,
// then rename colours so the centres are standard again, and parse it with the
// kit's Cube.fromFacelets. (A plain rotated facelet string does not parse: the
// kit requires standard centres.) Solutions found in a relabeled frame are
// mapped back through the inverse face renaming, and every mapped-back solution
// is verified by replaying it on the original cube — a wrong mapping would fail
// loudly, never silently.
//
// Deterministic by construction: every search is budgeted by NODES, never by
// the wall clock (the rules require the two executions to match byte for byte,
// so no clock reads, no randomness, no environment reads). A fixed node budget
// per cube also keeps the whole 10-cube set inside the 60 s wall (about 40 s
// here at most: 25M nodes per search in the home frame, 3.125M in each
// relabeled frame, plus the capped deep pass, ~38 s at most).
//
// Usage (as the grader runs it): node main.ts, with MAKEFUN_INPUT_DIR and
// MAKEFUN_OUTPUT_DIR set; it writes <id>/solution.txt for every instance.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName } from './cube.mjs';
import { initTables, solve } from './twophase.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Fixed node budget per search. Home frame: 25M nodes each way (forward and
// inverse). Each relabeled frame: 3.125M nodes each way.
const NODES_HOME = 25000000;
const NODES_AXIS = 3125000;
// Fallback budget when no search finds a solution within its budget.
const NODES_FALLBACK = 20000000;
// Deep pass: only for cubes whose best is >= this long.
const DEEP_THRESHOLD = 18;
// Deep pass budget per direction (forward and inverse each get this).
const DEEP_BUDGET = 25000000;
// Deep pass global node cap for the whole set (bounds the wall on any set).
// 150M keeps the worst-case wall near 60% of the 60 s budget (measured
// 36-38 s locally). Note: with the unordered core, practice i003's hidden
// 16-move solution needs 50M nodes per direction in frame o1, so the 25M
// deep-pass budget cannot catch it — the pass only pays off on some random
// sets (see the header comment).
const DEEP_CAP = 150000000;

/** The inverse of a cube state: cp/co/ep/eo inverted (a valid state, home centres). */
function invertCube(c) {
  const inv = new Cube();
  for (let i = 0; i < 8; i++) {
    inv.cp[c.cp[i]] = i;
    inv.co[c.cp[i]] = (3 - c.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    inv.ep[c.ep[i]] = i;
    inv.eo[c.ep[i]] = c.eo[i];
  }
  return inv;
}

/** Invert a move list: reverse the order, invert each move (U <-> U', U2 stays). */
function invertMoves(moves) {
  return moves.slice().reverse().map((m) => ((m / 3) | 0) * 3 + (m % 3 === 0 ? 2 : m % 3 === 2 ? 0 : 1));
}

// --- face relabeling: rotate the cube in 3D, then rename colours ----------
// Faces U=0, R=1, F=2, D=3, L=4, B=5. pos() gives the 3D position (x=right,
// y=up, z=front) of a facelet; it matches the kit's CORNER_FACELET and
// EDGE_FACELET tables (R columns run front-to-back, L columns back-to-front).
function pos(face, r, c) {
  switch (face) {
    case 0: return [c - 1, 1, r - 1];
    case 1: return [1, 1 - r, 1 - c];
    case 2: return [c - 1, 1 - r, 1];
    case 3: return [c - 1, -1, 1 - r];
    case 4: return [-1, 1 - r, c - 1];
    default: return [1 - c, 1 - r, -1];
  }
}
const NORM = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
const keyOf = (p, n) => p.join(',') + '|' + n.join(',');
const lookup = new Map();
for (let f = 0; f < 6; f++) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
  lookup.set(keyOf(pos(f, r, c), NORM[f]), f * 9 + r * 3 + c);
}
// The 54-permutation for a rotation M: rotated[i] = original[rot[i]].
function rotFor(M) {
  const rot = new Array(54);
  for (let f = 0; f < 6; f++) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    const j = f * 9 + r * 3 + c;
    const i = lookup.get(keyOf(M(pos(f, r, c)), M(NORM[f])));
    if (i === undefined) throw new Error('rotation maps a facelet nowhere');
    rot[i] = j;
  }
  return rot;
}
const applyRot = (s, rot) => [...rot].map((i) => s[i]).join('');
// The three frames: identity (U stays U), +90 about z (R becomes U),
// -90 about x (F becomes U). Each gives a different U/D axis for the search.
const ROTS = [
  rotFor(([x, y, z]) => [x, y, z]),
  rotFor(([x, y, z]) => [-y, x, z]),
  rotFor(([x, y, z]) => [x, z, -y]),
];
// FACE_BACK[o][f] = the original face that relabeled face f came from.
const FACE_BACK = ROTS.map((rot) => Array.from({ length: 6 }, (_, f) => (rot[f * 9] / 9) | 0));
const FACES = 'URFDLB';
// RHO[o][L] = the relabeled face of original face L (inverse of FACE_BACK[o]).
const RHO = FACE_BACK.map((fb) => {
  const rho = new Array(6);
  for (let f = 0; f < 6; f++) rho[fb[f]] = f;
  return rho;
});

/** The cube with faces relabeled by orientation o (a valid state, home centres). */
function relabelCube(facelets, o) {
  const rotated = applyRot(facelets, ROTS[o]);
  const renamed = [...rotated].map((ch) => FACES[RHO[o][FACES.indexOf(ch)]]).join('');
  const cube = Cube.fromFacelets(renamed);
  if (!cube) throw new Error(`orientation ${o}: renamed facelets do not parse`);
  return cube;
}

/** Map a move list from relabeled frame o back to the original frame. */
function mapMovesBack(moves, o) {
  return moves.map((m) => FACE_BACK[o][(m / 3) | 0] * 3 + (m % 3));
}

/** Best of forward+inverse at a node budget, in one frame; moves in that frame.
 *  Returns { moves, nodes }. maxLength caps the solution length searched for. */
function solveFrame(cube, budget, maxLength = 22) {
  const inv = invertCube(cube);
  const r1 = solve(cube, { maxLength, nodes: budget, first: false });
  let best = r1.moves ?? null;
  let nodes = r1.nodes;
  const r2 = solve(inv, { maxLength, nodes: budget, first: false });
  nodes += r2.nodes;
  if (r2.moves && (!best || r2.moves.length < best.length)) best = invertMoves(r2.moves);
  return { moves: best, nodes };
}

initTables();

// Phase 1: base search for every cube (home + two relabeled frames).
const results = new Map();
for (const id of readdirSync(I).sort()) {
  let best = null;
  let facelets = '';
  let cube = null;
  try {
    facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
    cube = Cube.fromFacelets(facelets);
    if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
    // Home frame (orientation 0 is the identity relabeling).
    let r = solveFrame(cube, NODES_HOME);
    best = r.moves;
    // The two other axes, at a smaller budget (their short solutions turn up early).
    // Each axis is attempted independently: a failure there never drops the home result.
    for (const o of [1, 2]) {
      try {
        const relabeled = relabelCube(facelets, o);
        r = solveFrame(relabeled, NODES_AXIS);
        if (r.moves) {
          const back = mapMovesBack(r.moves, o);
          if (!best || back.length < best.length) best = back;
        }
      } catch {
        // skip this axis; the home-frame solution (if any) still stands
      }
    }
    // Safety: a mapped-back solution must solve the original cube; otherwise drop it.
    if (best && !cube.clone().apply(best).isSolved()) best = null;
    if (!best) {
      const fb = solve(cube, { maxLength: 22, nodes: NODES_FALLBACK, first: true });
      if (fb.moves) best = fb.moves;
    }
  } catch {
    best = null; // an empty solution is still a valid (0-point) answer; never crash the set
  }
  results.set(id, { facelets, cube, best });
}

// Phase 2: targeted deep pass. Cubes still long (>= DEEP_THRESHOLD) get a
// focused re-search in the two relabeled frames at maxLength = best - 1, so
// the budget is spent only on shorter solutions. Cubes are processed
// best-ascending (closest to par first), and every frame-direction search
// draws from a global node cap, so the total work is bounded on any set.
{
  let remaining = DEEP_CAP;
  const order = [...results.entries()]
    .filter(([, st]) => st.best && st.best.length >= DEEP_THRESHOLD)
    .sort((a, b) => a[1].best.length - b[1].best.length || (a[0] < b[0] ? -1 : 1));
  for (const [id, st] of order) {
    if (remaining < 2 * DEEP_BUDGET) break;
    const ml = st.best.length - 1;
    for (const o of [1, 2]) {
      if (remaining < 2 * DEEP_BUDGET) break;
      try {
        const target = relabelCube(st.facelets, o);
        const r = solveFrame(target, DEEP_BUDGET, ml);
        remaining -= r.nodes;
        if (r.moves) {
          const cand = mapMovesBack(r.moves, o);
          if (cand.length < st.best.length) st.best = cand;
        }
      } catch {
        // skip this frame; the current best still stands
      }
      if (st.best && !st.cube.clone().apply(st.best).isSolved()) st.best = null;
    }
  }
}

// Write outputs.
for (const [id, st] of results) {
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), (st.best ?? []).map(moveName).join(' ') + '\n');
}
