// SenseNova two-phase Rubik's cube solver (original implementation).
// Node 22, erasable TypeScript only, no dependencies, no network, no clocks, no randomness.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const FACES = 'URFDLB';

// ---- Facelet geometry (derived from the net described in the kit's cube model) ----
const POS = new Int8Array(54 * 3);
const NRM = new Int8Array(54 * 3);
{
  const grids = [
    // U (y=+1, F at bottom z=+1)
    [[-1, 1, -1], [0, 1, -1], [1, 1, -1], [-1, 1, 0], [0, 1, 0], [1, 1, 0], [-1, 1, 1], [0, 1, 1], [1, 1, 1]],
    // R (x=+1, U up, F on viewer-left z=+1)
    [[1, 1, 1], [1, 1, 0], [1, 1, -1], [1, 0, 1], [1, 0, 0], [1, 0, -1], [1, -1, 1], [1, -1, 0], [1, -1, -1]],
    // F (z=+1, U up)
    [[-1, 1, 1], [0, 1, 1], [1, 1, 1], [-1, 0, 1], [0, 0, 1], [1, 0, 1], [-1, -1, 1], [0, -1, 1], [1, -1, 1]],
    // D (y=-1, F at top z=+1)
    [[-1, -1, 1], [0, -1, 1], [1, -1, 1], [-1, -1, 0], [0, -1, 0], [1, -1, 0], [-1, -1, -1], [0, -1, -1], [1, -1, -1]],
    // L (x=-1, U up, F on viewer-right z=+1)
    [[-1, 1, -1], [-1, 1, 0], [-1, 1, 1], [-1, 0, -1], [-1, 0, 0], [-1, 0, 1], [-1, -1, -1], [-1, -1, 0], [-1, -1, 1]],
    // B (z=-1, U up)
    [[1, 1, -1], [0, 1, -1], [-1, 1, -1], [1, 0, -1], [0, 0, -1], [-1, 0, -1], [1, -1, -1], [0, -1, -1], [-1, -1, -1]],
  ];
  const normals = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
  for (let f = 0; f < 6; f++) {
    for (let n = 0; n < 9; n++) {
      const i = 9 * f + n;
      POS[i * 3] = grids[f][n][0]; POS[i * 3 + 1] = grids[f][n][1]; POS[i * 3 + 2] = grids[f][n][2];
      NRM[i * 3] = normals[f][0]; NRM[i * 3 + 1] = normals[f][1]; NRM[i * 3 + 2] = normals[f][2];
    }
  }
}

const coordToIndex = new Int16Array(27 * 6);
coordToIndex.fill(-1);
function normalIndex(nx: number, ny: number, nz: number): number {
  if (nx === 1) return 1; if (nx === -1) return 4;
  if (ny === 1) return 0; if (ny === -1) return 3;
  if (nz === 1) return 2; return 5;
}
for (let i = 0; i < 54; i++) {
  const p = (POS[i * 3] + 1) * 9 + (POS[i * 3 + 1] + 1) * 3 + (POS[i * 3 + 2] + 1);
  const n = normalIndex(NRM[i * 3], NRM[i * 3 + 1], NRM[i * 3 + 2]);
  coordToIndex[p * 6 + n] = i;
}

// Clockwise quarter turn of each face (viewed from outside): right-hand rotation by -90deg about
// the outward normal. q = -n x p + n(n . p). Verified against the kit's cube model in tests.
function rotateFace(face: number, x: number, y: number, z: number): [number, number, number] {
  switch (face) {
    case 0: return [-z, y, x]; // U
    case 1: return [x, z, -y]; // R
    case 2: return [y, -x, z]; // F
    case 3: return [z, y, -x]; // D
    case 4: return [x, -z, y]; // L
    default: return [-y, x, z]; // B
  }
}

const layerAxis = [1, 0, 2, 1, 0, 2];
const layerSign = [1, 1, 1, -1, -1, -1];

