// Los rivales: quiénes son, cómo juegan y cuánto ELO tienen.
import { Pos, START, uci } from './engine.js';
import { Searcher, evaluate, hashOf, MATE, STOP } from './strong.js';

// El ELO es una estimación propia (ver ratings.js)
import { RATINGS } from './ratings.js';

const piece = (pos, m) => Math.abs(pos.b[m.f]);
const dist = (a, b) => Math.max(Math.abs((a & 7) - (b & 7)), Math.abs((a >> 4) - (b >> 4)));

const LIST = [
  { id: 'tita', pace: 1100, name: 'Tita la Tortuga', short: 'Tita', blurb: 'Piensa lento y se distrae. Ideal para tu primera victoria.',
    blunder: 0.55, depth: 1, noise: 160, quiet: false,
    says: { start: 'Voy despacito, ¿ya?', win: '¡Gané! Ni yo me lo creo.', lose: 'Bien jugado. Me voy a mi caparazón.', draw: 'Tablas. Qué tranquilidad.', capture: '¡Mira lo que encontré!', check: 'Jaque… creo.' } },
  { id: 'pipo', pace: 300, name: 'Pipo el Conejo', short: 'Pipo', blurb: 'Apurado. Le encanta avanzar peones y capturar sin mirar.',
    blunder: 0.22, depth: 1, noise: 110, quiet: false, bias: (pos, m) => (piece(pos, m) === 1 ? 35 : 0),
    says: { start: '¡Ya, ya, empecemos!', win: '¡Rapidito y ganado!', lose: 'Salté antes de mirar.', draw: 'Empate. ¿Otra? ¡Ahora!', capture: '¡Ñam!', check: '¡Jaque, jaque!' } },
  { id: 'michi', pace: 650, name: 'Michi la Gata', short: 'Michi', blurb: 'Juguetona con los caballos. Castiga las piezas que regalas.',
    blunder: 0.26, depth: 1, noise: 120, quiet: true, bias: (pos, m) => (piece(pos, m) === 2 ? 40 : 0),
    says: { start: 'Cuida tus piezas, me gusta jugar con ellas.', win: 'Miau. Otra presa.', lose: 'Me quedo con seis vidas.', draw: 'Ni tú ni yo.', capture: 'Esa estaba suelta.', check: 'Jaque, con las garras.' } },
  { id: 'rufo', pace: 600, name: 'Rufo el Zorro', short: 'Rufo', blurb: 'Atacante. Busca trampas cerca de tu rey.',
    blunder: 0.14, depth: 2, noise: 75, quiet: true,
    bias: (pos, m) => { const king = pos.turn > 0 ? pos.bk : pos.wk; return Math.max(0, 4 - dist(m.t, king)) * 14; },
    says: { start: 'Tengo un par de trucos preparados.', win: 'Caíste en la trampa.', lose: 'Esta vez fuiste más astuto.', draw: 'Nos leímos las trampas.', capture: 'Gracias por el regalo.', check: 'Jaque. ¿Y ahora?' } },
  { id: 'olga', pace: 900, name: 'Olga la Búho', short: 'Olga', blurb: 'Paciente y ordenada. Enroca, desarrolla y casi no regala nada.',
    blunder: 0.04, depth: 3, noise: 45, quiet: true, bias: (pos, m) => (m.fl & 6 ? 45 : piece(pos, m) === 5 && pos.full < 8 ? -40 : 0),
    says: { start: 'Sin apuro. Cada pieza en su lugar.', win: 'La paciencia paga.', lose: 'Excelente. Calculaste mejor.', draw: 'Partida equilibrada.', capture: 'Todo a su tiempo.', check: 'Jaque.' } },
  { id: 'bruno', pace: 600, name: 'Bruno el Lobo', short: 'Bruno', blurb: 'Fuerte. Ve combinaciones de varias jugadas.',
    nodes: 2500, maxDepth: 3, blunder: 0.02,
    says: { start: 'Muéstrame de qué eres capaz.', win: 'Sigue entrenando.', lose: 'Respeto. Me ganaste.', draw: 'Peleaste bien.', capture: 'No perdono.', check: 'Jaque.' } },
  { id: 'aguila', pace: 500, name: 'Maestra Águila', short: 'Águila', blurb: 'La más difícil. Mira todo el tablero y no afloja.',
    nodes: 150000, maxDepth: 12, noise: 0,
    says: { start: 'Juega tu mejor partida.', win: 'Buena lucha. Vuelve pronto.', lose: 'Extraordinario. Te lo ganaste.', draw: 'Pocos me sacan tablas.', capture: 'Precisión.', check: 'Jaque.' } },
];

