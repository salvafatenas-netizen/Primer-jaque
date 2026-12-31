// Pantallas de Primer Jaque: Aprender, Ejercicios y Profe (Jugar está en play.js).
import { Pos, sq, sqName, uci, mateMoves, isLost, bestDefense } from './engine.js';
import { analyze, hint } from './coach.js';
import { createBoard, pieceSvg } from './board.js';
import { LESSONS, CATEGORIES, LEVELS, PUZZLES } from './content.js';
import { profeSvg, askProfe, errorText, facts } from './profe.js';
import { createPlay, replay, outcome } from './play.js';
import { createStudy } from './study.js';
import { createFriend } from './friend.js';
import { createReview, probe } from './review.js';
import { BOTS, botById, botMove } from './bots.js';
import { FIRST_RATING } from './elo.js';
import { setupLook } from './themes.js';
import { hush } from './voice.js';
import { setupInstall } from './install.js';

const $ = s => document.querySelector(s);
const main = $('#main'), home = $('#home'), stage = $('#stage'), head = $('#head'), panel = $('#panel'), promo = $('#promo');
const board = createBoard($('#board'));
// Fuera de Claude (la versión web) no hay profe con IA
const ai = !!window.claude?.use;
if (!ai) {
  $('nav [data-tab="profe"]').hidden = true;
  document.body.classList.add('solo');
}
const wait = ms => new Promise(r => setTimeout(r, ms));
let token = 0; // cambia al salir de una pantalla: descarta respuestas atrasadas

/* ---------- Guardado ---------- */
const KEY = 'primer-jaque-v1';
const data = { lessons: {}, puzzles: {}, stats: { games: 0, wins: 0 }, study: {}, game: null, settings: {}, elo: {} };
try { Object.assign(data, JSON.parse(localStorage.getItem(KEY)) || {}); } catch { /* sin almacenamiento */ }
data.settings = { color: 'w', coach: true, rated: true, clock: '10+0', board: 'torneo', look: 'dark', voice: true, ...data.settings };
data.elo = { rating: FIRST_RATING, games: 0, wins: 0, updated: 0, history: [], beaten: {}, ...data.elo };
let cloud = null, cloudReady = false, writing = Promise.resolve(), sent = '';
const progress = () => ({ lessons: data.lessons, puzzles: data.puzzles, study: data.study, stats: data.stats, elo: data.elo });
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* sin almacenamiento */ }
  const now = JSON.stringify(progress());
  if (cloud && cloudReady && now !== sent) {
    sent = now;
    writing = writing.then(() => cloud.set(JSON.parse(now))).catch(() => { sent = ''; });
  }
}
function merge(other) {
  Object.assign(data.lessons, other.lessons);
  Object.assign(data.puzzles, other.puzzles);
  Object.assign(data.study, other.study);
  for (const k of ['games', 'wins']) data.stats[k] = Math.max(data.stats[k] || 0, other.stats?.[k] || 0);
  // El ELO válido es el del dispositivo que lleva más partidas
  const elo = other.elo;
  if (elo && (elo.games > data.elo.games || (elo.games === data.elo.games && elo.updated > data.elo.updated))) data.elo = { ...data.elo, ...elo };
}
async function connectCloud() {
  if (!window.claude?.use) return;
  const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
  const id = db && user && await user.id();
  if (!id) return;
  const ref = db.doc(`data/users/${id}/progreso`);
  ref.onSnapshot(snap => {
    if (snap.exists) merge(snap.data());
    if (!snap.metadata?.fromCache) { cloud = ref; cloudReady = true; }
    save();
    if (!home.hidden && (current.tab === 'aprender' || current.tab === 'ejercicios')) showHome(current.tab);
    else if (!home.hidden && current.tab === 'jugar') play.lobby();
  }, () => {});
}