function applyFaceMove(facelets: string, face: number): string {
  const out = facelets.split('');
  const tmp = new Int16Array(54);
  tmp.fill(-1);
  for (let i = 0; i < 54; i++) {
    if (POS[i * 3 + layerAxis[face]] !== layerSign[face]) continue;
    const [nx, ny, nz] = rotateFace(face, POS[i * 3], POS[i * 3 + 1], POS[i * 3 + 2]);
    const [nnx, nny, nnz] = rotateFace(face, NRM[i * 3], NRM[i * 3 + 1], NRM[i * 3 + 2]);
    const p = (nx + 1) * 9 + (ny + 1) * 3 + (nz + 1);
    const j = coordToIndex[p * 6 + normalIndex(nnx, nny, nnz)];
    tmp[j] = i;
  }
  for (let j = 0; j < 54; j++) if (tmp[j] >= 0) out[j] = facelets[tmp[j]];
  return out.join('');
}

// ---- Cubie extraction (Kociemba convention, derived from the geometry) ----
const f = (face: string, n: number) => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET = [
  [f('U', 9), f('R', 1), f('F', 3)], // URF
  [f('U', 7), f('F', 1), f('L', 3)], // UFL
  [f('U', 1), f('L', 1), f('B', 3)], // ULB
  [f('U', 3), f('B', 1), f('R', 3)], // UBR
  [f('D', 3), f('F', 9), f('R', 7)], // DFR
  [f('D', 1), f('L', 9), f('F', 7)], // DLF
  [f('D', 7), f('B', 9), f('L', 7)], // DBL
  [f('D', 9), f('R', 9), f('B', 7)], // DRB
];
const EDGE_FACELET = [
  [f('U', 6), f('R', 2)], // UR
  [f('U', 8), f('F', 2)], // UF
  [f('U', 4), f('L', 2)], // UL
  [f('U', 2), f('B', 2)], // UB
  [f('D', 6), f('R', 8)], // DR
  [f('D', 2), f('F', 8)], // DF
  [f('D', 4), f('L', 8)], // DL
  [f('D', 8), f('B', 8)], // DB
  [f('F', 6), f('R', 4)], // FR
  [f('F', 4), f('L', 6)], // FL
  [f('B', 6), f('L', 4)], // BL
  [f('B', 4), f('R', 6)], // BR
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

export interface Cubie { cp: Int8Array; co: Int8Array; ep: Int8Array; eo: Int8Array; }

export function cubieFromFacelets(s: string): Cubie | null {
  if (typeof s !== 'string' || s.length !== 54) return null;
  const cp = new Int8Array(8); const co = new Int8Array(8);
  const seenC = new Uint8Array(8);
  for (let i = 0; i < 8; i++) {
    const cf = CORNER_FACELET[i];
    let ori = 0;
    while (ori < 3 && s[cf[ori]] !== 'U' && s[cf[ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col0 = s[cf[ori]]; const col1 = s[cf[(ori + 1) % 3]]; const col2 = s[cf[(ori + 2) % 3]];
    let j = -1;
    for (let k = 0; k < 8; k++) if (CORNER_COLOR[k][0] === col0 && CORNER_COLOR[k][1] === col1 && CORNER_COLOR[k][2] === col2) { j = k; break; }
    if (j < 0 || seenC[j]) return null;
    seenC[j] = 1; cp[i] = j; co[i] = ori;
  }
  const ep = new Int8Array(12); const eo = new Int8Array(12);
  const seenE = new Uint8Array(12);
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]]; const b = s[EDGE_FACELET[i][1]];
    let j = -1; let o = 0;
    for (let k = 0; k < 12; k++) if (EDGE_COLOR[k][0] === a && EDGE_COLOR[k][1] === b) { j = k; break; }
    if (j < 0) { for (let k = 0; k < 12; k++) if (EDGE_COLOR[k][0] === b && EDGE_COLOR[k][1] === a) { j = k; break; } o = 1; }
    if (j < 0 || seenE[j]) return null;
    seenE[j] = 1; ep[i] = j; eo[i] = o;
  }
  return { cp, co, ep, eo };
}

const SOLVED_FACELETS = 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB';
const BASIC: Cubie[] = [];
for (let f = 0; f < 6; f++) {
  const c = cubieFromFacelets(applyFaceMove(SOLVED_FACELETS, f));
  if (c === null) throw new Error('geometry move extraction failed');
  BASIC.push(c);
}

// 18 move transforms: index = face*3 + power (0 quarter, 1 half, 2 counter).
const MOVE: Cubie[] = [];
for (let f = 0; f < 6; f++) {
  let cp = new Int8Array([0, 1, 2, 3, 4, 5, 6, 7]); let co = new Int8Array(8);
  let ep = new Int8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]); let eo = new Int8Array(12);
  for (let k = 0; k < 3; k++) {
    const ncp = new Int8Array(8); const nco = new Int8Array(8); const nep = new Int8Array(12); const neo = new Int8Array(12);
    for (let to = 0; to < 8; to++) { const from = BASIC[f].cp[to]; ncp[to] = cp[from]; nco[to] = (co[from] + BASIC[f].co[to]) % 3; }
    for (let to = 0; to < 12; to++) { const from = BASIC[f].ep[to]; nep[to] = ep[from]; neo[to] = (eo[from] + BASIC[f].eo[to]) % 2; }
    cp = ncp; co = nco; ep = nep; eo = neo;
    MOVE.push({ cp, co, ep, eo });
  }
}