export const BOTS = LIST.map(b => ({ ...b, elo: RATINGS[b.id] }));

// Nova, la que habla: juega como Michi, Olga o Águila según el nivel que elijas
export const NOVA = [['nova1', 'michi', 'Tranquila'], ['nova2', 'olga', 'Difícil'], ['nova3', 'aguila', 'Brígida']].map(([id, like, level]) => ({
  ...BOTS.find(b => b.id === like), id, face: 'nova', level, name: 'Nova', short: 'Nova',
  blurb: 'Juega contigo y te va hablando durante la partida.',
  says: { start: '¿Jugamos? Yo te voy comentando.', win: 'Buena partida.', lose: 'Me ganaste.', draw: 'Tablas.', capture: '', check: '' },
}));
export const botById = id => BOTS.find(b => b.id === id) || NOVA.find(b => b.id === id) || BOTS[0];

// Reconstruye la partida y guarda las posiciones por las que pasó
function replay(moves) {
  const pos = new Pos(START), seen = new Set();
  for (const u of moves) {
    seen.add(hashOf(pos).join(','));
    pos.make(pos.find(u));
  }
  return { pos, seen };
}

// time: milisegundos que puede pensar como máximo (lo limita el reloj)
export function botMove(moves, id, time = 4000, rnd = Math.random) {
  const bot = botById(id);
  const { pos, seen } = replay(moves);
  const legal = pos.moves();
  if (!legal.length) return null;
  // Desde Michi en adelante nunca dejan pasar un mate en una
  if (bot.id !== 'tita' && bot.id !== 'pipo') {
    for (const m of legal) {
      pos.make(m);
      const mate = pos.inCheck() && !pos.moves().length;
      pos.unmake();
      if (mate) return uci(m);
    }
  }
  if (bot.blunder && rnd() < bot.blunder) return uci(legal[Math.floor(rnd() * legal.length)]);

  const bias = m => (bot.bias ? bot.bias(pos, m) : 0);
  const opening = moves.length < 8;
  if (bot.nodes && !(opening && legal.length > 1)) {
    return uci(new Searcher(pos, seen).think({ nodes: bot.nodes, time, maxDepth: bot.maxDepth, bias }));
  }
  // Los rivales más suaves (y todos en la apertura, para variar) puntúan cada jugada con algo de azar
  const search = new Searcher(pos, seen);
  search.deadline = Date.now() + Math.max(time, 250) * 3;
  const depth = bot.nodes ? 3 : bot.depth;
  const noise = bot.nodes ? 22 : bot.noise;
  const extra = new Map(legal.map(m => [m, bias(m)]));
  let best = legal[0], score = -Infinity;
  const base = pos.stack.length;
  try {
    for (const m of legal) {
      pos.make(m);
      let s;
      if (!pos.moves().length) s = pos.inCheck() ? MATE : 0;
      else if (depth === 1) s = bot.quiet === false ? -evaluate(pos) : -search.quiesce(-Infinity, Infinity, 1);
      else s = -search.negamax(depth - 1, -Infinity, Infinity, 1);
      pos.unmake();
      s += extra.get(m) + (rnd() * 2 - 1) * noise;
      if (s > score) { score = s; best = m; }
    }
  } catch (e) {
    if (e !== STOP) throw e;
    while (pos.stack.length > base) pos.unmake();
  }
  return uci(best);
}