/* ---------- Motor en segundo plano ---------- */
const local = { botMove, analyze, hint, probe };
function startEngine() {
  let worker = null, seq = 0;
  const pending = new Map();
  const ready = new Promise(done => {
    try {
      const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      w.onmessage = ({ data: msg }) => {
        if (msg.ready) { worker = w; done(); return; }
        const job = pending.get(msg.id);
        pending.delete(msg.id);
        if (job) msg.error ? job.reject(new Error(msg.error)) : job.resolve(msg.result);
      };
      w.onerror = () => { worker = null; done(); for (const job of pending.values()) job.fallback(); pending.clear(); };
    } catch { done(); }
  });
  return async (job, ...args) => {
    await Promise.race([ready, wait(1500)]);
    const here = () => local[job](...args);
    if (!worker) { await wait(30); return here(); }
    return new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject, fallback: () => resolve(here()) });
      worker.postMessage({ id, job, args });
    });
  };
}
const engine = startEngine(), analyst = startEngine();

/* ---------- Piezas comunes ---------- */
const current = { tab: 'aprender', lesson: null, step: 0, puzzle: null };
const targetsFrom = pos => from => pos.moves().filter(m => m.f === sq(from)).map(m => sqName(m.t));

function askPromotion(white) {
  return new Promise(resolve => {
    const names = { q: 'dama', r: 'torre', b: 'alfil', n: 'caballo' };
    promo.innerHTML = Object.keys(names).map(k => `<button type="button" data-p="${k}" aria-label="Coronar ${names[k]}">${pieceSvg((white ? 'w' : 'b') + k)}</button>`).join('');
    promo.hidden = false;
    promo.onclick = e => { const b = e.target.closest('button'); if (b) { promo.hidden = true; resolve(b.dataset.p); } };
  });
}
async function toMove(pos, from, to) {
  const options = pos.moves().filter(m => m.f === sq(from) && m.t === sq(to));
  if (options.length > 1) {
    const k = await askPromotion(pos.turn > 0);
    return options.find(m => uci(m).endsWith(k));
  }
  return options[0];
}
const buttons = list => {
  const row = document.createElement('div');
  row.className = 'row';
  for (const [label, action, primary, disabled] of list) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn' + (primary ? ' primary' : '');
    b.textContent = label;
    b.disabled = !!disabled;
    b.onclick = action;
    row.appendChild(b);
  }
  return row;
};
const MOODS = { good: 'feliz', great: 'feliz', bad: 'preocupado', miss: 'pensando', note: 'hola' };
const card = (kind, title, text) => {
  const c = document.createElement('div');
  c.className = 'card ' + kind;
  if (MOODS[kind] && title) c.insertAdjacentHTML('afterbegin', `<span class="face">${profeSvg(MOODS[kind])}</span>`);
  if (title) c.appendChild(Object.assign(document.createElement('h3'), { textContent: title }));
  if (text) c.appendChild(Object.assign(document.createElement('p'), { textContent: text }));
  return c;
};
const show = (...nodes) => panel.replaceChildren(...nodes.filter(Boolean));

// Respuesta de la IA dentro de una tarjeta, escribiéndose a medida que llega
let thinking = null;
function profeAnswer(question, data, history) {
  thinking?.abort();
  const control = (thinking = new AbortController());
  const bubble = card('note', 'Profe Gambito', 'Déjame pensar…');
  const text = bubble.querySelector('p'), face = bubble.querySelector('.face');
  face.innerHTML = profeSvg('pensando');
  const write = value => {
    text.textContent = value;
    if (!face.querySelector('.hola')) face.innerHTML = profeSvg('hola');
    face.firstElementChild.classList.add('talking');
  };
  const done = askProfe({ question, data, history, onText: write, signal: control.signal })
    .then(value => { write(value); return value; })
    .catch(e => { if (!control.signal.aborted) write(errorText(e)); return null; })
    .finally(() => face.firstElementChild.classList.remove('talking'));
  return { bubble, done };
}
function profeCard(question, data, ...after) {
  show(profeAnswer(question, data).bubble, ...after);
}

function openStage(title, text, back, dots = '') {
  hush();
  $('#bubble').hidden = true;
  home.hidden = true;
  stage.hidden = false;
  promo.hidden = true;
  $('#topbar').hidden = $('#bottombar').hidden = true;
  $('#boardcol').classList.remove('playing');
  head.innerHTML = `<div class="crumb"><button type="button" class="back">‹ ${back[0]}</button>${dots}</div><h2></h2><p class="say"></p>`;
  head.querySelector('h2').textContent = title;
  head.querySelector('.say').textContent = text;
  head.querySelector('.back').onclick = back[1];
  main.scrollTop = 0;
}
const setSay = text => { head.querySelector('.say').textContent = text; };

