// Reglas y búsqueda de ajedrez. Tablero 0x88: a1 = 0, h1 = 7, a8 = 112.
// Piezas: 1 peón, 2 caballo, 3 alfil, 4 torre, 5 dama, 6 rey. Positivo = blancas.
export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const MATE = 100000;
const LETTERS = { p: 1, n: 2, b: 3, r: 4, q: 5, k: 6 };
export const sq = s => (s.charCodeAt(1) - 49) * 16 + (s.charCodeAt(0) - 97);
export const sqName = i => 'abcdefgh'[i & 7] + ((i >> 4) + 1);
export const uci = m => sqName(m.f) + sqName(m.t) + (m.pr ? 'pnbrqk'[m.pr - 1] : '');

const KNIGHT = [33, 31, 18, 14, -33, -31, -18, -14];
const DIAG = [17, 15, -17, -15];
const ORTHO = [16, -16, 1, -1];
const ALL = [...DIAG, ...ORTHO];

export class Pos {
  constructor(fen = START) { this.load(fen); }

  load(fen) {
    const [place, turn = 'w', castle = '-', ep = '-', half = '0', full = '1'] = fen.split(/\s+/);
    this.b = new Int8Array(128);
    this.wk = -1; this.bk = -1;
    let r = 7, f = 0;
    for (const c of place) {
      if (c === '/') { r--; f = 0; }
      else if (c >= '1' && c <= '8') f += +c;
      else {
        const t = LETTERS[c.toLowerCase()];
        const white = c !== c.toLowerCase();
        this.b[r * 16 + f] = white ? t : -t;
        if (t === 6) { if (white) this.wk = r * 16 + f; else this.bk = r * 16 + f; }
        f++;
      }
    }
    this.turn = turn === 'b' ? -1 : 1;
    this.castle = (castle.includes('K') ? 1 : 0) | (castle.includes('Q') ? 2 : 0) |
      (castle.includes('k') ? 4 : 0) | (castle.includes('q') ? 8 : 0);
    this.ep = ep === '-' ? -1 : sq(ep);
    this.half = +half; this.full = +full;
    this.stack = [];
    return this;
  }

