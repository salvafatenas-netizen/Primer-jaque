// Motor de los rivales: busca cada vez más hondo y recuerda posiciones ya vistas.
import { Pos, uci, MATE } from './engine.js';

/* ---------- Huella de la posición ---------- */
let seed = 0x2545f491;
const rand = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed | 0; };
const table = () => Array.from({ length: 13 }, () => Int32Array.from({ length: 128 }, rand));
const Z1 = table(), Z2 = table();
const CASTLE = Int32Array.from({ length: 16 }, rand), EP = Int32Array.from({ length: 128 }, rand), TURN = rand();

export function hashOf(pos) {
  let a = CASTLE[pos.castle], b = pos.castle * 0x9e3779b1 | 0;
  for (let i = 0; i < 120; i++) {
    if (i & 0x88) { i += 7; continue; }
    const p = pos.b[i];
    if (p) { a ^= Z1[p + 6][i]; b ^= Z2[p + 6][i]; }
  }
  if (pos.turn < 0) { a ^= TURN; b ^= ~TURN; }
  if (pos.ep >= 0) { a ^= EP[pos.ep]; b ^= EP[pos.ep] * 31; }
  return [a, b];
}

/* ---------- Evaluación ---------- */
const t = s => s.trim().split(/\s+/).map(Number);
const PST = [null,
  t(`0 0 0 0 0 0 0 0  50 50 50 50 50 50 50 50  10 10 20 30 30 20 10 10  5 5 10 25 25 10 5 5
     0 0 0 20 20 0 0 0  5 -5 -10 0 0 -10 -5 5  5 10 10 -20 -20 10 10 5  0 0 0 0 0 0 0 0`),
  t(`-50 -40 -30 -30 -30 -30 -40 -50  -40 -20 0 0 0 0 -20 -40  -30 0 10 15 15 10 0 -30  -30 5 15 20 20 15 5 -30
     -30 0 15 20 20 15 0 -30  -30 5 10 15 15 10 5 -30  -40 -20 0 5 5 0 -20 -40  -50 -40 -30 -30 -30 -30 -40 -50`),
  t(`-20 -10 -10 -10 -10 -10 -10 -20  -10 0 0 0 0 0 0 -10  -10 0 5 10 10 5 0 -10  -10 5 5 10 10 5 5 -10
     -10 0 10 10 10 10 0 -10  -10 10 10 10 10 10 10 -10  -10 5 0 0 0 0 5 -10  -20 -10 -10 -10 -10 -10 -10 -20`),
  t(`0 0 0 0 0 0 0 0  5 10 10 10 10 10 10 5  -5 0 0 0 0 0 0 -5  -5 0 0 0 0 0 0 -5
     -5 0 0 0 0 0 0 -5  -5 0 0 0 0 0 0 -5  -5 0 0 0 0 0 0 -5  0 0 0 5 5 0 0 0`),
  t(`-20 -10 -10 -5 -5 -10 -10 -20  -10 0 0 0 0 0 0 -10  -10 0 5 5 5 5 0 -10  -5 0 5 5 5 5 0 -5
     0 0 5 5 5 5 0 -5  -10 5 5 5 5 5 0 -10  -10 0 5 0 0 0 0 -10  -20 -10 -10 -5 -5 -10 -10 -20`),
  t(`-30 -40 -40 -50 -50 -40 -40 -30  -30 -40 -40 -50 -50 -40 -40 -30  -30 -40 -40 -50 -50 -40 -40 -30  -30 -40 -40 -50 -50 -40 -40 -30
     -20 -30 -30 -40 -40 -30 -30 -20  -10 -20 -20 -20 -20 -20 -20 -10  20 20 0 0 0 0 20 20  20 30 10 0 0 10 30 20`),
];
const KING_END = t(`-50 -40 -30 -20 -20 -30 -40 -50  -30 -20 -10 0 0 -10 -20 -30  -30 -10 20 30 30 20 -10 -30  -30 -10 30 40 40 30 -10 -30
  -30 -10 30 40 40 30 -10 -30  -30 -10 20 30 30 20 -10 -30  -30 -30 0 0 0 0 -30 -30  -50 -30 -30 -30 -30 -30 -30 -50`);
const VALUE = [0, 100, 320, 330, 500, 900, 0];
const PHASE = [0, 0, 1, 1, 2, 4, 0];
const PASSED = [0, 5, 10, 20, 35, 60, 90, 0];