/* ---------- Inicio de cada sección ---------- */
function mark(tab) {
  document.querySelectorAll('nav button').forEach(b => b.toggleAttribute('aria-current', false));
  $(`nav [data-tab="${tab}"]`).setAttribute('aria-current', 'page');
}
function showHome(tab) {
  hush();
  token++;
  current.tab = tab;
  current.lesson = current.puzzle = null;
  stage.hidden = true;
  home.hidden = false;
  mark(tab);
  if (tab === 'aprender') homeLearn();
  else homePuzzles();
}

const credit = () => `<footer>${cloudReady ? 'Tu progreso se guarda en tu cuenta.' : 'Tu progreso se guarda en este dispositivo.'} Piezas de Cburnett y Rfc1394 (versión de cm-chessboard), licencia <a href="https://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA 3.0</a>.</footer>`;

const LEARN = [['lecciones', 'Lecciones'], ['gambitos', 'Gambitos'], ['mates', 'Jaques mates']];
// Las tres partes de Aprender
function homeLearn() {
  const view = LEARN.some(([id]) => id === data.settings.learn) ? data.settings.learn : 'lecciones';
  const tabs = `<div class="levels learn" role="group" aria-label="Qué aprender">${LEARN.map(([id, title]) => `<button type="button" data-learn="${id}" aria-pressed="${id === view}">${title}</button>`).join('')}</div>`;
  if (view === 'lecciones') homeLessons(tabs);
  else {
    home.innerHTML = `<div class="wrap">${tabs}${study.list(view)}${credit()}</div>`;
    study.bind(home);
  }
  home.querySelectorAll('[data-learn]').forEach(b => (b.onclick = () => { data.settings.learn = b.dataset.learn; save(); showHome('aprender'); }));
}

function homeLessons(tabs) {
  const done = LESSONS.filter(l => data.lessons[l.id]).length;
  const next = LESSONS.find(l => !data.lessons[l.id]);
  home.innerHTML = `<div class="wrap">${tabs}
    <div class="next"><div><h2>${next ? (done ? 'Sigue con: ' : 'Empieza por: ') + next.title : 'Terminaste todas las lecciones'}</h2>
      <p>${next ? next.sub : 'Ahora practica con los ejercicios o juega una partida.'}</p></div>
      <button type="button" class="btn" id="go">${next ? (done ? 'Continuar' : 'Empezar') : 'Jugar'}</button></div>
    <div><p class="lead">${done} de ${LESSONS.length} lecciones completadas</p><div class="meter"><i style="width:${done / LESSONS.length * 100}%"></i></div></div>
    <ol class="path">${LESSONS.map((l, i) => `<li><button type="button" data-lesson="${l.id}"><span class="n">${i + 1}</span>${pieceSvg(l.icon)}<span><strong>${l.title}</strong><small>${l.sub}</small></span><span class="tick">${data.lessons[l.id] ? '✓' : ''}</span></button></li>`).join('')}</ol>
    ${credit()}</div>`;
  $('#go').onclick = () => (next ? openLesson(next.id) : play.open());
  home.querySelectorAll('[data-lesson]').forEach(b => (b.onclick = () => openLesson(b.dataset.lesson)));
}

