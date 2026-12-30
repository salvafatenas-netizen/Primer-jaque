// Revisión de partida: el motor mira cada jugada y le pone una etiqueta.
import { Pos, START, sqName, uci } from './engine.js';
import { Searcher, hashOf, STOP, MATE } from './strong.js';

export const KINDS = [
  { id: 'brilliant', name: 'Brillante', plural: 'Brillantes', mark: '!!' },
  { id: 'great', name: 'Genial', plural: 'Geniales', mark: '!' },
  { id: 'excellent', name: 'Excelente', plural: 'Excelentes', mark: '★' },
  { id: 'good', name: 'Buena', plural: 'Buenas', mark: '✓' },
  { id: 'mistake', name: 'Error', plural: 'Errores', mark: '?' },
  { id: 'miss', name: 'Omisión', plural: 'Omisiones', mark: '✕' },
  { id: 'blunder', name: 'Error grave', plural: 'Errores graves', mark: '??' },
];
const kindOf = id => KINDS.find(k => k.id === id);

/* ---------- El motor mira una jugada (corre en segundo plano) ---------- */
const SURE = MATE - 1000;
export const winChance = cp => (cp > SURE ? 1 : cp < -SURE ? 0 : 1 / (1 + Math.exp(-0.00368208 * cp)));
const toCp = w => Math.round(Math.log(w / (1 - w)) / 0.00368208);
const VALUE = [0, 1, 3, 3, 5, 9, 0];

// Cuántos puntos de material gana quien mueve capturando en esa casilla
function exchange(pos, at) {
  const takers = pos.moves().filter(m => m.t === at && m.cap);
  if (!takers.length) return 0;
  const rank = m => { const t = Math.abs(pos.b[m.f]); return t === 6 ? 100 : VALUE[t]; };
  const m = takers.reduce((a, b) => (rank(b) < rank(a) ? b : a));
  const got = VALUE[m.cap];
  pos.make(m);
  const gain = got - exchange(pos, at);
  pos.unmake();
  return Math.max(0, gain);
}

// ¿La jugada deja a propósito una pieza para que se la coman? Devuelve qué pieza.
function sacrifice(pos, m) {
  const us = pos.turn, taken = m.cap ? VALUE[m.cap] : 0;
  const hanging = at => {
    const ep = pos.ep;
    pos.turn = -us; pos.ep = -1;
    const g = exchange(pos, at);
    pos.turn = us; pos.ep = ep;
    return g;
  };
  const already = new Set();
  for (let i = 0; i < 120; i++) {
    if (i & 0x88) continue;
    const t = pos.b[i] * us;
    if (t > 1 && t < 6 && i !== m.f && hanging(i) > 0) already.add(i);
  }
  let given = 0, piece = 0;
  pos.make(m);
  for (let i = 0; i < 120; i++) {
    if (i & 0x88) continue;
    const t = pos.b[i] * us;
    if (t < 2 || t > 5 || already.has(i)) continue;
    const g = exchange(pos, i);
    if (g >= 3 && g - taken >= 2 && g - taken > given) { given = g - taken; piece = t; }
  }
  pos.unmake();
  return piece;
}

// Recapturar o llevarse una pieza regalada no tiene mérito especial
function easyGrab(pos, m, previous) {
  if (!m.cap) return false;
  if (previous && previous.slice(2, 4) === sqName(m.t)) return true;
  pos.make(m);
  const back = exchange(pos, m.t);
  pos.unmake();
  return VALUE[m.cap] - back > 0;
}