export function applyMove(c: Cubie, m: number): Cubie {
  const mv = MOVE[m];
  const ncp = new Int8Array(8); const nco = new Int8Array(8); const nep = new Int8Array(12); const neo = new Int8Array(12);
  for (let to = 0; to < 8; to++) { const from = mv.cp[to]; ncp[to] = c.cp[from]; nco[to] = (c.co[from] + mv.co[to]) % 3; }
  for (let to = 0; to < 12; to++) { const from = mv.ep[to]; nep[to] = c.ep[from]; neo[to] = (c.eo[from] + mv.eo[to]) % 2; }
  return { cp: ncp, co: nco, ep: nep, eo: neo };
}

export function applyMoveSeq(c: Cubie, moves: number[]): Cubie {
  let s = c;
  for (const m of moves) s = applyMove(s, m);
  return s;
}

export function isSolved(c: Cubie): boolean {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}

export function cubieToFacelets(c: Cubie): string {
  const out = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + c.co[i]) % 3]] = CORNER_COLOR[c.cp[i]][n];
  for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + c.eo[i]) % 2]] = EDGE_COLOR[c.ep[i]][n];
  return out.join('');
}

export const MOVE_NAME: string[] = [];
for (let f = 0; f < 6; f++) for (let p = 0; p < 3; p++) MOVE_NAME.push(FACES[f] + ['', '2', "'"][p]);

export { BASIC, MOVE };

// ---- Coordinates ----
export function encodeTwist(c: Cubie): number {
  let idx = 0; let mul = 1;
  for (let i = 0; i < 7; i++) { idx += c.co[i] * mul; mul *= 3; }
  return idx;
}
export function encodeFlip(c: Cubie): number {
  let idx = 0; let mul = 1;
  for (let i = 0; i < 11; i++) { idx += c.eo[i] * mul; mul *= 2; }
  return idx;
}
function decodeTwist(idx: number, co: Int8Array): Int8Array {
  for (let i = 0; i < 7; i++) { co[i] = idx % 3; idx = (idx - co[i]) / 3; }
  let s = 0; for (let i = 0; i < 7; i++) s += co[i];
  co[7] = (3 - (s % 3)) % 3;
  return co;
}
function decodeFlip(idx: number, eo: Int8Array): Int8Array {
  for (let i = 0; i < 11; i++) { eo[i] = idx & 1; idx >>= 1; }
  let s = 0; for (let i = 0; i < 11; i++) s += eo[i];
  eo[11] = s & 1;
  return eo;
}
const CBIN: number[][] = (() => {
  const C = Array.from({ length: 13 }, () => new Array(13).fill(0));
  for (let n = 0; n <= 12; n++) { C[n][0] = 1; for (let k = 1; k <= n; k++) C[n][k] = C[n - 1][k - 1] + C[n - 1][k]; }
  return C;
})();
export function encodeSlice(c: Cubie): number {
  let s = 0; let k = 3;
  for (let n = 11; n >= 0 && k >= 0; n--) {
    if (c.ep[n] >= 8) k--;
    else s += CBIN[n][k];
  }
  return s;
}
function decodeSlice(idx: number): Uint8Array {
  const occ = new Uint8Array(12);
  let s = idx; let k = 3;
  for (let n = 11; n >= 0 && k >= 0; n--) {
    if (CBIN[n][k] <= s) { occ[n] = 0; s -= CBIN[n][k]; }
    else { occ[n] = 1; k--; }
  }
  return occ;
}
const FACT: number[] = (() => { const f = [1]; for (let i = 1; i <= 8; i++) f[i] = f[i - 1] * i; return f; })();
export function encodePerm(p: ArrayLike<number>, n: number): number {
  let idx = 0;
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) s++;
    idx += s * FACT[n - 1 - i];
  }
  return idx;
}
function decodePerm(idx: number, n: number): Int8Array {
  const p = new Int8Array(n); const used = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    let r = Math.floor(idx / f); idx %= f;
    let k = 0;
    for (let j = 0; j < n; j++) { if (!used[j]) { if (r === 0) { k = j; break; } r--; } }
    p[i] = k; used[k] = 1;
  }
  return p;
}