function homePuzzles() {
  const level = LEVELS.find(l => l.id === data.settings.puzzleLevel) || LEVELS[0];
  const mine = PUZZLES.filter(p => p.level === level.id);
  const done = mine.filter(p => data.puzzles[p.id]).length;
  home.innerHTML = `<div class="wrap"><div><h2>Ejercicios tácticos</h2><p class="lead">En cada posición hay una jugada que vale la pena encontrar.</p></div>
    <div class="levels" role="group" aria-label="Dificultad">${LEVELS.map(l => `<button type="button" data-level="${l.id}" aria-pressed="${l.id === level.id}">${l.title}<small>${PUZZLES.filter(p => p.level === l.id && data.puzzles[p.id]).length}/${PUZZLES.filter(p => p.level === l.id).length}</small></button>`).join('')}</div>
    <div><p class="lead">${level.sub} ${done} de ${mine.length} resueltos.</p><div class="meter"><i style="width:${done / mine.length * 100}%"></i></div></div>
    ${CATEGORIES.map(c => [c, mine.filter(p => p.cat === c.id)]).filter(([, list]) => list.length).map(([c, list]) => `<div class="group"><div><h3>${c.title}</h3><p class="lead">${c.sub}</p></div><div class="chips">${list.map((p, i) => `<button type="button" data-puzzle="${p.id}" class="${data.puzzles[p.id] ? 'done' : ''}" aria-label="${c.title}, ejercicio ${i + 1}${data.puzzles[p.id] ? ', resuelto' : ''}">${data.puzzles[p.id] ? '✓ ' : ''}${i + 1}</button>`).join('')}</div></div>`).join('')}
    ${credit()}</div>`;
  home.querySelectorAll('[data-puzzle]').forEach(b => (b.onclick = () => openPuzzle(b.dataset.puzzle)));
  home.querySelectorAll('[data-level]').forEach(b => (b.onclick = () => { data.settings.puzzleLevel = +b.dataset.level; save(); showHome('ejercicios'); }));
}

/* ---------- Lecciones ---------- */
function openLesson(id, index = 0) {
  const t = ++token;
  data.settings.learn = 'lecciones';
  const lesson = LESSONS.find(l => l.id === id);
  const step = lesson.steps[index];
  Object.assign(current, { tab: 'aprender', lesson: id, step: index });
  const dots = `<span class="steps" aria-label="Paso ${index + 1} de ${lesson.steps.length}">${lesson.steps.map((_, i) => `<i class="${i <= index ? 'on' : ''}"></i>`).join('')}</span>`;
  openStage(lesson.title, step.text, ['Lecciones', () => showHome('aprender')], dots);

  const advance = () => {
    if (index + 1 < lesson.steps.length) return openLesson(id, index + 1);
    data.lessons[id] = true;
    save();
    const next = LESSONS.find(l => !data.lessons[l.id]);
    head.querySelector('.say').textContent = '';
    show(card('great', 'Lección completada', `Terminaste "${lesson.title}".`),
      buttons([[next ? `Siguiente: ${next.title}` : 'Ir a los ejercicios', () => (next ? openLesson(next.id) : showHome('ejercicios')), true], ['Ver todas', () => showHome('aprender')]]));
  };
  const success = text => show(card('good', 'Muy bien', text), buttons([['Siguiente', advance, true]]));
  const again = () => buttons([['Repetir este paso', () => openLesson(id, index)], ...(index ? [['Paso anterior', () => openLesson(id, index - 1)]] : [])]);

  let pos = new Pos(step.fen);
  if (step.t === 'info') {
    const dotsFor = step.dots ? targetsFrom(pos)(step.dots) : undefined;
    board.set({ pos, marks: step.marks, arrows: step.arrows, dots: dotsFor });
    show(buttons([['Siguiente', advance, true], ...(index ? [['Atrás', () => openLesson(id, index - 1)]] : [])]));
  } else if (step.t === 'tap') {
    show();
    const draw = marks => board.set({ pos, marks, onTap: name => {
      if (name === step.square) { draw([name]); success(step.ok); }
      else show(card('note', '', `Esa es ${name}. Busca la columna ${step.square[0]} y sube hasta la fila ${step.square[1]}.`));
    } });
    draw();
  } else if (step.t === 'stars') {
    let left = [...step.stars], count = 0;
    const draw = (last, animate) => {
      board.set({ pos, stars: left, last, animate,
        targets: from => (Math.abs(pos.b[sq(from)]) === 1 ? [] : targetsFrom(pos)(from)),
        onMove: (from, to, dragged) => {
          const m = pos.find(from + to);
          pos.make(m);
          pos.turn = 1;
          count++;
          left = left.filter(s => s !== to);
          draw([from, to], !dragged);
          if (!left.length) success(`Recogiste todas en ${count} ${count === 1 ? 'jugada' : 'jugadas'}.`);
          else show(card('', '', `Quedan ${left.length}.`), again());
        } });
    };
    draw();
    show(card('', '', `Quedan ${left.length}.`));
  } else {
    let locked = false;
    const draw = (extra = {}) => board.set({ pos, marks: step.marks, ...extra,
      targets: from => (locked ? [] : targetsFrom(pos)(from)),
      onMove: async (from, to, dragged) => {
        locked = true;
        const m = await toMove(pos, from, to);
        if (t !== token) return;
        const u = uci(m);
        pos.make(m);
        const ok = step.accept === 'any' || (step.accept === 'mate' ? pos.status() === 'mate' : step.accept === 'check' ? pos.inCheck() : step.accept.includes(u));
        draw({ last: [from, to], animate: !dragged });
        if (ok) return success(step.ok);
        const stale = step.accept === 'mate' && pos.status() === 'stalemate';
        show(card('note', 'Todavía no', stale ? 'Eso deja al rey ahogado: sería tablas.' : step.no), again());
        await wait(900);
        if (t !== token) return;
        pos.unmake();
        locked = false;
        draw();
      } });
    draw();
    show(index ? buttons([['Paso anterior', () => openLesson(id, index - 1)]]) : null);
  }
}

