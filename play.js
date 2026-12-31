// Jugar: sala de rivales, partida con reloj y ELO.
import { Pos, START, sqName, uci } from './engine.js';
import { BOTS, NOVA, botById } from './bots.js';
import { createNova } from './nova.js';
import { hush } from './voice.js';
import { avatar } from './avatars.js';
import { CLOCKS, change, signed, formatClock } from './elo.js';
import { pieceSvg } from './board.js';
import { facts } from './profe.js';

const letter = color => (color > 0 ? 'w' : 'b');

export function replay(moves) {
  const pos = new Pos(START), sans = [], seen = new Map([[pos.key(), 1]]);
  for (const u of moves) {
    const m = pos.find(u);
    sans.push(pos.san(m));
    pos.make(m);
    seen.set(pos.key(), (seen.get(pos.key()) || 0) + 1);
  }
  const status = pos.status() || (seen.get(pos.key()) >= 3 ? 'repetition' : null);
  return { pos, sans, status };
}

// ¿Le alcanzan las piezas a este bando para dar mate?
export function canWin(pos, color) {
  let minor = 0;
  for (let i = 0; i < 128; i++) {
    if (i & 0x88) continue;
    const p = pos.b[i] * color;
    if (p === 1 || p === 4 || p === 5) return true;
    if (p === 2 || p === 3) minor++;
  }
  return minor > 1;
}

// null mientras la partida siga
export function outcome(game, pos, status) {
  if (game.resigned) return { winner: -game.color, by: 'resign' };
  if (game.flagged) return { winner: canWin(pos, -game.flagged) ? -game.flagged : 0, by: 'time' };
  if (status === 'mate') return { winner: -pos.turn, by: 'mate' };
  return status ? { winner: 0, by: status } : null;
}

function timeLeft(game, turn, color) {
  const c = game.clock;
  return c[letter(color)] - (c.since && color === turn ? Date.now() - c.since : 0);
}
function freeze(game, turn) {
  const c = game.clock;
  if (!c?.since) return;
  c[letter(turn)] = Math.max(0, timeLeft(game, turn, turn));
  c.since = null;
}