// ---- Move tables ----
// Phase 1 moves: all 18 face turns (Kociemba's phase 1 needs U/D too: the group generated by
// R,L,F,B alone is a proper subgroup, so some cubes cannot reach G1 without U/D moves).
const P1_MOVES: number[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
const P1_MOVE_FACE: number[] = [];
for (let m = 0; m < 18; m++) P1_MOVE_FACE.push((P1_MOVES[m] / 3) | 0);
const P1_NUM = 18;

export const P2_MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];
const P2_FACE = [0, 0, 0, 3, 3, 3, 1, 4, 2, 5];

function buildCoordTables() {
  const twistMove = new Int32Array(2187 * P1_NUM);
  const flipMove = new Int32Array(2048 * P1_NUM);
  const sliceMove = new Int32Array(495 * P1_NUM);
  const co = new Int8Array(8); const eo = new Int8Array(12);
  const idcp = new Int8Array([0, 1, 2, 3, 4, 5, 6, 7]);
  const idep = new Int8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  for (let t = 0; t < 2187; t++) {
    decodeTwist(t, co);
    const c: Cubie = { cp: idcp, co, ep: idep, eo: new Int8Array(12) };
    for (let m = 0; m < P1_NUM; m++) twistMove[t * P1_NUM + m] = encodeTwist(applyMove(c, P1_MOVES[m]));
  }
  for (let t = 0; t < 2048; t++) {
    decodeFlip(t, eo);
    const c: Cubie = { cp: idcp, co: new Int8Array(8), ep: idep, eo };
    for (let m = 0; m < P1_NUM; m++) flipMove[t * P1_NUM + m] = encodeFlip(applyMove(c, P1_MOVES[m]));
  }
  for (let s = 0; s < 495; s++) {
    const occ = decodeSlice(s);
    const ep = new Int8Array(12);
    let si = 8, ni = 0;
    for (let n = 0; n < 12; n++) { if (occ[n]) ep[n] = si++; else ep[n] = ni++; }
    const c: Cubie = { cp: idcp, co: new Int8Array(8), ep, eo: new Int8Array(12) };
    for (let m = 0; m < P1_NUM; m++) sliceMove[s * P1_NUM + m] = encodeSlice(applyMove(c, P1_MOVES[m]));
  }
  return { twistMove, flipMove, sliceMove };
}

function buildPhase2Tables() {
  const cpMove = new Int32Array(40320 * 10);
  const epMove = new Int32Array(40320 * 10);
  const spMove = new Int32Array(24 * 10);
  const p = new Int8Array(8);
  const sp = new Int8Array(4);
  for (let idx = 0; idx < 40320; idx++) {
    const perm = decodePerm(idx, 8);
    for (let m = 0; m < 10; m++) {
      const mv = MOVE[P2_MOVES[m]];
      for (let to = 0; to < 8; to++) p[to] = perm[mv.cp[to]];
      cpMove[idx * 10 + m] = encodePerm(p, 8);
      for (let to = 0; to < 8; to++) p[to] = perm[mv.ep[to]];
      epMove[idx * 10 + m] = encodePerm(p, 8);
    }
  }
  for (let idx = 0; idx < 24; idx++) {
    const perm = decodePerm(idx, 4);
    for (let m = 0; m < 10; m++) {
      const mv = MOVE[P2_MOVES[m]];
      for (let to = 0; to < 4; to++) sp[to] = perm[mv.ep[8 + to] - 8];
      spMove[idx * 10 + m] = encodePerm(sp, 4);
    }
  }
  return { cpMove, epMove, spMove };
}