/* ---------- Ejercicios ---------- */
function openPuzzle(id) {
  const t = ++token;
  const z = PUZZLES.find(p => p.id === id);
  const cat = CATEGORIES.find(c => c.id === z.cat);
  const level = LEVELS.find(l => l.id === z.level);
  const group = PUZZLES.filter(p => p.cat === z.cat && p.level === z.level);
  Object.assign(current, { tab: 'ejercicios', puzzle: id });
  data.settings.puzzleLevel = z.level;
  const pos = new Pos(z.fen);
  const flipped = pos.turn < 0;
  const side = flipped ? 'Juegan las negras.' : 'Juegan las blancas.';
  openStage(`${cat.title} ${group.indexOf(z) + 1}`, `${z.prompt || cat.sub + '.'} ${side} Nivel ${level.title.toLowerCase()}.`, ['Ejercicios', () => showHome('ejercicios')]);
  let at = 0, left = z.mate || 0, misses = 0, locked = false, last, arrows;
  const order = PUZZLES.filter(p => p.level === z.level);
  const next = order[order.indexOf(z) + 1];

  const solution = () => {
    if (z.mate) return left === z.mate ? z.key : uci(mateMoves(pos, left)[0]);
    const accept = z.moves[at];
    if (accept[0] === 'mate') return uci(mateMoves(pos, 1)[0]);
    return accept.find(u => pos.find(u));
  };
  const askHelp = () => {
    const u = solution();
    const san = pos.san(pos.find(u));
    profeCard('Explícame la idea sin decirme la jugada: dame una sola pista para encontrarla.',
      `${facts(pos.fen())}\nEs un ejercicio (${cat.title}${z.mate ? `, quedan ${left} jugadas propias` : ''}). La jugada correcta, comprobada, es ${san}. NO la digas ni digas a qué casilla va.`, help());
  };
  const help = () => buttons([
    ...(ai ? [['Pista del profe', askHelp]] : []),
    ['Marcar la pieza', () => { const u = solution(); draw({ marks: [u.slice(0, 2)] }); show(card('note', 'Pista', 'Mueve la pieza marcada.'), help()); }],
    ['Ver la jugada', () => { const u = solution(); draw({ arrows: [[u.slice(0, 2), u.slice(2, 4)]] }); show(card('note', 'Esta es', 'Haz la jugada de la flecha.'), help()); }],
  ]);

  const solved = () => {
    data.puzzles[id] = true;
    save();
    show(card('great', misses ? 'Resuelto' : '¡A la primera!', z.why),
      buttons([[next ? 'Siguiente ejercicio' : 'Volver a la lista', () => (next ? openPuzzle(next.id) : showHome('ejercicios')), true], ['Repetir', () => openPuzzle(id)]]));
  };
  const answer = async (reply, text) => {
    show(card('good', 'Esa es. Ahora responde el rival…', ''));
    await wait(900);
    if (t !== token) return false;
    pos.make(reply);
    last = [sqName(reply.f), sqName(reply.t)];
    locked = false;
    draw({ animate: true });
    show(card('note', 'Te toca de nuevo', text), help());
    return true;
  };

  const draw = (extra = {}) => board.set({ pos, flipped, last, arrows, ...extra,
    targets: from => (locked ? [] : targetsFrom(pos)(from)),
    onMove: async (from, to, dragged) => {
      locked = true;
      const m = await toMove(pos, from, to);
      if (t !== token) return;
      const u = uci(m);
      pos.make(m);
      draw({ last: [from, to], animate: !dragged });
      await wait(30);
      if (t !== token) return;
      const mated = pos.status() === 'mate';
      const ok = z.mate ? mated || (left > 1 && isLost(pos, left)) : z.moves[at][0] === 'mate' ? mated : z.moves[at].includes(u);
      if (!ok) {
        misses++;
        show(card('bad', 'No es esa', pos.status() === 'stalemate' ? 'Eso ahoga al rey: sería tablas.' : z.mate ? 'Con esa el rey se escapa del mate. Busca jugadas que le quiten casillas.' : 'Busca otra. Mira primero los jaques y las capturas.'), help());
        await wait(900);
        if (t !== token) return;
        pos.unmake();
        locked = false;
        return draw();
      }
      last = [from, to];
      if (z.mate) {
        if (mated) return solved();
        const reply = bestDefense(pos, left);
        left--;
        return answer(reply, left === 1 ? 'Da el jaque mate.' : `Te quedan ${left} jugadas para el mate.`);
      }
      if (at + 1 < z.moves.length) {
        const reply = pos.find(z.moves[at + 1]);
        at += 2;
        return answer(reply, 'Remata la jugada.');
      }
      solved();
    } });
  draw();
  show(help());
}