export function probe(moves, ply, budget = 25000) {
  const pos = new Pos(START), seen = new Set();
  for (let i = 0; i < ply; i++) { seen.add(hashOf(pos).join(',')); pos.make(pos.find(moves[i])); }
  const legal = pos.moves();
  const played = pos.find(moves[ply]);
  const search = new Searcher(pos, seen);
  const value = (m, depth, alpha = -Infinity, beta = Infinity) => {
    search.path = [hashOf(pos).join(',')];
    pos.make(m);
    const s = -search.negamax(depth - 1, -beta, -alpha, 1);
    pos.unmake();
    return s;
  };
  // Ejecuta con un tope de posiciones; si se pasa, devuelve `otherwise`
  const limited = (nodes, run, otherwise) => {
    const base = pos.stack.length;
    search.maxNodes = search.nodes + nodes;
    try { return run(); }
    catch (e) {
      if (e !== STOP) throw e;
      while (pos.stack.length > base) pos.unmake();
      return otherwise;
    } finally { search.maxNodes = Infinity; }
  };
  const root = (list, depth) => {
    let alpha = -Infinity, top = list[0];
    for (const m of list) {
      const s = value(m, depth, alpha);
      if (s > alpha) { alpha = s; top = m; }
    }
    return { top, score: alpha };
  };

  let order = legal.slice(), { top: best, score } = root(order, 1), depth = 1;
  for (let d = 2; d <= 10 && Math.abs(score) <= SURE; d++) {
    order = [best, ...order.filter(m => m !== best)];
    const next = limited(d <= 3 ? Infinity : budget - search.nodes, () => root(order, d), null);
    if (!next) break;
    ({ top: best, score } = next);
    depth = d;
    if (d >= 3 && search.nodes >= budget) break;
  }
  depth = Math.max(depth, 3);

  let same = uci(played) === uci(best);
  let cpPlayed = same ? score : value(played, depth);
  if (!same && cpPlayed >= score) { best = played; score = cpPlayed; same = true; }

  pos.make(played);
  const replies = pos.moves();
  const mate = !replies.length && pos.inCheck();
  pos.unmake();

  const mistakeSize = score - cpPlayed;
  const others = legal.filter(m => uci(m) !== uci(played));
  const anyOtherOver = cp => limited(budget * 2, () => others.some(m => value(m, depth, cp, cp + 1) > cp), true);

  let only = false, sac = 0, easyWin = false;
  if (!mate && others.length) {
    const w = winChance(score);
    if (same && w > 0.2 && !easyGrab(pos, played, moves[ply - 1])) only = !anyOtherOver(toCp(Math.min(w, 1) - 0.2));
    if (w - winChance(cpPlayed) <= 0.02) {
      sac = sacrifice(pos, played);
      if (sac) easyWin = anyOtherOver(toCp(0.9));
    }
  }

  let reply = null;
  if (mistakeSize >= 100 && replies.length) {
    pos.make(played);
    const r = root(replies, Math.max(2, depth - 1)).top;
    reply = { u: uci(r), san: pos.san(r), cap: r.cap };
    pos.unmake();
  }

  return {
    san: pos.san(played), best: uci(best), bestSan: pos.san(best), same,
    cpBest: score, cpPlayed, forced: legal.length === 1, mate,
    mateIn: score > SURE ? Math.ceil((MATE - score) / 2) : 0,
    only, sac, easyWin, reply,
  };
}

/* ---------- La etiqueta ---------- */
// `prev` es lo que se vio de la jugada anterior (la del otro)
export function classify(raw, prev) {
  if (raw.mate) return 'excellent';
  if (raw.forced || raw.cpBest < -SURE) return 'good';
  const best = winChance(raw.cpBest), mine = winChance(raw.cpPlayed), loss = best - mine;
  const clamp = v => Math.max(-2000, Math.min(2000, v));
  const lost = clamp(raw.cpBest) - clamp(raw.cpPlayed);
  if (raw.mateIn && raw.mateIn <= 3 && raw.cpPlayed <= SURE) return mine >= 0.5 ? 'miss' : 'blunder';
  if (raw.sac && !raw.easyWin && loss <= 0.02 && mine >= 0.45) return 'brilliant';
  if (raw.only && loss <= 0.02) return 'great';
  // Omisión: el otro se equivocó y no se aprovechó
  if (prev && loss > 0.1) {
    const before = 1 - winChance(prev.cpBest);
    if (best - before > 0.1 && mine >= before - 0.05) return 'miss';
  }
  if (loss > 0.2) return 'blunder';
  if (loss > 0.1 || lost >= 500) return 'mistake';
  if (loss <= 0.02 && lost <= 60) return 'excellent';
  return 'good';
}

const PIECE = ['', 'un peón', 'un caballo', 'un alfil', 'una torre', 'la dama', 'el rey'];