export { buildCoordTables, buildPhase2Tables, P1_MOVES, P1_MOVE_FACE, P1_NUM, P2_FACE };

// ---- Pruning tables (BFS from the goal set, in memory) ----
export function bfsDistance(size0: number, size1: number, move0: Int32Array, move1: Int32Array, numMoves: number): Uint8Array {
  const dist = new Uint8Array(size0 * size1);
  dist.fill(255);
  const queue = new Int32Array(size0 * size1);
  let head = 0, tail = 0;
  dist[0] = 0; queue[tail++] = 0;
  while (head < tail) {
    const cur = queue[head++];
    const d = dist[cur];
    const i0 = (cur / size1) | 0;
    const i1 = cur - i0 * size1;
    for (let m = 0; m < numMoves; m++) {
      const ni = move0[i0 * numMoves + m] * size1 + move1[i1 * numMoves + m];
      if (dist[ni] === 255) { dist[ni] = d + 1; queue[tail++] = ni; }
    }
  }
  return dist;
}

export function bfs1(size0: number, move0: Int32Array, numMoves: number): Uint8Array {
  const dist = new Uint8Array(size0);
  dist.fill(255);
  const queue = new Int32Array(size0);
  let head = 0, tail = 0;
  dist[0] = 0; queue[tail++] = 0;
  while (head < tail) {
    const cur = queue[head++];
    const d = dist[cur];
    for (let m = 0; m < numMoves; m++) {
      const ni = move0[cur * numMoves + m];
      if (dist[ni] === 255) { dist[ni] = d + 1; queue[tail++] = ni; }
    }
  }
  return dist;
}

// ---- Whole-cube rotations (the 24 orientation-preserving rotations), as facelet permuters ----
type Rot = (x: number, y: number, z: number) => [number, number, number];
const rotFns: Rot[] = [
  (x, y, z) => [x, y, z],
  (x, y, z) => [-z, y, x], // U
  (x, y, z) => [x, z, -y], // R
  (x, y, z) => [y, -x, z], // F
];
function compose(a: Rot, b: Rot): Rot { return (x, y, z) => { const [x1, y1, z1] = b(x, y, z); return a(x1, y1, z1); }; }
function eq(a: Rot, b: Rot): boolean { for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) { const p = a(x, y, z), q = b(x, y, z); if (p[0] !== q[0] || p[1] !== q[1] || p[2] !== q[2]) return false; } return true; }
const ROTATIONS: Rot[] = [];
{
  const queue: Rot[] = [rotFns[0]];
  ROTATIONS.push(rotFns[0]);
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    for (let g = 1; g <= 3; g++) {
      const nxt = compose(rotFns[g], cur);
      if (!ROTATIONS.some((r) => eq(r, nxt))) { ROTATIONS.push(nxt); queue.push(nxt); }
    }
  }
}
// inverse of each rotation
function inverseRot(r: Rot): Rot { return (x, y, z) => { // find preimage
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) { const p = r(a, b, c); if (p[0] === x && p[1] === y && p[2] === z) return [a, b, c]; } return [0, 0, 0]; }; }
const INV_ROT: Rot[] = ROTATIONS.map(inverseRot);

function rotateCubie(c: Cubie, r: Rot): Cubie {
  const facelets = cubieToFacelets(c);
  const out = facelets.split('');
  for (let i = 0; i < 54; i++) {
    const [nx, ny, nz] = r(POS[i * 3], POS[i * 3 + 1], POS[i * 3 + 2]);
    const [nnx, nny, nnz] = r(NRM[i * 3], NRM[i * 3 + 1], NRM[i * 3 + 2]);
    const p = (nx + 1) * 9 + (ny + 1) * 3 + (nz + 1);
    const j = coordToIndex[p * 6 + normalIndex(nnx, nny, nnz)];
    out[j] = facelets[i];
  }
  return cubieFromFacelets(out.join(''))!;
}

// move face g in rotated frame -> face in original frame
function rotFaceIndex(r: Rot, faceIdx: number): number {
  const inv = inverseRot(r);
  const nm = [NRM[(9 * faceIdx + 4) * 3], NRM[(9 * faceIdx + 4) * 3 + 1], NRM[(9 * faceIdx + 4) * 3 + 2]];
  const [ix, iy, iz] = inv(nm[0], nm[1], nm[2]);
  return normalIndex(ix, iy, iz);
}