/* ---------- Jugar ---------- */
const shared = { board, promo, card, buttons, show, openStage, setSay, toMove, targetsFrom, current, mark,
  newToken: () => ++token, stale: t => t !== token };
const review = createReview({ ...shared, engine, analyst });
const play = createPlay({ ...shared, data, save, engine, analyst, home, stage, panel, profeAnswer, ai, reviewer: review, friend: () => friend });
const friend = createFriend({ ...shared, review, lobby: () => play.lobby(), playNova: () => play.setup('nova') });
const study = createStudy({ ...shared, data, save, showList: () => showHome('aprender'), playLine: (...line) => play.fromLine(...line) });

/* ---------- Profe Gambito ---------- */
const chat = [];
function studentData() {
  const done = LESSONS.filter(l => data.lessons[l.id]).map(l => l.title);
  const todo = LESSONS.filter(l => !data.lessons[l.id]).map(l => l.title);
  const lines = [
    `Lecciones completadas: ${done.join(', ') || 'ninguna'}.`,
    `Lecciones pendientes: ${todo.join(', ') || 'ninguna'}.`,
    `Ejercicios resueltos: ${LEVELS.map(l => `${PUZZLES.filter(p => p.level === l.id && data.puzzles[p.id]).length} de ${PUZZLES.filter(p => p.level === l.id).length} en nivel ${l.title.toLowerCase()}`).join(', ')}.`,
    `Partidas terminadas: ${data.stats.games}, ganadas: ${data.stats.wins}.`,
    `ELO del alumno en la app: ${data.elo.rating} (${data.elo.games} partidas por puntos, ${data.elo.wins} ganadas).`,
    `La app tiene las secciones Aprender (lecciones), Ejercicios (fácil, medio, difícil) y Jugar. En Jugar se elige rival (${BOTS.map(b => `${b.name} ${b.elo}`).join(', ')}), reloj y si la partida es por puntos (cambia el ELO, sin ayudas) o de práctica (con pistas, deshacer y profe).`,
  ];
  const g = data.game;
  if (g?.moves.length) {
    const { sans, pos, status } = replay(g.moves);
    const open = !outcome(g, pos, status);
    if (open && g.rated) {
      lines.push('Ahora mismo tiene una partida por puntos sin terminar: no le des consejos sobre esa posición ni le sugieras jugadas; explícale que en partidas por puntos no hay ayudas.');
      return lines.join('\n');
    }
    lines.push(`Última partida (contra ${botById(g.bot).name}): el alumno juega con ${g.color > 0 ? 'blancas' : 'negras'}. Jugadas: ${sans.map((s, i) => (i % 2 ? s : `${i / 2 + 1}. ${s}`)).join(' ')}.`);
    lines.push(g.mistakes.length ? `Errores detectados por el motor: ${g.mistakes.map(m => `jugada ${m.number} (${m.san}): ${m.title}. ${m.text}`).join(' | ')}` : 'El motor no detectó errores graves.');
    if (open && pos.turn === g.color) lines.push(`Posición actual de la partida:\n${facts(pos.fen())}`);
  }
  return lines.join('\n');
}