  fen() {
    let out = '';
    for (let r = 7; r >= 0; r--) {
      let empty = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.b[r * 16 + f];
        if (!p) { empty++; continue; }
        if (empty) { out += empty; empty = 0; }
        const c = 'pnbrqk'[Math.abs(p) - 1];
        out += p > 0 ? c.toUpperCase() : c;
      }
      if (empty) out += empty;
      if (r) out += '/';
    }
    const c = (this.castle & 1 ? 'K' : '') + (this.castle & 2 ? 'Q' : '') + (this.castle & 4 ? 'k' : '') + (this.castle & 8 ? 'q' : '');
    return `${out} ${this.turn > 0 ? 'w' : 'b'} ${c || '-'} ${this.ep < 0 ? '-' : sqName(this.ep)} ${this.half} ${this.full}`;
  }

  // Clave para detectar repetición de posiciones
  key() { return this.fen().split(' ').slice(0, 4).join(' '); }

  attacked(s, by) {
    const b = this.b;
    let t = s - by * 15; if (!(t & 0x88) && b[t] === by) return true;
    t = s - by * 17; if (!(t & 0x88) && b[t] === by) return true;
    for (const d of KNIGHT) { t = s + d; if (!(t & 0x88) && b[t] === by * 2) return true; }
    for (const d of ALL) { t = s + d; if (!(t & 0x88) && b[t] === by * 6) return true; }
    for (const d of DIAG) {
      for (t = s + d; !(t & 0x88); t += d) {
        const p = b[t];
        if (p) { if (p === by * 3 || p === by * 5) return true; break; }
      }
    }
    for (const d of ORTHO) {
      for (t = s + d; !(t & 0x88); t += d) {
        const p = b[t];
        if (p) { if (p === by * 4 || p === by * 5) return true; break; }
      }
    }
    return false;
  }

  inCheck(side = this.turn) {
    const k = side > 0 ? this.wk : this.bk;
    return k >= 0 && this.attacked(k, -side);
  }

  pseudo() {
    const b = this.b, us = this.turn, out = [];
    const add = (f, t, fl = 0) => out.push({ f, t, fl, pr: 0, cap: fl & 1 ? 1 : Math.abs(b[t]) });
    const pawn = (f, t, fl = 0) => {
      const r = t >> 4;
      if (r === 0 || r === 7) for (const pr of [5, 4, 3, 2]) out.push({ f, t, fl, pr, cap: Math.abs(b[t]) });
      else add(f, t, fl);
    };
    for (let f = 0; f < 120; f++) {
      if (f & 0x88) { f += 7; continue; }
      const p = b[f];
      if (p * us <= 0) continue;
      const type = Math.abs(p);
      if (type === 1) {
        const one = f + 16 * us;
        if (!(one & 0x88) && !b[one]) {
          pawn(f, one);
          const two = one + 16 * us;
          if ((f >> 4) === (us > 0 ? 1 : 6) && !b[two]) add(f, two, 8);
        }
        for (const d of [15, 17]) {
          const t = f + d * us;
          if (t & 0x88) continue;
          if (b[t] * us < 0) pawn(f, t);
          else if (t === this.ep) add(f, t, 1);
        }
        continue;
      }
      if (type === 2 || type === 6) {
        for (const d of type === 2 ? KNIGHT : ALL) {
          const t = f + d;
          if (!(t & 0x88) && b[t] * us <= 0) add(f, t);
        }
      } else {
        for (const d of type === 3 ? DIAG : type === 4 ? ORTHO : ALL) {
          for (let t = f + d; !(t & 0x88); t += d) {
            if (b[t] * us > 0) break;
            add(f, t);
            if (b[t]) break;
          }
        }
      }
      if (type === 6) {
        const home = us > 0 ? 4 : 116;
        const bit = us > 0 ? 1 : 4;
        if (f === home && this.castle & (bit | bit * 2) && !this.attacked(home, -us)) {
          if (this.castle & bit && !b[home + 1] && !b[home + 2] && b[home + 3] === 4 * us &&
              !this.attacked(home + 1, -us)) add(f, home + 2, 2);
          if (this.castle & bit * 2 && !b[home - 1] && !b[home - 2] && !b[home - 3] && b[home - 4] === 4 * us &&
              !this.attacked(home - 1, -us)) add(f, home - 2, 4);
        }
      }
    }
    return out;
  }

  make(m) {
    const b = this.b, us = this.turn, piece = b[m.f];
    const capSq = m.fl & 1 ? m.t - 16 * us : m.t;
    this.stack.push({ m, piece, captured: b[capSq], capSq, castle: this.castle, ep: this.ep, half: this.half, wk: this.wk, bk: this.bk });
    this.half = Math.abs(piece) === 1 || b[capSq] ? 0 : this.half + 1;
    b[capSq] = 0;
    b[m.t] = m.pr ? m.pr * us : piece;
    b[m.f] = 0;
    if (m.fl & 2) { b[m.t - 1] = b[m.t + 1]; b[m.t + 1] = 0; }
    if (m.fl & 4) { b[m.t + 1] = b[m.t - 2]; b[m.t - 2] = 0; }
    if (piece === 6) { this.wk = m.t; this.castle &= ~3; }
    if (piece === -6) { this.bk = m.t; this.castle &= ~12; }
    for (const s of [m.f, m.t]) {
      if (s === 7) this.castle &= ~1;
      else if (s === 0) this.castle &= ~2;
      else if (s === 119) this.castle &= ~4;
      else if (s === 112) this.castle &= ~8;
    }
    this.ep = m.fl & 8 ? m.f + 16 * us : -1;
    if (us < 0) this.full++;
    this.turn = -us;
  }

  unmake() {
    const u = this.stack.pop();
    const b = this.b, m = u.m;
    this.turn = -this.turn;
    if (this.turn < 0) this.full--;
    b[m.f] = u.piece;
    b[m.t] = 0;
    b[u.capSq] = u.captured;
    if (m.fl & 2) { b[m.t + 1] = b[m.t - 1]; b[m.t - 1] = 0; }
    if (m.fl & 4) { b[m.t - 2] = b[m.t + 1]; b[m.t + 1] = 0; }
    this.castle = u.castle; this.ep = u.ep; this.half = u.half; this.wk = u.wk; this.bk = u.bk;
  }

  moves() {
    const us = this.turn;
    return this.pseudo().filter(m => {
      this.make(m);
      const ok = !this.inCheck(us);
      this.unmake();
      return ok;
    });
  }

  find(u) {
    return this.moves().find(m => uci(m) === u || (m.pr === 5 && uci(m) === u + 'q'));
  }

  // 'mate', 'stalemate', 'material', 'fifty' o null
  status() {
    if (!this.moves().length) return this.inCheck() ? 'mate' : 'stalemate';
    let minor = 0, other = 0;
    for (let i = 0; i < 120; i++) {
      if (i & 0x88) continue;
      const t = Math.abs(this.b[i]);
      if (t === 2 || t === 3) minor++;
      else if (t && t !== 6) other++;
    }
    if (!other && minor <= 1) return 'material';
    if (this.half >= 100) return 'fifty';
    return null;
  }

  // Notación en español: R D T A C
  san(m) {
    const type = Math.abs(this.b[m.f]);
    let s;
    if (m.fl & 2) s = 'O-O';
    else if (m.fl & 4) s = 'O-O-O';
    else {
      s = type > 1 ? ' PCATDR'[type].trim() : '';
      if (type > 1) {
        const rivals = this.moves().filter(o => o.t === m.t && o.f !== m.f && Math.abs(this.b[o.f]) === type);
        if (rivals.length) {
          if (!rivals.some(o => (o.f & 7) === (m.f & 7))) s += 'abcdefgh'[m.f & 7];
          else if (!rivals.some(o => (o.f >> 4) === (m.f >> 4))) s += (m.f >> 4) + 1;
          else s += sqName(m.f);
        }
      }
      if (m.cap) { if (type === 1) s += 'abcdefgh'[m.f & 7]; s += 'x'; }
      s += sqName(m.t);
      if (m.pr) s += '=' + ' PCATD'[m.pr];
    }
    this.make(m);
    if (this.inCheck()) s += this.moves().length ? '+' : '#';
    this.unmake();
    return s;
  }
}