// ---- Solver state (per-cube search) ----
interface SearchState {
  cube: Cubie;
  prunTS: Uint8Array; prunFS: Uint8Array; prunF: Uint8Array; prunS: Uint8Array;
  prunCP: Uint8Array; prunEP: Uint8Array;
  twistMove: Int32Array; flipMove: Int32Array; sliceMove: Int32Array;
  cpMove: Int32Array; epMove: Int32Array; spMove: Int32Array;
  best: number; bestSeq: number[] | null;
  nodes: number;
  stack1: number[]; stack2: number[];
}

const p2co = new Int8Array(4);

function phase2Coords(s: Cubie): { cp: number; ep: number; sp: number } {
  const cp = encodePerm(s.cp, 8);
  const ep = encodePerm(s.ep.subarray(0, 8), 8);
  for (let i = 0; i < 4; i++) p2co[i] = s.ep[8 + i] - 8;
  const sp = encodePerm(p2co, 4);
  return { cp, ep, sp };
}

// Phase-2 DFS: does a solution of total length <= limit exist? Records moves into stack2.
function dfs2(st: SearchState, cp: number, ep: number, sp: number, depth: number, limit: number, lastFace: number): boolean {
  const bound = Math.max(st.prunCP[cp * 24 + sp], st.prunEP[ep * 24 + sp]);
  if (depth + bound > limit) return false;
  if (cp === 0 && ep === 0 && sp === 0) return true;
  for (let m = 0; m < 10; m++) {
    if (st.nodes <= 0) return false;
    st.nodes--;
    const f = P2_FACE[m];
    if (f === lastFace) continue;
    st.stack2.push(m);
    if (dfs2(st, st.cpMove[cp * 10 + m], st.epMove[ep * 10 + m], st.spMove[sp * 10 + m], depth + 1, limit, f)) return true;
    st.stack2.pop();
  }
  return false;
}

function doPhase2(st: SearchState, d1: number): void {
  // replay phase-1 moves on the cube to get phase-2 coords
  let s = st.cube;
  for (let i = 0; i < st.stack1.length; i++) s = applyMove(s, P1_MOVES[st.stack1[i]]);
  const { cp, ep, sp } = phase2Coords(s);
  const limit = Math.min(18, st.best - d1 - 1);
  if (limit < 0) return;
  for (let d = 0; d <= limit; d++) {
    st.stack2.length = 0;
    if (dfs2(st, cp, ep, sp, 0, d, -1)) {
      if (d1 + d < st.best) {
        st.best = d1 + d;
        st.bestSeq = st.stack1.slice();
        for (const m of st.stack2) st.bestSeq.push(P2_MOVES[m]);
      }
      return;
    }
  }
}

function dfs1(st: SearchState, tw: number, fl: number, sl: number, depth: number, maxD: number): void {
  if (st.nodes <= 0) return;
  if (tw === 0 && fl === 0 && sl === 0) { doPhase2(st, depth); return; }
  if (depth === maxD) return;
  const bound = Math.max(st.prunTS[tw * 495 + sl], st.prunFS[fl * 495 + sl], st.prunF[fl], st.prunS[sl]);
  if (depth + bound > maxD) return;
  const lastFace = depth > 0 ? P1_MOVE_FACE[st.stack1[depth - 1]] : -1;
  for (let m = 0; m < P1_NUM; m++) {
    if (st.nodes <= 0) return;
    st.nodes--;
    const f = P1_MOVE_FACE[m];
    if (f === lastFace) continue;
    // canonical ordering of opposite faces (opposite faces commute): forbid U-then-D, R-then-L, F-then-B
    if (lastFace === 0 && f === 3) continue;
    if (lastFace === 1 && f === 4) continue;
    if (lastFace === 2 && f === 5) continue;
    st.stack1.push(m);
    dfs1(st, st.twistMove[tw * P1_NUM + m], st.flipMove[fl * P1_NUM + m], st.sliceMove[sl * P1_NUM + m], depth + 1, maxD);
    st.stack1.pop();
  }
}