function openProfe() {
  ++token;
  Object.assign(current, { tab: 'profe', lesson: null, puzzle: null });
  play.settle();
  mark('profe');
  stage.hidden = true;
  home.hidden = false;
  home.innerHTML = `<div class="wrap chat">
    <div class="hero"><span class="big">${profeSvg('hola')}</span><div><h2>Profe Gambito</h2><p>Soy tu entrenador con inteligencia artificial. Pregúntame lo que quieras de ajedrez o pídeme que revise cómo vas.</p></div></div>
    <div id="log" aria-live="polite"></div>
    <div class="row" id="ideas"></div>
    <form id="ask"><label for="question" class="sr">Tu pregunta</label><input id="question" autocomplete="off" maxlength="300" placeholder="Escríbele al profe…"><button class="btn primary">Enviar</button></form>
    <p class="fine">Las respuestas las escribe Claude y usan tu límite de uso de Claude. Puede equivocarse.</p></div>`;
  const log = $('#log');
  const mine = text => { const p = document.createElement('p'); p.className = 'mine'; p.textContent = text; return p; };
  for (const m of chat) log.appendChild(m.role === 'user' ? mine(m.text) : card('note', 'Profe Gambito', m.text));
  const ask = question => {
    const history = [...chat];
    const answer = profeAnswer(question, studentData(), history);
    chat.push({ role: 'user', text: question });
    log.append(mine(question), answer.bubble);
    answer.bubble.scrollIntoView({ block: 'nearest' });
    answer.done.then(text => { if (text) chat.push({ role: 'profe', text }); });
  };
  const ideas = ['¿Qué debo practicar hoy?', data.game?.moves.length ? 'Revisa mi última partida' : '¿Cómo empiezo una partida?', 'Explícame qué es un tenedor', 'Enséñame un truco para no regalar piezas'];
  $('#ideas').replaceWith(Object.assign(buttons(ideas.map(q => [q, () => ask(q)])), { id: 'ideas' }));
  $('#ask').onsubmit = e => {
    e.preventDefault();
    const q = $('#question').value.trim();
    if (!q) return;
    $('#question').value = '';
    ask(q);
  };
}

/* ---------- Arranque ---------- */
const goTo = tab => (tab === 'jugar' ? play.open() : tab === 'profe' ? openProfe() : showHome(tab));
document.querySelectorAll('nav button').forEach(b => (b.onclick = () => { hush(); goTo(b.dataset.tab); }));
setupLook(data.settings, save);
setupInstall();

function start(saved) {
  const room = location.hash.match(/^#sala=([\w-]+)$/)?.[1];
  if (room && friend.join(room)) return;
  friend.resume();
  if (saved?.lesson) { showHome('aprender'); openLesson(saved.lesson, saved.step); }
  else if (saved?.puzzle) { showHome('ejercicios'); openPuzzle(saved.puzzle); }
  else goTo(saved?.tab || 'aprender');
}
window.claude?.hot?.snapshot?.(() => ({ ...current }));
if (window.claude?.hot?.ready) window.claude.hot.ready(start);
else start(window.claude?.hot?.data);
// Un enlace de invitación abierto en una pestaña que ya tenía la app
window.addEventListener('hashchange', () => {
  const room = location.hash.match(/^#sala=([\w-]+)$/)?.[1];
  if (room) friend.join(room);
});
connectCloud().catch(() => {});