export function createPlay(ui) {
  const { data, save, engine, analyst, board, home, stage, panel, promo, card, buttons, show, openStage, setSay, profeAnswer, toMove, targetsFrom, current, newToken, stale, mark, ai, friend, reviewer } = ui;
  const column = document.querySelector('#boardcol');
  const top = document.querySelector('#topbar'), bottom = document.querySelector('#bottombar');
  const wait = ms => new Promise(r => setTimeout(r, ms));

  // Las partidas guardadas por la versión anterior pasan a ser de práctica
  function upgrade() {
    const g = data.game;
    if (g && !g.bot) Object.assign(g, { bot: ['tita', 'tita', 'pipo', 'michi'][g.level] || 'tita', rated: false, clock: null, flagged: 0 });
  }

  function count(game, o) {
    if (game.counted) return;
    game.counted = true;
    const score = o.winner === 0 ? 0.5 : o.winner === game.color ? 1 : 0;
    data.stats.games++;
    if (score === 1) data.stats.wins++;
    if (game.rated) {
      const e = data.elo, bot = botById(game.bot);
      const delta = change(e.rating, e.games, bot.elo, score);
      game.delta = delta;
      game.after = e.rating + delta;
      e.rating += delta;
      e.games++;
      if (score === 1) { e.wins++; e.beaten[game.bot] = (e.beaten[game.bot] || 0) + 1; }
      e.updated = Date.now();
      e.history = [{ t: e.updated, bot: game.bot, delta, score }, ...e.history].slice(0, 20);
    }
    save();
  }

  // Cierra una partida que terminó sin que nadie la mirara (por ejemplo, se acabó tu reloj)
  function settle() {
    upgrade();
    const g = data.game;
    if (!g) return null;
    const { pos, status } = replay(g.moves);
    if (!outcome(g, pos, status) && g.clock?.since && pos.turn === g.color && timeLeft(g, pos.turn, g.color) <= 0) {
      g.flagged = g.color;
      freeze(g, pos.turn);
    }
    const o = outcome(g, pos, status);
    if (o) count(g, o);
    return { pos, status, over: !!o };
  }

  // Dejar una partida a medias: si es por puntos y ambos ya movieron, cuenta como derrota
  const costsPoints = g => !!g && !g.counted && g.rated && g.moves.length >= 2;
  function abandon() {
    const g = data.game;
    if (costsPoints(g)) {
      const { pos, status } = replay(g.moves);
      freeze(g, pos.turn);
      g.resigned = true;
      count(g, outcome(g, pos, status));
    }
    data.game = null;
    save();
  }

  const face = (id, cls = '') => `<span class="avatar ${cls}">${avatar(id)}</span>`;
  const ICON = {
    globe: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg>',
    link: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4 4 0 0 0 6 0l3-3a4.2 4.2 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4.2 4.2 0 0 0 6 6l1-1"/></svg>',
  };
  const enter = () => { mark('jugar'); Object.assign(current, { tab: 'jugar', lesson: null, puzzle: null }); };

  /* ---------- Sala de rivales ---------- */
  function lobby() {
    newToken();
    enter();
    const state = settle();
    stage.hidden = true;
    home.hidden = false;
    const e = data.elo, g = data.game;
    const nearest = BOTS.reduce((best, b) => (Math.abs(b.elo - e.rating - 40) < Math.abs(best.elo - e.rating - 40) ? b : best));
    const chips = e.history.slice(0, 8).map(h => `<li class="${h.score === 1 ? 'up' : h.score === 0 ? 'down' : ''}" title="${botById(h.bot).name}">${signed(h.delta)}<span class="sr"> contra ${botById(h.bot).short}</span></li>`).join('');
    const pal = friend();
    hush();
    home.innerHTML = `<div class="wrap lobby">
      <div class="lobby-top"><h2>Jugar</h2><p>Tu ELO<strong>${e.rating}</strong></p></div>
      ${pal.active() ? `<div class="next"><div><h2>Partida en línea abierta</h2><p>${pal.stranger() ? 'Contra tu rival.' : 'Con tu amigo.'}</p></div><button type="button" class="btn primary" id="back">Volver a la partida</button></div>` : ''}
      ${state && !state.over ? `<div class="next"><div><h2>Partida en curso contra ${botById(g.bot).short}</h2><p>${g.clock ? 'Si te toca mover, tu reloj sigue corriendo.' : 'Quedó donde la dejaste.'}</p></div><button type="button" class="btn primary" id="resume">Continuar</button></div>` : ''}
      <div class="feature">${face('nova')}<div><h3>Nova</h3><p>La IA que juega contigo y te va hablando en cada partida.</p></div><button type="button" class="btn primary" id="nova">Jugar con Nova</button></div>
      ${pal.available ? `<div class="modes">
        <button type="button" class="mode" id="seek">${ICON.globe}<strong>En línea</strong><small>Contra quien esté buscando ahora</small></button>
        <button type="button" class="mode" id="pal">${ICON.link}<strong>Con un amigo</strong><small>Le mandas un enlace</small></button></div>` : ''}
      <div class="ladder"><div><h3>Otros rivales</h3><p class="lead">De más fácil a más difícil.</p></div>
      <ul class="rivals">${BOTS.map(b => `<li><button type="button" data-bot="${b.id}">${face(b.id)}<span class="who"><strong>${b.name}</strong><small>${b.blurb}</small>${b === nearest ? '<span class="tag">Recomendado para ti</span>' : ''}${e.beaten[b.id] ? '<span class="tag won">✓ Ya le ganaste</span>' : ''}</span><span class="rating">${b.elo}<small>ELO</small></span></button></li>`).join('')}</ul></div>
      <div class="score"><p>${e.games ? `${e.games} ${e.games === 1 ? 'partida' : 'partidas'} por puntos, ${e.wins} ${e.wins === 1 ? 'ganada' : 'ganadas'}` : 'Aún sin partidas por puntos'}</p>
        ${chips ? `<ul class="results" aria-label="Últimas partidas">${chips}</ul>` : ''}</div>
      ${state?.over && g.moves.length ? '<div class="row"><button type="button" class="btn" id="resume">Ver la última partida</button></div>' : ''}
      <p class="fine">El ELO de esta app es una estimación propia, medida haciendo jugar a los rivales. No equivale a un ELO oficial.</p></div>`;
    home.querySelectorAll('[data-bot]').forEach(b => (b.onclick = () => setup(b.dataset.bot)));
    const on = (id, fn) => { const b = home.querySelector(id); if (b) b.onclick = fn; };
    on('#pal', () => friend().invite());
    on('#back', () => friend().open());
    on('#seek', () => friend().search());
    on('#nova', () => setup('nova'));
    const resume = home.querySelector('#resume');
    if (resume) resume.onclick = resumeGame;
    document.querySelector('#main').scrollTop = 0;
  }

  /* ---------- Antes de empezar ---------- */
  function setup(id) {
    newToken();
    enter();
    const s = data.settings, isNova = id.startsWith('nova');
    if (isNova) s.novaLevel = id.slice(4) || s.novaLevel || (data.elo.rating >= 1200 ? '2' : '1');
    let bot = botById(isNova ? 'nova' + s.novaLevel : id);
    const state = settle();
    openStage(bot.name, isNova ? 'Yo juego y te voy comentando la partida.' : `«${bot.says.start}»`, ['Rivales', lobby]);
    const preview = () => board.set({ pos: new Pos(START), flipped: s.color === 'b' });
    preview();
    const form = document.createElement('form');
    form.className = 'card setup';
    const seg = (name, title, options, value) => `<fieldset data-name="${name}"><legend>${title}</legend><div class="seg">${options.map(([v, label]) => `<label><input type="radio" name="${name}" id="${name}-${v}" value="${v}" ${v === value ? 'checked' : ''}><span>${label}</span></label>`).join('')}</div></fieldset>`;
    const warn = state && !state.over && costsPoints(data.game);
    form.innerHTML = `<div class="rival">${face(bot.id)}<div><h3 id="strength">ELO ${bot.elo}</h3><p>${bot.blurb}</p></div></div>` +
      (isNova ? seg('level', 'Qué tan difícil', NOVA.map(n => [n.id.slice(4), n.level]), s.novaLevel) +
        seg('voice', 'Su voz', [['si', 'Habla en voz alta'], ['no', 'Solo escribe']], s.voice === false ? 'no' : 'si') : '') +
      seg('mode', 'Tipo de partida', [['rated', 'Por puntos'], ['practice', 'Práctica']], s.rated ? 'rated' : 'practice') +
      '<p class="fine" id="explain"></p>' +
      seg('clock', 'Reloj', CLOCKS.map(c => [c.id, c.label]), s.clock) +
      seg('color', 'Tus piezas', [['w', 'Blancas'], ['r', 'Al azar'], ['b', 'Negras']], s.color) +
      seg('coach', 'Profe Gambito', [['si', 'Me corrige al momento'], ['no', 'Solo al final']], s.coach ? 'si' : 'no') +
      (warn ? `<p class="warn">Tienes una partida por puntos sin terminar contra ${botById(data.game.bot).short}. Si empiezas otra, cuenta como derrota.</p>` : '') +
      `<button class="btn primary" type="submit">${warn ? 'Rendirme y empezar' : 'Empezar partida'}</button>`;
    const e = data.elo;
    const explain = () => {
      form.querySelector('[data-name="coach"]').hidden = s.rated;
      form.querySelector('#explain').textContent = s.rated
        ? `Sin ayudas. Si ganas ${signed(change(e.rating, e.games, bot.elo, 1))}, tablas ${signed(change(e.rating, e.games, bot.elo, 0.5))}, si pierdes ${signed(change(e.rating, e.games, bot.elo, 0))}.`
        : 'Con pistas, deshacer y el profe. Tu ELO no cambia.';
    };
    explain();
    form.onchange = () => {
      Object.assign(s, { rated: form.mode.value === 'rated', clock: form.clock.value, color: form.color.value, coach: form.coach.value === 'si' });
      if (isNova) {
        Object.assign(s, { novaLevel: form.level.value, voice: form.voice.value === 'si' });
        bot = botById('nova' + s.novaLevel);
        form.querySelector('#strength').textContent = `ELO ${bot.elo}`;
      }
      save();
      preview();
      explain();
    };
    form.onsubmit = ev => {
      ev.preventDefault();
      if (data.game) abandon();
      const c = CLOCKS.find(c => c.id === s.clock) || CLOCKS[0];
      const color = s.color === 'w' ? 1 : s.color === 'b' ? -1 : Math.random() < 0.5 ? 1 : -1;
      data.game = { moves: [], bot: bot.id, color, rated: s.rated, coach: !s.rated && s.coach,
        clock: c.secs ? { id: c.id, w: c.secs * 1000, b: c.secs * 1000, inc: c.inc * 1000, since: null } : null,
        mistakes: [], counted: false, resigned: false, flagged: 0 };
      save();
      resumeGame();
    };
    show(form);
  }

  // Partida de práctica que parte con unas jugadas ya hechas (un gambito)
  function fromLine(moves, color, name) {
    const begin = () => {
      if (data.game) abandon();
      const level = data.settings.novaLevel || (data.elo.rating >= 1200 ? '2' : '1');
      data.game = { moves: moves.slice(), from: moves.length, name, bot: 'nova' + level, color, rated: false, coach: data.settings.coach,
        clock: null, mistakes: [], counted: false, resigned: false, flagged: 0 };
      save();
      resumeGame();
    };
    const state = settle();
    if (!state || state.over || data.game.moves.length <= (data.game.from || 0)) return begin();
    newToken();
    enter();
    openStage(name, 'Antes de empezar.', ['Rivales', lobby]);
    board.set({ pos: replay(data.game.moves).pos, flipped: data.game.color < 0 });
    const c = card('note', 'Tienes una partida sin terminar', costsPoints(data.game) ? 'Es por puntos: si empiezas otra, cuenta como derrota.' : 'Si empiezas otra, esa se pierde.');
    show(c, buttons([['Empezar igual', begin], ['Seguir esa partida', resumeGame, true]]));
  }

  /* ---------- La partida ---------- */
  function resumeGame() {
    const t = newToken();
    enter();
    settle();
    const game = data.game;
    if (!game) return lobby();
    const bot = botById(game.bot);
    let { pos, sans, status } = replay(game.moves);
    let busy = false, feedback = null, arrows = [], quote = game.moves.length ? '' : bot.says.start, asking = false, timer = 0;
    const lastSquares = () => { const u = game.moves.at(-1); return u ? [u.slice(0, 2), u.slice(2, 4)] : null; };
    let last = lastSquares();
    const result = () => outcome(game, pos, status);
    const over = () => !!result();
    const left = color => timeLeft(game, pos.turn, color);
    const bubble = document.querySelector('#bubble');
    let idle = 0, warned = false, opened = false;
    const outOfTime = () => !!game.clock?.since && left(pos.turn) <= 0;
    openStage(`Contra ${bot.name}`, '', ['Rivales', lobby]);
    const nova = bot.face !== 'nova' ? null : createNova({
      level: +bot.id.slice(4),
      muted: () => data.settings.voice === false,
      onText: text => { if (!stale(t)) bubble.textContent = text; },
      onTalk: talking => { if (!stale(t)) top.querySelector('.avatar')?.classList.toggle('talking', talking); },
    });
    if (nova) { bubble.hidden = false; bubble.textContent = ''; }
    // si te quedas pensando mucho, Nova dice algo (una vez por turno)
    function waitForMove() {
      clearTimeout(idle);
      if (nova) idle = setTimeout(() => { if (!stale(t) && !over() && pos.turn === game.color && !feedback?.decide && !document.hidden) nova.idle(); }, 30000);
    }

    // Al volver, el tiempo que pasó no se le cobra al rival
    if (game.clock && !over() && game.moves.length) {
      if (pos.turn !== game.color) game.clock.since = null;
      else if (game.rated && !game.clock.since) game.clock.since = Date.now();
    }

    column.classList.add('playing');
    top.hidden = bottom.hidden = false;
    top.innerHTML = `${face(bot.id)}<span class="who"><strong>${bot.short} <small>${bot.elo}</small></strong><em></em></span><time></time>`;
    bottom.innerHTML = `<span class="avatar mine">${pieceSvg(letter(game.color) + 'k')}</span><span class="who"><strong>Tú <small></small></strong><em></em></span><time></time>`;

    function paint() {
      top.querySelector('em').textContent = nova ? `Nivel ${bot.level}` : quote ? `«${quote}»` : '';
      bottom.querySelector('small').textContent = data.elo.rating;
      bottom.querySelector('em').textContent = game.rated ? 'Partida por puntos' : 'Práctica';
      for (const [el, color] of [[top, -game.color], [bottom, game.color]]) {
        const time = el.querySelector('time');
        el.classList.toggle('turn', !over() && pos.turn === color);
        time.hidden = !game.clock;
        if (!game.clock) continue;
        const ms = left(color);
        time.textContent = formatClock(ms);
        time.className = (ms < 20000 ? 'low ' : '') + (game.clock.since && pos.turn === color ? 'running' : '');
      }
    }
    function tick() {
      if (stale(t) || over()) return clearInterval(timer);
      if (outOfTime()) return flag();
      if (nova && !warned && game.clock && pos.turn === game.color && left(game.color) < 20000) { warned = true; nova.lowClock(); }
      paint();
    }
    function startTimer() {
      clearInterval(timer);
      if (game.clock && !over()) timer = setInterval(tick, 100);
    }

    const draw = (animate = false) => board.set({ pos, flipped: game.color < 0, last, arrows, animate,
      targets: from => (busy || over() || pos.turn !== game.color ? [] : targetsFrom(pos)(from)),
      onMove: playerMove });

    const refresh = () => ({ sans, status } = replay(game.moves));

    function finish(live = true) {
      const o = result();
      if (!o) return;
      clearInterval(timer);
      clearTimeout(idle);
      if (nova && live) nova.end(o.winner === 0 ? 'draw' : o.winner === game.color ? 'lose' : 'win');
      freeze(game, pos.turn);
      quote = o.winner === 0 ? bot.says.draw : o.winner === game.color ? bot.says.lose : bot.says.win;
      count(game, o);
    }
    function flag() {
      game.flagged = pos.turn;
      freeze(game, pos.turn);
      busy = false; feedback = null; arrows = []; promo.hidden = true;
      finish();
      save();
      draw();
      panelNow();
    }
    function resultText() {
      const o = result(), won = o.winner === game.color;
      if (o.by === 'resign') return ['Te rendiste', 'Revisa qué pasó y juega otra.'];
      if (o.by === 'time') {
        if (!o.winner) return ['Tablas', 'Se acabó el tiempo, pero al otro no le quedaban piezas para dar mate.'];
        return won ? ['¡Ganaste por tiempo!', `A ${bot.short} se le acabó el reloj.`] : ['Se te acabó el tiempo', `Ganó ${bot.name}.`];
      }
      if (o.by === 'mate') return won ? ['¡Jaque mate! Ganaste', 'Muy bien jugado.'] : [`Jaque mate. Ganó ${bot.short}`, 'Cada partida enseña algo.'];
      return ['Tablas', { stalemate: 'Rey ahogado: quien debía mover no tenía jugadas.', material: 'No quedan piezas suficientes para dar mate.', repetition: 'La misma posición se repitió tres veces.', fifty: 'Pasaron 50 jugadas sin capturas ni avances de peón.' }[o.by]];
    }
    function sheet() {
      const rows = [];
      for (let i = 0; i < sans.length; i += 2) rows.push(`<tr><td>${i / 2 + 1}</td><td>${sans[i]}</td><td>${sans[i + 1] || ''}</td></tr>`);
      if (!rows.length) return null;
      const d = document.createElement('div');
      d.className = 'scroll';
      d.innerHTML = `<table class="sheet" aria-label="Jugadas">${rows.join('')}</table>`;
      return d;
    }
    function endPanel() {
      const [title, text] = resultText();
      const c = card('note', title, text);
      if (game.rated && game.delta !== undefined) {
        const line = document.createElement('p');
        line.className = 'delta ' + (game.delta > 0 ? 'up' : game.delta < 0 ? 'down' : '');
        line.textContent = `ELO ${game.after - game.delta} → ${game.after} (${signed(game.delta)})`;
        c.appendChild(line);
      }
      const nodes = [c];
      if (game.moves.length >= 2) {
        const open = () => reviewer.open({ moves: game.moves, color: game.color, rival: bot.short, back: ['Partida', resumeGame] });
        nodes.push(buttons([['Revisar partida', open, true]]));
      }
      nodes.push(buttons([['Revancha', () => setup(bot.id)], ['Cambiar de rival', lobby]]));
      if (feedback && feedback.kind !== 'great') nodes.push(card(feedback.kind, feedback.title, feedback.text));
      if (game.mistakes.length) {
        const review = card('', 'Para revisar', 'Toca una para intentarla de nuevo.');
        const list = document.createElement('ul');
        list.className = 'review';
        for (const mk of game.mistakes) {
          const li = document.createElement('li'), b = document.createElement('button');
          b.type = 'button';
          b.textContent = `Jugada ${mk.number}: ${mk.san}. ${mk.title}`;
          b.onclick = () => openRetry(mk);
          li.appendChild(b);
          list.appendChild(li);
        }
        review.appendChild(list);
        nodes.push(review);
      }
      return nodes;
    }
    function playPanel() {
      const nodes = [], mine = pos.turn === game.color;
      if (feedback) {
        const c = card(feedback.kind, feedback.title, feedback.text);
        if (feedback.decide) c.appendChild(buttons([
          ...(ai ? [['Que me explique el profe', () => {
            const info = feedback;
            const answer = profeAnswer(`Acabo de jugar ${info.san} y el entrenador automático dice: "${info.title}. ${info.text}". Explícame qué pasó y cómo evitarlo la próxima vez, sin revelarme la mejor jugada.`,
              `Posición ANTES de la jugada:\n${facts(info.fen)}`);
            c.after(answer.bubble);
          }]] : []),
          ['Volver a intentar', takeBack, true],
          ['Ver la mejor jugada', () => { const info = feedback; takeBack(); arrows = [[info.best.slice(0, 2), info.best.slice(2, 4)]]; feedback = { kind: 'note', title: `La mejor: ${info.bestSan}`, text: 'Sigue la flecha azul, o busca otra.' }; draw(); panelNow(); }],
          ['Seguir así', () => { feedback = null; arrows = []; appMove(); }],
        ]));
        nodes.push(c);
      }
      if (feedback?.decide) return nodes;
      const started = game.moves.length - (game.from || 0) >= (game.from ? 1 : 2);
      if (asking) {
        const c = card('note', '¿Te rindes?', game.rated ? `Cuenta como derrota y tu ELO cambia en ${signed(change(data.elo.rating, data.elo.games, bot.elo, 0))}.` : 'La partida termina aquí.');
        c.appendChild(buttons([['Sí, rendirme', resign, true], ['Seguir jugando', () => { asking = false; panelNow(); }]]));
        nodes.push(c);
        return nodes;
      }
      const leave = started ? ['Rendirme', () => { asking = true; panelNow(); }] : ['Cancelar partida', () => { data.game = null; save(); lobby(); }];
      const voice = !nova ? [] : [[data.settings.voice === false ? 'Activar voz' : 'Silenciar voz', () => { data.settings.voice = data.settings.voice === false; hush(); top.querySelector('.avatar')?.classList.remove('talking'); save(); panelNow(); }]];
      if (game.rated) nodes.push(buttons([...voice, leave]));
      else {
        const played = game.moves.some((_, i) => i >= (game.from || 0) && i % 2 === (game.color > 0 ? 0 : 1));
        nodes.push(buttons([
          ...voice,
          ['Pista', askHint, false, !mine || busy],
          ...(ai ? [['Preguntar al profe', () => { pauseClock(); feedback = null; panelNow(); panel.prepend(profeAnswer('¿Qué debo mirar ahora en mi partida y qué jugada me recomiendas? Explícame por qué.', facts(pos.fen())).bubble); }, false, !mine || busy]] : []),
          ['Deshacer', takeBack, false, busy || !played],
          leave,
        ]));
      }
      return nodes;
    }
    function panelNow() {
      const mine = pos.turn === game.color;
      let say = over() ? 'La partida terminó.' : feedback?.decide ? 'El profe vio algo en tu jugada.' : mine ? `Te toca. Juegas con ${game.color > 0 ? 'blancas' : 'negras'}.` : busy ? `${bot.short} está pensando…` : 'Un momento…';
      if (!over() && game.clock) {
        if (!game.moves.length) say += ' El reloj arranca con la primera jugada.';
        else if (!game.clock.since && !game.rated && (mine || feedback?.decide)) say += ' Reloj en pausa.';
      }
      setSay(say);
      show(...(over() ? endPanel() : playPanel()), sheet());
      paint();
    }

    function pauseClock() { if (game.clock) { freeze(game, pos.turn); save(); paint(); } }
    function resign() {
      freeze(game, pos.turn);
      game.resigned = true; asking = false; feedback = null; arrows = []; promo.hidden = true;
      finish();
      save();
      draw();
      panelNow();
    }
    function apply(m) {
      const mover = pos.turn, c = game.clock;
      const type = Math.abs(pos.b[m.f]);
      clearTimeout(idle);
      if (c) {
        if (game.moves.length) freeze(game, mover);
        c[letter(mover)] += c.inc;
      }
      game.moves.push(uci(m));
      last = [sqName(m.f), sqName(m.t)];
      pos.make(m);
      refresh();
      if (mover !== game.color) quote = pos.inCheck() ? bot.says.check : m.cap ? bot.says.capture : '';
      else quote = '';
      if (over()) finish();
      // En práctica el reloj espera mientras el profe revisa tu jugada
      else if (c) c.since = !game.rated && mover === game.color ? null : Date.now();
      if (nova && !over()) {
        opened = nova.opening(sans);
        if (mover !== game.color) nova.moved({ type, cap: m.cap, castle: !!(m.fl & 6), promo: !!m.pr, check: pos.inCheck(), opened });
      }
      save();
    }
    function takeBack() {
      if (busy || over()) return;
      const mineParity = game.color > 0 ? 0 : 1;
      while (game.moves.length > (game.from || 0)) {
        const index = game.moves.length - 1;
        game.moves.pop();
        if (index % 2 === mineParity) break;
      }
      ({ pos, sans, status } = replay(game.moves));
      game.mistakes = game.mistakes.filter(mk => mk.ply < game.moves.length);
      if (game.clock) game.clock.since = game.moves.length ? Date.now() : null;
      save();
      feedback = null; arrows = []; quote = '';
      last = lastSquares();
      draw();
      panelNow();
      nova?.takeback();
      waitForMove();
    }
    async function askHint() {
      busy = true; pauseClock(); panelNow();
      const h = await engine('hint', pos.fen());
      if (stale(t) || over()) return;
      busy = false;
      arrows = [[h.u.slice(0, 2), h.u.slice(2, 4)]];
      nova?.say(`Te doy una pista: ${h.san}.`, true);
      feedback = { kind: 'note', title: `Pista: ${h.san}`, text: h.mate ? '¡Es jaque mate!' : h.cap ? `Se lleva ${h.cap === 'torre' || h.cap === 'dama' ? 'una' : 'un'} ${h.cap}.` : 'Es una jugada segura y útil.' };
      draw(); panelNow();
    }
    // Revisa la jugada en segundo plano, sin demorar al rival
    async function review(fen, played, ply, number) {
      const r = await analyst('analyze', fen, played);
      if (data.game !== game || game.moves[ply] !== played) return null;
      if (r.kind === 'bad' || r.kind === 'miss') {
        game.mistakes = [...game.mistakes.filter(mk => mk.ply !== ply), { ply, number, fen, played: r.played, san: r.san, title: r.title, text: r.text }].sort((a, b) => a.ply - b.ply);
        save();
        if (!stale(t) && over()) panelNow();
      }
      return r;
    }
    async function playerMove(from, to, dragged) {
      if (busy || over()) return;
      busy = true; asking = false;
      const m = await toMove(pos, from, to);
      if (stale(t) || over()) return;
      if (outOfTime()) return flag();
      const before = pos.fen(), number = pos.full, ply = game.moves.length;
      arrows = [];
      feedback = null;
      apply(m);
      draw(!dragged);
      panelNow();
      const checking = review(before, uci(m), ply, number);
      if (nova) {
        const check = pos.inCheck(), known = opened;
        checking.then(r => { if (r && !stale(t) && !over()) nova.judge(r, { check, opened: known }); });
      }
      if (!game.coach) {
        busy = false;
        if (!over()) appMove();
        return;
      }
      const r = await checking;
      if (stale(t) || !r) return;
      busy = false;
      const wrong = r.kind === 'bad' || r.kind === 'miss';
      feedback = { kind: r.kind === 'ok' ? 'note' : r.kind, title: r.title, text: r.text, best: r.best, bestSan: r.bestSan, san: r.san, fen: before };
      if (r.reply) arrows = [[r.reply.slice(0, 2), r.reply.slice(2, 4), 'danger']];
      if (over()) { draw(); return panelNow(); }
      if (wrong) feedback.decide = true;
      draw(); panelNow();
      if (!wrong) appMove();
    }
    async function appMove() {
      busy = true;
      const c = game.clock;
      if (c && game.moves.length && !c.since) c.since = Date.now();
      draw(); panelNow();
      const mine = c ? left(pos.turn) : Infinity;
      const think = c ? Math.max(80, Math.min(4000, mine / 30 + c.inc / 2)) : 4000;
      const at = game.moves.length;
      const [u] = await Promise.all([engine('botMove', game.moves, game.bot, think), wait(Math.min(bot.pace, mine / 50))]);
      if (stale(t) || over() || game.moves.length !== at) return;
      if (outOfTime()) return flag();
      apply(pos.find(u));
      busy = false;
      draw(true); panelNow();
      if (!over()) waitForMove();
    }

    if (over()) finish(false);
    draw();
    panelNow();
    startTimer();
    if (nova) {
      if (over()) bubble.textContent = 'Buena partida. Puedes revisarla o pedirme la revancha.';
      else {
        if (game.from && game.moves.length === game.from) nova.say(`Partimos desde el ${game.name.replace(/^Gambito/, 'gambito')}. ¡Dale!`, true);
        else nova.start(game.moves.length);
        if (pos.turn === game.color) waitForMove();
      }
    }
    if (!over() && pos.turn !== game.color) appMove();
  }

  function openRetry(mk) {
    const t = newToken();
    openStage(`Jugada ${mk.number}`, `Jugaste ${mk.san}. Encuentra algo mejor.`, ['Partida', resumeGame]);
    const pos = new Pos(mk.fen);
    const flipped = pos.turn < 0;
    let locked = false;
    const draw = (extra = {}) => board.set({ pos, flipped, ...extra,
      targets: from => (locked ? [] : targetsFrom(pos)(from)),
      onMove: async (from, to, dragged) => {
        locked = true;
        const m = await toMove(pos, from, to);
        if (stale(t)) return;
        pos.make(m);
        draw({ last: [from, to], animate: !dragged });
        show(card('note', 'Revisando…', ''));
        const r = await analyst('analyze', mk.fen, uci(m));
        if (stale(t)) return;
        if (r.kind === 'bad' || r.kind === 'miss') {
          show(card(r.kind, r.title, r.text), buttons([['Probar otra', () => openRetry(mk), true], ['Volver a la partida', resumeGame]]));
        } else show(card('great', '¡Mucho mejor!', r.text), buttons([['Volver a la partida', resumeGame, true]]));
      } });
    draw();
    show(card('', 'Lo que pasó', mk.text));
  }

  // La pestaña Jugar: sigue la partida abierta o muestra la sala
  function open() {
    if (friend().active()) return friend().open();
    const state = settle();
    return state && !state.over ? resumeGame() : lobby();
  }

  return { open, lobby, settle, setup, fromLine };
}