/* ---------- Evaluación ---------- */
const VAL = [0, 100, 320, 330, 500, 900, 0];
const PLAIN = [0, 100, 300, 300, 500, 900, 0];

export function material(pos) {
  let s = 0;
  for (let i = 0; i < 120; i++) {
    if (i & 0x88) { i += 7; continue; }
    const p = pos.b[i];
    if (p) s += p > 0 ? PLAIN[p] : -PLAIN[-p];
  }
  return s * pos.turn;
}

export function positional(pos) {
  let s = 0, heavy = 0;
  for (let i = 0; i < 120; i++) {
    if (i & 0x88) continue;
    const t = Math.abs(pos.b[i]);
    if (t > 1 && t < 6) heavy += VAL[t];
  }
  const endgame = heavy < 2600;
  for (let i = 0; i < 120; i++) {
    if (i & 0x88) continue;
    const p = pos.b[i];
    if (!p) continue;
    const t = Math.abs(p), side = p > 0 ? 1 : -1;
    const f = i & 7, r = side > 0 ? i >> 4 : 7 - (i >> 4);
    const center = 3.5 - Math.max(Math.abs(f - 3.5), Math.abs((i >> 4) - 3.5));
    let v = VAL[t];
    if (t === 1) v += r * (endgame ? 12 : 4) + (f === 3 || f === 4 ? r * 6 : 0);
    else if (t === 2) v += center * 14 - (r === 0 ? 20 : 0);
    else if (t === 3) v += center * 8 - (r === 0 ? 18 : 0);
    else if (t === 4) v += r === 6 ? 20 : 0;
    else if (t === 5) v += center * 3;
    else v += endgame ? center * 15 : (r === 0 ? (f === 6 || f === 2 || f === 1 ? 40 : 10) : -20 * r);
    s += side * v;
  }
  return s * pos.turn;
}

/* ---------- Búsqueda ---------- */
const order = (pos, moves) => moves.sort((a, b) =>
  (b.cap * 10 + b.pr * 5 - (b.cap ? Math.abs(pos.b[b.f]) : 0)) - (a.cap * 10 + a.pr * 5 - (a.cap ? Math.abs(pos.b[a.f]) : 0)));