export function evaluate(pos) {
  const b = pos.b;
  const files = [new Int8Array(10), new Int8Array(10)], front = [new Int8Array(10).fill(-1), new Int8Array(10).fill(-1)];
  // Primera pasada: dónde están los peones
  for (let i = 0; i < 120; i++) {
    if (i & 0x88) { i += 7; continue; }
    const p = b[i];
    if (p !== 1 && p !== -1) continue;
    const s = p > 0 ? 0 : 1, f = (i & 7) + 1, r = p > 0 ? i >> 4 : 7 - (i >> 4);
    files[s][f]++;
    const fromOther = 7 - r; // fila vista por el rival
    if (fromOther > front[s][f]) front[s][f] = fromOther; // el más avanzado, visto por el rival
  }
  let mg = 0, eg = 0, phase = 0;
  const bishops = [0, 0], material = [0, 0];
  for (let i = 0; i < 120; i++) {
    if (i & 0x88) { i += 7; continue; }
    const p = b[i];
    if (!p) continue;
    const type = p > 0 ? p : -p, side = p > 0 ? 1 : -1, s = p > 0 ? 0 : 1, o = 1 - s;
    const f = i & 7, r = p > 0 ? i >> 4 : 7 - (i >> 4), at = (7 - r) * 8 + f;
    let m = VALUE[type] + PST[type][at];
    let e = VALUE[type] + (type === 6 ? KING_END[at] : PST[type][at]);
    phase += PHASE[type];
    material[s] += VALUE[type];
    if (type === 1) {
      if (files[s][f + 1] > 1) { m -= 10; e -= 16; }
      if (!files[s][f] && !files[s][f + 2]) { m -= 12; e -= 12; }
      // pasado: ningún peón rival delante en su columna ni en las vecinas
      let passed = true;
      for (let d = 0; d < 3; d++) {
        const other = front[o][f + d];
        if (other > r) passed = false;
      }
      if (passed) { m += PASSED[r]; e += PASSED[r] * 2; }
    } else if (type === 3) bishops[s]++;
    else if (type === 4) {
      if (!files[s][f + 1]) { const v = files[o][f + 1] ? 10 : 22; m += v; e += v / 2; }
    } else if (type === 6) {
      if (r <= 1) {
        for (let d = -1; d <= 1; d++) {
          const sq = i + 16 * side + d;
          if (!(sq & 0x88) && b[sq] === side) m += 10;
        }
      }
    }
    mg += side * m;
    eg += side * e;
  }
  for (let s = 0; s < 2; s++) if (bishops[s] >= 2) { mg += s ? -30 : 30; eg += s ? -45 : 45; }
  // Con mucha ventaja, acorralar al rey rival
  const lead = material[0] - material[1];
  if (Math.abs(lead) >= 400 && pos.wk >= 0 && pos.bk >= 0) {
    const loser = lead > 0 ? pos.bk : pos.wk, winner = lead > 0 ? pos.wk : pos.bk;
    const lf = loser & 7, lr = loser >> 4;
    const edge = Math.max(3 - lf, lf - 4) + Math.max(3 - lr, lr - 4);
    const near = 14 - Math.abs(lf - (winner & 7)) - Math.abs(lr - (winner >> 4));
    eg += (lead > 0 ? 1 : -1) * (edge * 14 + near * 5);
  }
  const ph = Math.min(phase, 24);
  return Math.round((mg * ph + eg * (24 - ph)) / 24) * pos.turn;
}

/* ---------- Búsqueda ---------- */
const SIZE = 1 << 17, MASK = SIZE - 1;
const code = m => m.f | (m.t << 7) | (m.pr << 14);
export const STOP = Symbol('stop');

export class Searcher {
  constructor(pos, seen = new Set()) {
    this.pos = pos;
    this.seen = seen; // posiciones ya ocurridas en la partida
    this.path = [];
    this.lock = new Int32Array(SIZE);
    this.depth = new Int8Array(SIZE).fill(-1);
    this.score = new Int32Array(SIZE);
    this.flag = new Int8Array(SIZE);
    this.best = new Int32Array(SIZE);
    this.killers = Array.from({ length: 96 }, () => [0, 0]);
    this.history = new Int32Array(13 * 128);
    this.nodes = 0;
    this.maxNodes = Infinity;
    this.deadline = Infinity;
  }

  tick() {
    if ((++this.nodes & 255) === 0 && (this.nodes > this.maxNodes || Date.now() > this.deadline)) throw STOP;
  }

  sort(moves, ply, ttMove) {
    const pos = this.pos, k = this.killers[ply] || [0, 0];
    for (const m of moves) {
      const c = code(m);
      m.o = c === ttMove ? 1e7 : m.cap ? 1e6 + m.cap * 100 - Math.abs(pos.b[m.f]) : m.pr ? 9e5 + m.pr
        : c === k[0] ? 8e5 : c === k[1] ? 7e5 : this.history[(pos.b[m.f] + 6) * 128 + m.t];
    }
    return moves.sort((a, b) => b.o - a.o);
  }

  quiesce(alpha, beta, ply, qd = 0) {
    this.tick();
    const pos = this.pos, us = pos.turn;
    const check = qd < 4 && pos.inCheck();
    let best = -Infinity;
    if (!check) {
      best = evaluate(pos);
      if (best >= beta || qd >= 10 || ply >= 90) return best;
      if (best > alpha) alpha = best;
    }
    const stand = best;
    let moves = pos.pseudo();
    if (!check) moves = moves.filter(m => (m.cap && stand + VALUE[m.cap] + 200 > alpha) || m.pr === 5);
    let legal = 0;
    for (const m of this.sort(moves, ply, 0)) {
      pos.make(m);
      if (pos.inCheck(us)) { pos.unmake(); continue; }
      legal++;
      const s = -this.quiesce(-beta, -alpha, ply + 1, qd + 1);
      pos.unmake();
      if (s > best) best = s;
      if (s > alpha) { alpha = s; if (s >= beta) break; }
    }
    if (check && !legal) return -MATE + ply;
    return best;
  }

