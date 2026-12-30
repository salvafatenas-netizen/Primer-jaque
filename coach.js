// El entrenador: compara la jugada hecha con todas las posibles y explica la diferencia.
import { Pos, search, material, positional, uci, sqName, MATE } from './engine.js';

const NAME = ['', 'peón', 'caballo', 'alfil', 'torre', 'dama', 'rey'];
const FEM = [false, false, false, false, true, true, false];
const WORTH = [0, 1, 3, 3, 5, 9, 0];
const a = t => (FEM[t] ? 'una ' : 'un ') + NAME[t];
const isMate = v => v > MATE - 100;
const isMated = v => v < -MATE + 100;

export function evaluateMoves(pos) {
  const list = pos.moves().map(m => {
    const pv = [];
    pos.make(m);
    const status = pos.status();
    const mate = status === 'mate';
    const stale = status === 'stalemate';
    const mat = mate ? MATE : stale ? 0 : -search(pos, 2, -Infinity, Infinity, 1, material, pv);
    pos.unmake();
    return { m, u: uci(m), mate, stale, mat, tie: 0, pv };
  });
  // Entre las que ganan lo mismo, se prefiere la mejor ubicada
  const top = Math.max(...list.map(x => x.mat));
  for (const x of list) {
    if (x.mat !== top || x.mate || x.stale) continue;
    pos.make(x.m);
    x.tie = -search(pos, 1, -Infinity, Infinity, 1, positional);
    pos.unmake();
  }
  return list.sort((x, y) => y.mat - x.mat || y.tie - x.tie);
}

// Mates en una que tiene el rival después de la jugada
function matesAfter(pos, m) {
  const out = [];
  pos.make(m);
  for (const r of pos.moves()) {
    pos.make(r);
    if (pos.inCheck() && !pos.moves().length) out.push(r);
    pos.unmake();
  }
  const list = out.map(r => ({ u: uci(r), san: pos.san(r) }));
  pos.unmake();
  return list;
}

// Recorre la continuación y anota la primera pieza propia que cae
function trace(pos, m, pv) {
  const line = [];
  let lost = 0, lostSq = '', gained = m.cap || 0, lostAt = -1;
  pos.make(m);
  let n = 0;
  for (const r of pv.slice(0, 5)) {
    line.push({ u: uci(r), san: pos.san(r), cap: r.cap });
    if (n % 2 === 0 && r.cap && !lost) { lost = r.cap; lostSq = sqName(r.t); lostAt = n; }
    if (n % 2 === 1 && r.cap && sqName(r.t) === lostSq && WORTH[r.cap] > WORTH[gained]) gained = r.cap;
    pos.make(r);
    n++;
  }
  while (n--) pos.unmake();
  pos.unmake();
  return { line, lost, lostSq, lostAt, gained };
}