// La legalidad se revisa solo para las jugadas que de verdad se miran: es mucho más rápido.
function quiesce(pos, alpha, beta, ply, ev, pv, qd) {
  const us = pos.turn;
  const check = qd < 6 && pos.inCheck();
  let best = -Infinity;
  if (!check) {
    best = ev(pos);
    if (best >= beta || qd >= 10) return best;
    if (best > alpha) alpha = best;
  }
  const stand = best;
  let moves = pos.pseudo();
  if (!check) moves = moves.filter(m => (m.cap && stand + VAL[m.cap] + 250 > alpha) || m.pr === 5);
  let legal = 0;
  for (const m of order(pos, moves)) {
    pos.make(m);
    if (pos.inCheck(us)) { pos.unmake(); continue; }
    legal++;
    const child = [];
    const s = -quiesce(pos, -beta, -alpha, ply + 1, ev, child, qd + 1);
    pos.unmake();
    if (s > best) best = s;
    if (s > alpha) {
      alpha = s; pv.length = 0; pv.push(m, ...child);
      if (alpha >= beta) break;
    }
  }
  if (check && !legal) return -MATE + ply;
  return best;
}

export function search(pos, depth, alpha, beta, ply, ev, pv = []) {
  if (depth <= 0) return quiesce(pos, alpha, beta, ply, ev, pv, 0);
  const us = pos.turn;
  let best = -Infinity, legal = 0;
  for (const m of order(pos, pos.pseudo())) {
    pos.make(m);
    if (pos.inCheck(us)) { pos.unmake(); continue; }
    legal++;
    const child = [];
    const s = -search(pos, depth - 1, -beta, -alpha, ply + 1, ev, child);
    pos.unmake();
    if (s > best) best = s;
    if (s > alpha) {
      alpha = s; pv.length = 0; pv.push(m, ...child);
      if (alpha >= beta) break;
    }
  }
  if (!legal) return pos.inCheck() ? -MATE + ply : 0;
  return best;
}

// Jugada de la app según el nivel (1 muy fácil, 2 fácil, 3 normal)
export function chooseMove(fen, level, rnd = Math.random) {
  const pos = new Pos(fen);
  const moves = pos.moves();
  if (!moves.length) return null;
  if (level === 1 && rnd() < 0.45) return uci(moves[Math.floor(rnd() * moves.length)]);
  const noise = [0, 90, 55, 8][level];
  let best = null, score = -Infinity;
  for (const m of moves) {
    pos.make(m);
    let s;
    if (level === 1) s = pos.status() === 'mate' ? MATE : -positional(pos);
    else s = -search(pos, level === 2 ? 1 : 2, -Infinity, -(score - noise * 2 - 1), 1, positional);
    if (level > 1 && (pos.status() === 'stalemate')) s = 0;
    pos.unmake();
    s += (rnd() * 2 - 1) * noise;
    if (s > score) { score = s; best = m; }
  }
  return uci(best);
}

/* ---------- Mates forzados (para los ejercicios) ---------- */
const checksFirst = (pos, moves) => moves.map(m => {
  pos.make(m);
  const k = pos.inCheck() ? 2 : m.cap ? 1 : 0;
  pos.unmake();
  return [k, m];
}).sort((a, b) => b[0] - a[0]).map(x => x[1]);

// El que mueve, ¿puede forzar mate en n jugadas suyas o menos?
export function canMate(pos, n) {
  const moves = n === 1 ? pos.moves() : checksFirst(pos, pos.moves());
  for (const m of moves) {
    pos.make(m);
    const ok = n === 1 ? pos.inCheck() && !pos.moves().length : isLost(pos, n);
    pos.unmake();
    if (ok) return true;
  }
  return false;
}

// Después de la jugada atacante: ¿el defensor no puede evitar el mate? (n cuenta la jugada ya hecha)
export function isLost(pos, n) {
  const replies = pos.moves();
  if (!replies.length) return pos.inCheck();
  if (n <= 1) return false;
  for (const r of replies) {
    pos.make(r);
    const ok = canMate(pos, n - 1);
    pos.unmake();
    if (!ok) return false;
  }
  return true;
}

export function mateMoves(pos, n) {
  return pos.moves().filter(m => {
    pos.make(m);
    const ok = isLost(pos, n);
    pos.unmake();
    return ok;
  });
}

// La defensa que más demora el mate (left = jugadas que le quedan al atacante)
export function bestDefense(pos, left) {
  const replies = pos.moves();
  for (let n = left - 1; n >= 1; n--) {
    const tough = replies.filter(r => {
      pos.make(r);
      const ok = !canMate(pos, n);
      pos.unmake();
      return ok;
    });
    if (tough.length) return order(pos, tough)[0];
  }
  return order(pos, replies)[0];
}