export function explain(raw, kind, mine) {
  const best = raw.same ? '' : raw.bestSan;
  const answer = raw.reply ? ` La respuesta fuerte es ${raw.reply.san}${raw.reply.cap ? `, que se lleva ${PIECE[raw.reply.cap]}` : ''}.` : '';
  if (kind === 'brilliant') return `${mine ? 'Entregaste' : 'Entregó'} ${PIECE[raw.sac]} a propósito y aun así la posición no empeora. Es muy difícil de ver.`;
  if (kind === 'great') return mine ? 'Era la única jugada que mantenía tu posición, y la encontraste.' : 'Era su única jugada realmente buena, y la encontró.';
  if (raw.mate) return '¡Jaque mate!';
  if (kind === 'excellent') return raw.same ? 'Es la mejor jugada.' : `Casi tan buena como la mejor, ${best}.`;
  if (kind === 'good') {
    if (raw.forced) return 'Era la única jugada posible.';
    if (raw.cpBest < -SURE) return 'Ya no había forma de evitar el jaque mate.';
    return best ? `Jugada correcta. Un poco mejor era ${best}.` : 'Jugada correcta.';
  }
  if (kind === 'miss') {
    return raw.mateIn && raw.mateIn <= 3
      ? `Había jaque mate${raw.mateIn > 1 ? ` en ${raw.mateIn}` : ''} empezando con ${best}.`
      : `Había una oportunidad y se dejó pasar. Lo mejor era ${best}.`;
  }
  if (raw.cpPlayed < -SURE) return `Permite que den jaque mate${raw.reply ? `, empezando con ${raw.reply.san}` : ''}. Lo mejor era ${best}.`;
  return `${kind === 'blunder' ? 'Cambia el rumbo de la partida.' : 'Empeora la posición.'}${answer} Lo mejor era ${best}.`;
}