export function analyze(fen, played) {
  const pos = new Pos(fen);
  const rival = pos.turn > 0 ? 'las negras' : 'las blancas';
  const list = evaluateMoves(pos);
  const mine = list.find(x => x.u === played);
  const best = list[0];
  const before = material(pos);
  const san = x => pos.san(x.m);
  const out = (kind, title, text, extra = {}) => ({
    kind, title, text, san: san(mine), played, fen,
    best: kind === 'bad' || kind === 'miss' ? best.u : null,
    bestSan: kind === 'bad' || kind === 'miss' ? san(best) : null, ...extra,
  });

  if (mine.mate) return out('great', '¡Jaque mate!', 'El rey rival está en jaque y no tiene cómo salir. Ganaste.');
  if (best.mate) return out('miss', 'Tenías jaque mate', `Con ${san(best)} ganabas en el acto. Antes de mover, mira si algún jaque deja al rey sin salida.`);
  if (mine.stale && before >= 300) return out('bad', 'Rey ahogado: tablas', `${rival[0].toUpperCase() + rival.slice(1)} no están en jaque y no pueden mover, así que la partida queda empatada aunque ibas ganando. Deja siempre una casilla libre, o da jaque mate.`);

  const threats = mine.stale ? [] : matesAfter(pos, mine.m);
  if (threats.length) {
    const avoidable = list.some(x => !x.stale && !matesAfter(pos, x.m).length);
    if (avoidable) return out('bad', '¡Cuidado con tu rey!', `Ahora ${rival} pueden darte jaque mate con ${threats[0].san}.`, { reply: threats[0].u });
    return out('ok', 'Ya no había salida', `${rival[0].toUpperCase() + rival.slice(1)} tienen jaque mate hagas lo que hagas. Deshaz un par de jugadas y busca dónde empezó el ataque.`);
  }
  if (isMated(mine.mat) && !isMated(best.mat)) return out('bad', '¡Cuidado con tu rey!', 'Con esta jugada te pueden forzar el jaque mate. Busca una que defienda al rey.', { reply: mine.pv[0] && uci(mine.pv[0]) });
  if (isMate(best.mat) && !isMate(mine.mat)) return out('miss', 'Había un mate en dos', `${san(best)} obligaba el jaque mate en la jugada siguiente.`);

  const loss = best.mat - mine.mat;
  if (loss >= 100) {
    const t = trace(pos, mine.m, mine.pv);
    if (mine.mat <= before - 100 && t.lost) {
      const first = t.line[0];
      const swap = t.gained ? ` Ganas ${a(t.gained)} a cambio, pero sales perdiendo.` : '';
      const text = t.lostAt === 0
        ? `${rival[0].toUpperCase() + rival.slice(1)} pueden jugar ${first.san} y capturar tu ${NAME[t.lost]} en ${t.lostSq}.${swap}`
        : `Si ${rival} responden ${first.san}, después vas a perder tu ${NAME[t.lost]}.${swap}`;
      return out('bad', t.lost === 1 ? 'Pierdes un peón' : `Pierdes tu ${NAME[t.lost]}`, text, { reply: first.u });
    }
    if (mine.mat <= before - 100) return out('bad', 'Pierdes material', `${rival[0].toUpperCase() + rival.slice(1)} salen ganando piezas después de esta jugada.`, { reply: t.line[0]?.u });
    const cap = best.m.cap;
    return out('miss', 'Podías ganar más', cap ? `Con ${san(best)} te llevabas ${a(cap)} y salías ganando.` : `${san(best)} ganaba material. Mira qué piezas rivales quedan atacadas.`);
  }

  // Jugadas sin pérdida: un comentario útil
  const type = Math.abs(pos.b[mine.m.f]);
  if (mine.m.cap && mine.mat >= before + 100) return out('great', '¡Buena captura!', `Con ${san(mine)} ganaste material. Cuenta siempre quién puede recapturar, como lo hiciste aquí.`);
  if (mine.m.fl & 6) return out('great', '¡Enrocaste!', 'Tu rey quedó más protegido y la torre entró al juego.');
  if (type === 5 && pos.full <= 4 && !mine.m.cap) return out('ok', 'Ojo con la dama', 'No pierdes nada ahora, pero sacar la dama tan pronto permite que la ataquen y te hagan perder tiempo. Primero saca caballos y alfiles.');
  if (pos.full <= 8 && (type === 2 || type === 3) && (mine.m.f >> 4) === (pos.turn > 0 ? 0 : 7)) return out('good', 'Buen desarrollo', 'Sacaste una pieza al juego. Así se empieza.');
  if (pos.full <= 3 && type === 1 && ['d4', 'e4', 'd5', 'e5'].includes(sqName(mine.m.t))) return out('good', 'Buen comienzo', 'Ese peón pelea por el centro y abre camino a tus piezas.');
  if (mine.mat < before - 50) return out('ok', 'Elegiste bien', 'Ibas a perder material con cualquier jugada, y esta está entre las que menos pierden.');
  return out('good', 'Jugada segura', 'No veo que pierdas nada en las próximas jugadas.');
}

export function hint(fen) {
  const pos = new Pos(fen);
  const best = evaluateMoves(pos)[0];
  return best ? { u: best.u, san: pos.san(best.m), mate: best.mate, cap: best.m.cap ? NAME[best.m.cap] : '' } : null;
}