// Solve a cube (single view) with a counted node budget; returns the best move sequence found.
function solveOne(cube: Cubie, tables: any, maxD1: number, budget: number): number[] | null {
  const st: SearchState = {
    cube, ...tables,
    best: 22, bestSeq: null, nodes: budget, stack1: [], stack2: [],
  };
  const tw = encodeTwist(cube); const fl = encodeFlip(cube); const sl = encodeSlice(cube);
  // quick initial: shallow phase 1, generous phase 2
  dfs1(st, tw, fl, sl, 0, Math.min(7, maxD1));
  // then deepen
  dfs1(st, tw, fl, sl, 0, maxD1);
  return st.bestSeq;
}

// ---- Optimal IDA* solver ----
// Flat cubie layout: cp[0..7], co[8..15], ep[16..27], eo[28..39] in a single Int8Array.
const INV: number[] = [];
for (let f = 0; f < 6; f++) for (let p = 0; p < 3; p++) INV.push(f * 3 + (p === 0 ? 2 : p === 1 ? 1 : 0));
const tmpC = new Int8Array(12);
const tmpE = new Int8Array(12);

function flatFromCubie(c: Cubie): Int8Array {
  const f = new Int8Array(40);
  for (let i = 0; i < 8; i++) f[i] = c.cp[i];
  for (let i = 0; i < 8; i++) f[8 + i] = c.co[i];
  for (let i = 0; i < 12; i++) f[16 + i] = c.ep[i];
  for (let i = 0; i < 12; i++) f[28 + i] = c.eo[i];
  return f;
}

function applyMoveInPlace(f: Int8Array, m: number): void {
  const mv = MOVE[m];
  for (let to = 0; to < 8; to++) tmpC[to] = f[mv.cp[to]];
  for (let to = 0; to < 8; to++) f[to] = tmpC[to];
  for (let to = 0; to < 8; to++) tmpC[to] = f[8 + mv.cp[to]];
  for (let to = 0; to < 8; to++) f[8 + to] = (tmpC[to] + mv.co[to]) % 3;
  for (let to = 0; to < 12; to++) tmpE[to] = f[16 + mv.ep[to]];
  for (let to = 0; to < 12; to++) f[16 + to] = tmpE[to];
  for (let to = 0; to < 12; to++) tmpE[to] = f[28 + mv.ep[to]];
  for (let to = 0; to < 12; to++) f[28 + to] = (tmpE[to] + mv.eo[to]) % 2;
}

function phase2CoordsFlat(f: Int8Array): { cp: number; ep: number; sp: number } {
  const cp = encodePerm(f.subarray(0, 8), 8);
  const ep = encodePerm(f.subarray(16, 24), 8);
  let sp = 0, mul = 1;
  for (let i = 0; i < 4; i++) { sp += (f[24 + i] - 8) * mul; mul *= 4; }
  return { cp, ep, sp };
}

function solveOptimal(cube: Cubie, tables: any, maxLen: number, budget: number): number[] | null {
  const flat = flatFromCubie(cube);
  const tw0 = encodeTwist(cube), fl0 = encodeFlip(cube), sl0 = encodeSlice(cube);
  const budgetObj = { n: budget };
  const h0 = Math.max(
    tables.prunTS[tw0 * 495 + sl0], tables.prunFS[fl0 * 495 + sl0],
    tables.prunF[fl0], tables.prunS[sl0]);
  let bestSeq: number[] | null = null;
  for (let bound = h0; bound <= maxLen; bound++) {
    const seq: number[] = [];
    const r = idaSearch(flat, tw0, fl0, sl0, 0, bound, -1, seq, tables, budgetObj);
    if (r === 1) { bestSeq = seq.slice(); break; }
    if (r === -1) break;
  }
  return bestSeq;
}