/* ---------- La pantalla ---------- */
export function createReview(ui) {
  const { board, show, openStage, setSay, current, mark, newToken, stale, buttons, engine, analyst } = ui;
  const done = new Map(); // revisiones ya hechas mientras la app siga abierta

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const badge = id => el('span', `mk k-${id}`, kindOf(id).mark);

  // moves: jugadas; color: el tuyo (1 o -1); rival: nombre; back: [texto, función]
  async function open({ moves: list, color, rival, back }) {
    const t = newToken();
    mark('jugar');
    Object.assign(current, { tab: 'jugar', lesson: null, puzzle: null });
    const moves = [...list];
    openStage('Revisión de la partida', '', back);
    const flipped = color < 0;
    board.set({ pos: new Pos(START), flipped });

    const key = moves.join(' ');
    if (!done.has(key)) done.set(key, []);
    const raws = done.get(key);

    const progress = el('div', 'card');
    const label = el('p'), meter = el('div', 'meter'), fill = el('i');
    meter.appendChild(fill);
    progress.append(el('h3', '', 'Analizando la partida…'), label, meter);
    const count = () => raws.filter(Boolean).length;
    const tick = () => { label.textContent = `${count()} de ${moves.length} jugadas`; fill.style.width = `${(100 * count()) / moves.length}%`; };
    tick();
    if (count() < moves.length) show(progress);

    // Dos ayudantes a la vez para terminar antes
    let next = 0;
    const work = async run => {
      while (next < moves.length && !stale(t)) {
        const i = next++;
        if (raws[i]) continue;
        raws[i] = await run('probe', moves, i);
        if (!stale(t)) tick();
      }
    };
    try { await Promise.all([work(analyst), work(engine)]); }
    catch {
      if (stale(t)) return;
      const c = el('div', 'card bad');
      c.append(el('h3', '', 'No pude revisar la partida'), el('p', '', 'Vuelve a intentarlo.'));
      return show(c, buttons([['Reintentar', () => open({ moves, color, rival, back }), true], [back[0], back[1]]]));
    }
    if (stale(t) || count() < moves.length) return;
    paint(t, { moves, color, rival, raws });
  }

  function paint(t, { moves, color, rival, raws }) {
    const kinds = raws.map((r, i) => classify(r, raws[i - 1]));
    const isMine = i => (i % 2 === 0) === (color > 0);
    const flipped = color < 0;
    let at = 0, showBest = false;

    /* Resumen */
    const summary = el('div', 'card');
    const table = el('table', 'counts');
    const head = el('tr');
    head.append(el('th', '', ''), el('th', '', 'Tú'), el('th', '', rival));
    table.appendChild(head);
    for (const k of KINDS) {
      const row = el('tr');
      const name = el('th');
      name.append(badge(k.id), el('span', '', k.plural));
      row.append(name, ...[true, false].map(mine => el('td', '', kinds.filter((x, i) => x === k.id && isMine(i) === mine).length)));
      table.appendChild(row);
    }
    summary.append(el('h3', '', 'Resumen'), table, el('p', 'fine', 'Las etiquetas las calcula el motor de la app. Es una ayuda para aprender y puede diferir de lo que diría un motor profesional.'));

    /* Todas las jugadas */
    const all = el('table', 'sheet graded');
    all.setAttribute('aria-label', 'Jugadas con su etiqueta');
    const cells = [];
    for (let i = 0; i < moves.length; i += 2) {
      const row = el('tr');
      row.appendChild(el('td', '', i / 2 + 1));
      for (const j of [i, i + 1]) {
        const td = el('td');
        if (j < moves.length) {
          const b = el('button', 'ply');
          b.type = 'button';
          const words = el('span', '');
          words.append(el('strong', '', raws[j].san), el('small', '', kindOf(kinds[j]).name));
          b.append(badge(kinds[j]), words);
          b.onclick = () => { go(j + 1); document.querySelector('#main').scrollTop = 0; };
          cells[j] = b;
          td.appendChild(b);
        }
        row.appendChild(td);
      }
      all.appendChild(row);
    }

    const verdict = el('div');
    show(verdict, summary, all);

    function positionAfter(n) {
      const pos = new Pos(START);
      for (let i = 0; i < n; i++) pos.make(pos.find(moves[i]));
      return pos;
    }
    const squares = u => [u.slice(0, 2), u.slice(2, 4)];

    function go(n, animate = false) {
      at = Math.max(0, Math.min(moves.length, n));
      showBest = false;
      draw(animate);
    }
    function draw(animate = false) {
      const i = at - 1;
      cells.forEach((c, j) => c.toggleAttribute('aria-current', j === i));
      const nav = [['‹ Anterior', () => go(at - 1), false, at === 0], ['Siguiente ›', () => go(at + 1, true), true, at === moves.length]];
      if (i < 0) {
        board.set({ pos: new Pos(START), flipped });
        setSay('Avanza jugada por jugada o toca una en la lista.');
        const c = el('div', 'card');
        c.append(el('h3', '', 'Inicio de la partida'));
        const bad = kinds.findIndex((k, j) => isMine(j) && ['mistake', 'miss', 'blunder'].includes(k));
        const actions = [...nav];
        if (bad >= 0) actions.push(['Ir a mi primer error', () => go(bad + 1)]);
        c.appendChild(buttons(actions));
        return verdict.replaceChildren(c);
      }
      const r = raws[i], k = kindOf(kinds[i]), mine = isMine(i);
      const better = !r.same && !['brilliant', 'great'].includes(k.id);
      setSay(mine ? 'Tu jugada.' : `Jugada de ${rival}.`);
      if (showBest) {
        board.set({ pos: positionAfter(i), flipped, arrows: [squares(r.best)] });
      } else {
        const reply = r.reply && ['mistake', 'blunder'].includes(k.id) ? [[...squares(r.reply.u), 'danger']] : [];
        board.set({ pos: positionAfter(at), flipped, last: squares(moves[i]), arrows: reply, animate,
          badge: { sq: moves[i].slice(2, 4), kind: k.id, mark: k.mark } });
      }
      const c = el('div', `card verdict k-${k.id}`);
      const title = el('h3');
      title.append(badge(k.id), el('span', '', `${Math.floor(i / 2) + 1}${i % 2 ? '…' : '.'} ${r.san} · ${k.name}`));
      const actions = [...nav];
      if (better) actions.push(showBest
        ? ['Volver a la jugada', () => { showBest = false; draw(); }]
        : ['Ver la mejor', () => { showBest = true; draw(); }]);
      // Los botones van arriba del texto para que no se muevan al avanzar
      c.append(title, buttons(actions), el('p', '', showBest ? `Antes de la jugada: la flecha azul marca ${r.bestSan}.` : explain(r, k.id, mine)));
      verdict.replaceChildren(c);
    }
    draw();
  }

  return { open };
}