  negamax(depth, alpha, beta, ply, canNull = true) {
    const pos = this.pos, us = pos.turn;
    const [h, lock] = hashOf(pos);
    const key = `${h},${lock}`;
    if (ply > 0 && (pos.half >= 100 || this.seen.has(key) || this.path.includes(key))) return 0;
    const check = pos.inCheck();
    if (check && ply < 40) depth++;
    if (depth <= 0 || ply >= 80) return this.quiesce(alpha, beta, ply);
    this.tick();
    const i = h & MASK;
    let ttMove = 0;
    if (this.depth[i] >= 0 && this.lock[i] === lock) {
      ttMove = this.best[i];
      if (ply > 0 && this.depth[i] >= depth) {
        let s = this.score[i];
        if (s > MATE - 1000) s -= ply; else if (s < -MATE + 1000) s += ply;
        const f = this.flag[i];
        if (f === 0 || (f === 1 && s >= beta) || (f === 2 && s <= alpha)) return s;
      }
    }
    // Jugada nula: si aun pasando el turno se está muy bien, no hace falta mirar más
    if (canNull && !check && depth >= 3 && beta < MATE - 1000 && pos.b.some(p => p * us > 1 && p * us < 6) && evaluate(pos) >= beta) {
      const ep = pos.ep, made = pos.stack.length;
      let s;
      pos.turn = -us; pos.ep = -1;
      try { s = -this.negamax(depth - 3, -beta, -beta + 1, ply + 1, false); }
      finally {
        // si el tiempo cortó la búsqueda, primero se deshace lo jugado después de pasar
        while (pos.stack.length > made) pos.unmake();
        pos.turn = us; pos.ep = ep;
      }
      if (s >= beta) return beta;
    }
    const start = alpha;
    let best = -Infinity, bestMove = 0, legal = 0;
    this.path.push(key);
    for (const m of this.sort(pos.pseudo(), ply, ttMove)) {
      pos.make(m);
      if (pos.inCheck(us)) { pos.unmake(); continue; }
      legal++;
      let s;
      if (legal === 1) s = -this.negamax(depth - 1, -beta, -alpha, ply + 1);
      else {
        // Las jugadas tranquilas del final de la lista se miran primero por encima
        const cut = depth >= 3 && legal > 4 && !m.cap && !m.pr && !check && !pos.inCheck() ? 1 : 0;
        s = -this.negamax(depth - 1 - cut, -alpha - 1, -alpha, ply + 1);
        if (s > alpha && (cut || s < beta)) s = -this.negamax(depth - 1, -beta, -alpha, ply + 1);
      }
      pos.unmake();
      if (s > best) { best = s; bestMove = code(m); }
      if (s > alpha) alpha = s;
      if (alpha >= beta) {
        if (!m.cap) {
          const k = this.killers[ply];
          if (k[0] !== bestMove) { k[1] = k[0]; k[0] = bestMove; }
          this.history[(pos.b[m.f] + 6) * 128 + m.t] += depth * depth;
        }
        break;
      }
    }
    this.path.pop();
    if (!legal) return check ? -MATE + ply : 0;
    this.lock[i] = lock;
    this.depth[i] = depth;
    this.best[i] = bestMove;
    this.flag[i] = best >= beta ? 1 : best <= start ? 2 : 0;
    this.score[i] = best > MATE - 1000 ? best + ply : best < -MATE + 1000 ? best - ply : best;
    return best;
  }

  // Profundiza de a un nivel hasta agotar el tiempo o las posiciones permitidas
  think({ nodes = Infinity, time = Infinity, maxDepth = 30, bias = () => 0 } = {}) {
    const pos = this.pos;
    this.maxNodes = nodes;
    this.deadline = Date.now() + time;
    let moves = pos.moves(), answer = moves[0];
    const rootKey = hashOf(pos).join(',');
    const extra = new Map(moves.map(m => [code(m), bias(m)]));
    const base = pos.stack.length;
    try {
      for (let d = 1; d <= maxDepth; d++) {
        let alpha = -Infinity, best = null;
        this.path = [rootKey];
        const scores = new Map();
        for (const m of moves) {
          pos.make(m);
          const bonus = extra.get(code(m));
          const s = -this.negamax(d - 1, -Infinity, -(alpha - bonus), 1) + bonus;
          pos.unmake();
          scores.set(m, s);
          if (s > alpha) { alpha = s; best = m; answer = m; }
        }
        moves = [best, ...moves.filter(m => m !== best).sort((a, b) => scores.get(b) - scores.get(a))];
        if (alpha > MATE - 1000) break;
      }
    } catch (e) {
      if (e !== STOP) throw e;
      while (pos.stack.length > base) pos.unmake();
    }
    return answer;
  }
}

export { Pos, uci, MATE };