function idaSearch(f: Int8Array, tw: number, fl: number, sl: number, depth: number, bound: number,
  lastFace: number, seq: number[], tables: any, budget: { n: number }): number {
  if (budget.n <= 0) return -1;
  budget.n--;
  let h: number;
  if (tw === 0 && fl === 0 && sl === 0) {
    const { cp, ep, sp } = phase2CoordsFlat(f);
    if (cp === 0 && ep === 0 && sp === 0) return 1;
    h = Math.max(tables.prunCP[cp * 24 + sp], tables.prunEP[ep * 24 + sp]);
  } else {
    h = Math.max(tables.prunTS[tw * 495 + sl], tables.prunFS[fl * 495 + sl], tables.prunF[fl], tables.prunS[sl]);
  }
  if (depth + h > bound) return 0;
  for (let m = 0; m < 18; m++) {
    const face = (m / 3) | 0;
    if (face === lastFace) continue;
    if (lastFace === 0 && face === 3) continue;
    if (lastFace === 1 && face === 4) continue;
    if (lastFace === 2 && face === 5) continue;
    applyMoveInPlace(f, m);
    seq.push(m);
    const r = idaSearch(f, tables.twistMove[tw * P1_NUM + m], tables.flipMove[fl * P1_NUM + m],
      tables.sliceMove[sl * P1_NUM + m], depth + 1, bound, face, seq, tables, budget);
    seq.pop();
    applyMoveInPlace(f, INV[m]);
    if (r === 1) return 1;
    if (r === -1) return -1;
  }
  return 0;
}

// ---- Table construction and top-level solve ----
function buildAllTables() {
  const { twistMove, flipMove, sliceMove } = buildCoordTables();
  const { cpMove, epMove, spMove } = buildPhase2Tables();
  const prunTS = bfsDistance(2187, 495, twistMove, sliceMove, P1_NUM);
  const prunFS = bfsDistance(2048, 495, flipMove, sliceMove, P1_NUM);
  const prunF = bfs1(2048, flipMove, P1_NUM);
  const prunS = bfs1(495, sliceMove, P1_NUM);
  const prunCP = bfsDistance(40320, 24, cpMove, spMove, 10);
  const prunEP = bfsDistance(40320, 24, epMove, spMove, 10);
  return { prunTS, prunFS, prunF, prunS, prunCP, prunEP, twistMove, flipMove, sliceMove, cpMove, epMove, spMove };
}

function invertCubie(c: Cubie): Cubie {
  const cp = new Int8Array(8), co = new Int8Array(8), ep = new Int8Array(12), eo = new Int8Array(12);
  for (let i = 0; i < 8; i++) { cp[c.cp[i]] = i; co[c.cp[i]] = (3 - c.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { ep[c.ep[i]] = i; eo[c.ep[i]] = c.eo[i]; }
  return { cp, co, ep, eo };
}
function revSol(sol: number[]): number[] {
  const r: number[] = [];
  for (let i = sol.length - 1; i >= 0; i--) r.push(INV[sol[i]]);
  return r;
}

// Multi-view solve: cube and its inverse; returns the shortest verified solution.
function solveCube(cube: Cubie, tables: any, maxD1: number, budget: number): number[] | null {
  let best: number[] | null = null;
  for (const v of [
    { c: cube, toAns: (s: number[]) => s },
    { c: invertCubie(cube), toAns: revSol },
  ]) {
    const sol = solveOne(v.c, tables, maxD1, budget);
    if (sol) {
      const full = v.toAns(sol);
      if (!best || full.length < best.length) best = full;
    }
  }
  return best;
}

function main(): void {
  const inputDir = process.env.MAKEFUN_INPUT_DIR || '/input';
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
  const tables = buildAllTables();
  const ids = ['i001', 'i002', 'i003', 'i004', 'i005', 'i006', 'i007', 'i008', 'i009', 'i010'];
  for (const id of ids) {
    const cubePath = join(inputDir, id, 'cube.txt');
    if (!existsSync(cubePath)) continue;
    const facelets = readFileSync(cubePath, 'utf8').trim();
    const cube = cubieFromFacelets(facelets);
    if (!cube) continue;
    let sol: number[] | null = null;
    for (const md of [10, 11, 12]) {
      const s = solveCube(cube, tables, md, 5000000);
      if (s && (!sol || s.length < sol.length)) sol = s;
      if (sol && sol.length <= 16) break;
    }
    if (!sol) sol = solveCube(cube, tables,12, 10000000);
    const moves = (sol || []).map((m) => MOVE_NAME[m]).join(' ');
    const outDir = join(outputDir, id);
    mkdirSync(outDir, { recursive: true });
    writeFileSync(join(outDir, 'solution.txt'), moves + '\n');
  }
}

export { solveOne, solveOptimal, solveCube, buildAllTables, invertCubie, ROTATIONS, rotateCubie, rotFaceIndex, flatFromCubie, applyMoveInPlace, main };

main();


