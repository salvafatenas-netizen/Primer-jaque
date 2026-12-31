// Jugar en línea, con un amigo (por enlace) o con quien esté buscando rival. Sin cuentas ni ELO.
import { Pos, sqName, uci } from './engine.js';
import { CLOCKS, formatClock } from './elo.js';
import { pieceSvg } from './board.js';
import { replay, canWin } from './play.js';
import { openRelay } from './relay.js';
import { findRival } from './match.js';

const KEY = 'primer-jaque-amigo';
const random = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
const letter = color => (color > 0 ? 'w' : 'b');
const validRoom = id => /^pj-[a-z2-9]{10}$/.test(id);
const ALIVE = 12000;    // sin noticias por este tiempo, el otro está desconectado
const NO_LINE = 'No logro conectarme. Revisa tu internet; sigo intentando.';
const NO_FRIEND = 'No encuentro a tu amigo. Pídele que abra la app y la deje en pantalla; sigo intentando.';
const ONLINE_CLOCK = '10+0'; // un solo ritmo para que sea más fácil encontrarse

export function createFriend(ui) {
  const { board, promo, card, buttons, show, openStage, setSay, toMove, targetsFrom, current, newToken, stale, mark, lobby, review, playNova } = ui;
  const column = document.querySelector('#boardcol');
  const top = document.querySelector('#topbar'), bottom = document.querySelector('#bottombar');
  // Dentro de Claude la página no puede conectarse con otros aparatos
  const available = !window.claude?.use && !!window.WebSocket && !!window.crypto?.subtle;

  let s = null;           // la partida
  let line = null, view = null, timer = 0, giveUp = 0, seeker = null;
  let seen = 0, began = 0, sent = 0, was = false, synced = false;
  let own = false;        // abrieron su propio enlace en este aparato
  let trouble = '';       // aviso de conexión
  let asking = '';        // 'resign' | 'leave'
  let offer = '';         // 'sent' | 'received'
  let rematch = '';       // 'sent' | 'received'
  try { s = JSON.parse(localStorage.getItem(KEY)); } catch { /* sin almacenamiento */ }
  if (s && !validRoom(s.room)) s = null;
  // una búsqueda que no alcanzó a conectar no se retoma
  if (s?.stranger && !s.joined && !s.guest) s = null;
  // Cómo llamar al otro según de dónde salió
  const who = () => (s?.stranger ? 'Tu rival' : 'Tu amigo');

  const save = () => { try { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); } catch { /* sin almacenamiento */ } };
  const showing = () => view !== null && !stale(view);
  const connected = () => !!line?.online && Date.now() - seen < ALIVE;
  const send = msg => line?.send({ side: s.role, key: s.role === 'guest' ? s.key : undefined, round: s.round, ...msg });
  const newClock = id => {
    const c = CLOCKS.find(c => c.id === id);
    return c?.secs ? { w: c.secs * 1000, b: c.secs * 1000, inc: c.inc * 1000 } : null;
  };
  const link = () => `${location.origin}${location.pathname}#sala=${s.room}`;

  /* ---------- Estado de la partida ---------- */
  const game = () => replay(s.moves);
  function result({ pos, status } = game()) {
    if (s.end) return s.end;
    if (status === 'mate') return { winner: -pos.turn, by: 'mate' };
    return status ? { winner: 0, by: status } : null;
  }
  const left = (color, turn) => s.clock[letter(color)] - (s.since && color === turn ? Date.now() - s.since : 0);
  function stopClock(turn) {
    if (!s.clock || !s.since) return;
    s.clock[letter(turn)] = Math.max(0, left(turn, turn));
    s.since = null;
  }
  function finish(end) {
    const { pos } = game();
    stopClock(pos.turn);
    s.end = end;
    offer = ''; asking = '';
    promo.hidden = true;
    save();
    render();
  }
  function timeUp(color) {
    const { pos } = game();
    finish({ winner: canWin(pos, -color) ? -color : 0, by: 'time' });
  }
  function reset(round, color) {
    Object.assign(s, { round, color, moves: [], clock: newClock(s.clockId), since: null, end: null });
    offer = rematch = asking = '';
    save();
    enter();
  }
  const addMove = u => s.moves.push(u);

  /* ---------- Conexión ---------- */
  function disconnect() {
    line?.close();
    line = null;
    seen = 0;
    was = synced = false;
  }
  function connect() {
    if (!s) return;
    disconnect();
    began = Date.now();
    sent = 0;
    trouble = '';
    const mine = (line = openRelay(s.room, {
      onMessage: msg => { if (line === mine && s && msg && typeof msg === 'object') receive(msg); },
      onChange: () => {
        if (line !== mine) return;
        if (mine.online) { if (trouble === NO_LINE) trouble = ''; pulse(); }
        render();
      },
    }));
  }
  // Cada pocos segundos: el invitado saluda hasta que le respondan; después, latidos
  function pulse() {
    if (!s || !line?.online) return;
    sent = Date.now();
    if (s.role === 'guest' && !connected()) return send({ t: 'hello', ...snapshot() });
    if (!playing()) return;
    send({ t: 'ping', ...position() });
    // lo que aún no tiene respuesta se repite, por si el mensaje se perdió
    if (offer === 'sent') send({ t: 'draw' });
    if (rematch === 'sent') send({ t: 'rematch' });
  }
  const position = () => ({ ply: s.moves.length, over: !!s.end });
  function snapshot() {
    const { pos } = game();
    const clock = s.clock && { w: left(1, pos.turn), b: left(-1, pos.turn) };
    return { round: s.round, moves: s.moves, clock, end: s.end };
  }
  // Al reconectarse, manda la partida más avanzada
  function merge(msg) {
    if (!Array.isArray(msg.moves) || !Number.isInteger(msg.round)) return;
    if (msg.round > s.round) reset(msg.round, -s.color);
    if (msg.round !== s.round) return;
    const longer = msg.moves.length > s.moves.length && s.moves.every((u, i) => u === msg.moves[i]);
    if (longer) {
      const pos = new Pos();
      for (const u of msg.moves) {
        const m = typeof u === 'string' && pos.find(u);
        if (!m) return;
        pos.make(m);
      }
      s.moves = [...msg.moves];
      offer = '';
      if (s.clock && msg.clock) {
        for (const k of ['w', 'b']) if (Number.isFinite(msg.clock[k])) s.clock[k] = Math.max(0, msg.clock[k]);
        s.since = s.moves.length ? Date.now() : null;
      }
    }
    if (!s.end && msg.end && [1, -1, 0].includes(msg.end.winner) && ['resign', 'time', 'agreed'].includes(msg.end.by)) {
      stopClock(game().pos.turn);
      s.end = { winner: msg.end.winner, by: msg.end.by };
    }
    save();
  }

  function heard() {
    seen = Date.now();
    trouble = '';
    own = false;
  }

  function receive(msg) {
    // otra pestaña con mi mismo papel no es mi amigo
    if (msg.side === s.role || !['host', 'guest'].includes(msg.side)) return;
    if (s.role === 'host') {
      if (typeof msg.key !== 'string') return;
      if (s.guest && s.guest !== msg.key) { if (msg.t === 'hello') send({ t: 'full', to: msg.key }); return; }
      if (msg.t === 'hello') {
        const first = !s.guest;
        s.guest = msg.key;
        heard();
        was = true;
        merge(msg);
        send({ t: 'welcome', to: s.guest, color: -s.color, clockId: s.clockId, ...snapshot() });
        save();
        return first ? enter() : render();
      }
      if (!s.guest) return;
    } else {
      if (msg.t === 'welcome') {
        if (msg.to !== s.key) return;
        const first = !s.joined;
        if (first) {
          if (![1, -1].includes(msg.color) || !CLOCKS.some(k => k.id === msg.clockId) || !Number.isInteger(msg.round)) return;
          Object.assign(s, { joined: true, color: msg.color, clockId: msg.clockId, clock: newClock(msg.clockId), round: msg.round });
        }
        heard();
        was = true;
        merge(msg);
        save();
        return first ? enter() : render();
      }
      if (msg.t === 'full') {
        if (msg.to !== s.key || s.joined) return;
        disconnect();
        trouble = 'Esa partida ya tiene a sus dos jugadores.';
        return render();
      }
      if (!s.joined) return;
    }
    if (msg.t === 'bye') { trouble = `${who()} salió de la partida.`; seen = 0; was = synced = false; offer = rematch = ''; return render(); }

    const back = !connected();
    heard();
    was = true;
    if (msg.t === 'ping' || msg.t === 'pong') {
      synced = msg.round === s.round && msg.ply === s.moves.length && msg.over === !!s.end;
      // responder el latido funciona aunque la pestaña esté en segundo plano
      if (msg.t === 'ping') {
        send({ t: 'pong', ...position() });
        if (!synced) send({ t: 'state', ...snapshot() });
      }
      return back ? render() : undefined;
    }
    if (msg.t === 'sync') return send({ t: 'state', ...snapshot() });
    if (msg.t === 'state') { merge(msg); return render(); }
    if (msg.t === 'rematch-yes' && msg.round === s.round + 1) return reset(msg.round, -s.color);
    if (msg.round !== s.round) return;
    const g = game(), over = result(g);
    if (msg.t === 'move' && !over) {
      if (msg.ply !== s.moves.length) return msg.ply > s.moves.length ? send({ t: 'sync' }) : undefined;
      const m = typeof msg.u === 'string' && g.pos.turn === -s.color && g.pos.find(msg.u);
      if (!m) return send({ t: 'sync' });
      addMove(uci(m));
      if (s.clock) {
        if (Number.isFinite(msg.left)) s.clock[letter(-s.color)] = Math.max(0, msg.left);
        s.since = result() ? null : Date.now();
      }
      offer = '';
      save();
      return render(true);
    }
    if (msg.t === 'resign' && !over) return finish({ winner: s.color, by: 'resign' });
    if (msg.t === 'flag' && !over) return timeUp(-s.color);
    if (msg.t === 'draw' && !over && offer !== 'received') { offer = 'received'; return render(); }
    if (msg.t === 'draw-yes' && offer === 'sent' && !over) return finish({ winner: 0, by: 'agreed' });
    if (msg.t === 'draw-no') { offer = ''; return render(); }
    if (msg.t === 'rematch' && over) {
      if (rematch === 'sent' && s.role === 'host') return acceptRematch();
      if (rematch === 'received') return;
      rematch = 'received';
      return render();
    }
  }
  function acceptRematch() {
    send({ t: 'rematch-yes', round: s.round + 1 });
    reset(s.round + 1, -s.color);
  }

  // Latido: detecta una conexión caída y vigila los relojes
  function beat() {
    if (!s) return;
    const now = Date.now(), live = connected();
    if (now - sent > (s.role === 'guest' && !live ? 2000 : 3000)) pulse();
    if (was && !live) { was = synced = false; offer = rematch = ''; render(); }
    if (!live && !playing() && !trouble && line && now - began > 9000) {
      trouble = !line.online ? NO_LINE : s.role === 'guest' ? NO_FRIEND : '';
      if (trouble) render();
    }
    if (!playing()) return;
    const { pos } = game();
    if (!result() && s.clock && s.since) {
      if (pos.turn === s.color && left(s.color, pos.turn) <= 0) { send({ t: 'flag' }); timeUp(s.color); }
      // Si el otro no avisa, se le da un margen; sin estar al día con él no se decide nada
      else if (live && synced && pos.turn !== s.color && left(pos.turn, pos.turn) <= -15000) timeUp(pos.turn);
      else paintClocks(pos);
    }
  }
  function startBeat() { clearInterval(timer); timer = setInterval(beat, 200); }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !s || !line) return;
    synced = false;
    sent = 0;
    line.wake();
  });

  /* ---------- Pantallas ---------- */
  const tag = () => { mark('jugar'); Object.assign(current, { tab: 'jugar', lesson: null, puzzle: null }); };
  const playing = () => !!s && (s.joined || !!s.guest);

  function leave(after = lobby) {
    clearTimeout(giveUp);
    if (s) {
      if (playing() && !result() && s.moves.length >= 2) send({ t: 'resign' });
      send({ t: 'bye' });
    }
    disconnect();
    clearInterval(timer);
    s = null;
    own = false;
    trouble = asking = offer = rematch = '';
    save();
    if (location.hash.startsWith('#sala=')) history.replaceState(null, '', location.pathname);
    after();
  }

  /* ---------- Buscar rival ---------- */
  function stopSearch() {
    seeker?.stop();
    seeker = null;
  }
  function search() {
    // una partida con desconocido que ya terminó se cierra sola para buscar otra
    if (s?.stranger && result()) return leave(search);
    if (s) return open();
    stopSearch();
    const mine = (view = newToken());
    tag();
    const cancel = () => { stopSearch(); lobby(); };
    openStage('Buscar rival', 'Conectando…', ['Rivales', cancel]);
    board.set({ pos: new Pos() });
    const started = Date.now();
    let long = false;
    const paint = () => {
      const c = card('', 'Buscando a alguien', 'La partida se arma cuando otra persona esté buscando al mismo tiempo. Son 10 minutos por lado y no cambia tu ELO.');
      const nodes = [c];
      if (long) {
        const none = card('note', 'Todavía no aparece nadie', 'Puedes seguir esperando, jugar con Nova o invitar a un amigo.');
        none.appendChild(buttons([
          ['Jugar con Nova', () => { stopSearch(); playNova(); }, true],
          ['Invitar a un amigo', () => { stopSearch(); create(); }],
        ]));
        nodes.push(none);
      }
      nodes.push(buttons([['Dejar de buscar', cancel]]));
      show(...nodes);
    };
    paint();
    const finder = (seeker = findRival({ onFound: (role, room) => { if (stale(mine) || seeker !== finder) return; seeker = null; match(role, room); } }));
    const tick = setInterval(() => {
      // si la persona se fue a otra pantalla, se deja de buscar
      if (stale(mine) || seeker !== finder) { clearInterval(tick); finder.stop(); return; }
      const secs = Math.floor((Date.now() - started) / 1000);
      setSay(finder.online ? `Buscando rival… ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : secs > 8 ? NO_LINE : 'Conectando…');
      if (!long && secs >= 30) { long = true; paint(); }
    }, 500);
  }
  function match(role, room) {
    disconnect();
    const base = { room, since: null, moves: [], end: null, round: 1, stranger: true };
    s = role === 'host'
      ? { ...base, role, guest: '', color: Math.random() < 0.5 ? 1 : -1, clockId: ONLINE_CLOCK, clock: newClock(ONLINE_CLOCK) }
      : { ...base, role, key: random(16), joined: false, color: 1, clockId: 'none', clock: null };
    save();
    // si el otro no llega, se vuelve a buscar
    clearTimeout(giveUp);
    giveUp = setTimeout(() => { if (s?.room === room && !playing()) leave(showing() ? search : () => {}); }, 14000);
    enter();
    connect();
    startBeat();
  }

  function create() {
    view = newToken();
    tag();
    openStage('Jugar con un amigo', 'Elige el ritmo y tu color. Después te doy el enlace.', ['Rivales', lobby]);
    board.set({ pos: new Pos() });
    const form = document.createElement('form');
    form.className = 'card setup';
    const seg = (name, title, options, value) => `<fieldset><legend>${title}</legend><div class="seg">${options.map(([v, label]) => `<label><input type="radio" name="${name}" id="f-${name}-${v}" value="${v}" ${v === value ? 'checked' : ''}><span>${label}</span></label>`).join('')}</div></fieldset>`;
    form.innerHTML = seg('clock', 'Reloj', CLOCKS.map(c => [c.id, c.label]), '10+0') +
      seg('color', 'Tus piezas', [['w', 'Blancas'], ['r', 'Al azar'], ['b', 'Negras']], 'r') +
      '<p class="fine">Las partidas entre amigos no cambian tu ELO.</p><button class="btn primary" type="submit">Crear enlace</button>';
    form.onsubmit = e => {
      e.preventDefault();
      const pick = form.color.value;
      const color = pick === 'w' ? 1 : pick === 'b' ? -1 : Math.random() < 0.5 ? 1 : -1;
      s = { role: 'host', room: `pj-${random(10)}`, guest: '', color, clockId: form.clock.value, clock: newClock(form.clock.value), since: null, moves: [], end: null, round: 1 };
      save();
      enter();
      connect();
      startBeat();
    };
    show(form);
  }

  // Muestra la partida (o la invitación) en curso
  function enter() {
    if (!s) return create();
    view = newToken();
    tag();
    if (!playing()) {
      openStage(s.stranger ? 'Rival encontrado' : s.role === 'host' ? 'Invita a tu amigo' : 'Entrando a la partida', '', ['Rivales', lobby]);
      board.set({ pos: new Pos() });
    } else {
      openStage(s.stranger ? 'En línea' : 'Contra tu amigo', '', ['Rivales', lobby]);
      column.classList.add('playing');
      top.hidden = bottom.hidden = false;
      top.innerHTML = `<span class="avatar mine">${pieceSvg(letter(-s.color) + 'k')}</span><span class="who"><strong>${s.stranger ? 'Rival' : 'Tu amigo'}</strong><em></em></span><time></time>`;
      bottom.innerHTML = `<span class="avatar mine">${pieceSvg(letter(s.color) + 'k')}</span><span class="who"><strong>Tú</strong><em></em></span><time></time>`;
    }
    render();
  }

  function paintClocks(pos) {
    if (!showing() || !playing()) return;
    for (const [el, color] of [[top, -s.color], [bottom, s.color]]) {
      const time = el.querySelector('time');
      if (!time) return;
      time.hidden = !s.clock;
      el.classList.toggle('turn', !result() && pos.turn === color);
      if (!s.clock) continue;
      const ms = left(color, pos.turn);
      time.textContent = formatClock(ms);
      time.className = (ms < 20000 ? 'low ' : '') + (s.since && pos.turn === color ? 'running' : '');
    }
  }

  function inviteCard() {
    const c = card('', 'Envíale este enlace', 'Cuando lo abra, empieza la partida. Si sales de aquí para mandarlo, vuelve a esta página.');
    const input = document.createElement('input');
    input.className = 'link';
    input.readOnly = true;
    input.value = link();
    input.setAttribute('aria-label', 'Enlace de la partida');
    input.onfocus = () => input.select();
    const actions = [['Copiar enlace', async e => {
      const b = e.currentTarget;
      try { await navigator.clipboard.writeText(input.value); b.textContent = '¡Copiado!'; }
      catch { input.select(); b.textContent = 'Selecciónalo y cópialo'; }
    }, true]];
    if (navigator.share) actions.push(['Compartir', () => navigator.share({ title: 'Primer Jaque', text: '¡Juguemos ajedrez!', url: link() }).catch(() => {})]);
    c.append(input, buttons(actions));
    return c;
  }

  function sheet(sans) {
    const rows = [];
    for (let i = 0; i < sans.length; i += 2) rows.push(`<tr><td>${i / 2 + 1}</td><td>${sans[i]}</td><td>${sans[i + 1] || ''}</td></tr>`);
    if (!rows.length) return null;
    const d = document.createElement('div');
    d.className = 'scroll';
    d.innerHTML = `<table class="sheet" aria-label="Jugadas">${rows.join('')}</table>`;
    return d;
  }

  function resultText(o) {
    const won = o.winner === s.color;
    if (o.by === 'resign') return won ? ['¡Ganaste!', `${who()} se rindió.`] : ['Te rendiste', 'La próxima es tuya.'];
    if (o.by === 'time') {
      if (!o.winner) return ['Tablas', 'Se acabó el tiempo, pero al otro no le quedaban piezas para dar mate.'];
      return won ? ['¡Ganaste por tiempo!', `A ${who().toLowerCase()} se le acabó el reloj.`] : ['Se te acabó el tiempo', `Ganó ${who().toLowerCase()}.`];
    }
    if (o.by === 'mate') return won ? ['¡Jaque mate! Ganaste', 'Muy bien jugado.'] : ['Jaque mate', `Ganó ${who().toLowerCase()}.`];
    return ['Tablas', { agreed: 'Los dos aceptaron.', stalemate: 'Rey ahogado: quien debía mover no tenía jugadas.', material: 'No quedan piezas suficientes para dar mate.', repetition: 'La misma posición se repitió tres veces.', fifty: 'Pasaron 50 jugadas sin capturas ni avances de peón.' }[o.by]];
  }

  function render(animate = false) {
    if (!showing() || !s) return;
    if (!playing()) {
      if (s.stranger) {
        setSay(trouble || 'Conectando con tu rival…');
        return show(buttons([['Cancelar', () => leave()]]));
      }
      setSay(trouble || (s.role === 'host' ? (line?.online ? 'Esperando a tu amigo…' : 'Preparando la partida…') : 'Conectando con tu amigo…'));
      const nodes = s.role === 'host' ? [inviteCard()] : [];
      if (own) nodes.unshift(card('note', 'Este es tu propio enlace', 'Envíaselo a tu amigo: tiene que abrirlo en su celular o computador.'));
      nodes.push(buttons([['Cancelar', () => leave()]]));
      return show(...nodes);
    }
    const { pos, sans, status } = game();
    const o = result({ pos, status });
    const mine = pos.turn === s.color;
    const u = s.moves.at(-1);
    board.set({ pos, flipped: s.color < 0, last: u ? [u.slice(0, 2), u.slice(2, 4)] : null, animate,
      targets: from => (o || !mine || !connected() ? [] : targetsFrom(pos)(from)),
      onMove: playerMove });
    let say = o ? 'La partida terminó.' : mine ? `Te toca. Juegas con ${s.color > 0 ? 'blancas' : 'negras'}.` : `Le toca a ${who().toLowerCase()}.`;
    if (!o && !connected()) say = trouble || 'Se cortó la conexión. Reconectando…';
    else if (!o && s.clock && !s.moves.length) say += ' El reloj arranca con la primera jugada.';
    setSay(say);
    top.querySelector('em').textContent = connected() ? 'Conectado' : 'Sin conexión';
    bottom.querySelector('em').textContent = s.stranger ? 'Partida en línea' : 'Partida entre amigos';

    const nodes = [];
    if (o) {
      const [title, text] = resultText(o);
      nodes.push(card('note', title, text));
      if (rematch === 'received') {
        const c = card('', `${who()} quiere la revancha`, '');
        c.appendChild(buttons([['Aceptar', acceptRematch, true]]));
        nodes.push(c);
      }
      if (s.moves.length >= 2) {
        nodes.push(buttons([['Revisar partida', () => review.open({ moves: s.moves, color: s.color, rival: s.stranger ? 'Rival' : 'Tu amigo', back: ['Partida', enter] }), true]]));
      }
      nodes.push(buttons([
        [rematch === 'sent' ? 'Revancha pedida…' : 'Revancha', () => { if (rematch === 'received') return acceptRematch(); rematch = 'sent'; send({ t: 'rematch' }); render(); }, false, !connected() || rematch === 'sent'],
        ['Salir', () => leave()],
      ]));
      if (s.stranger) nodes.push(buttons([['Buscar otro rival', () => leave(search)]]));
    } else if (asking) {
      const c = card('note', asking === 'resign' ? '¿Te rindes?' : '¿Salir de la partida?', asking === 'resign' ? `Gana ${who().toLowerCase()}.` : connected() ? 'La partida se pierde.' : 'La partida queda sin terminar.');
      c.appendChild(buttons([
        [asking === 'resign' ? 'Sí, rendirme' : 'Sí, salir', () => { if (asking === 'leave') return leave(); send({ t: 'resign' }); finish({ winner: -s.color, by: 'resign' }); }, true],
        ['Seguir jugando', () => { asking = ''; render(); }],
      ]));
      nodes.push(c);
    } else {
      if (offer === 'received') {
        const c = card('note', `${who()} ofrece tablas`, '');
        c.appendChild(buttons([
          ['Aceptar tablas', () => { send({ t: 'draw-yes' }); finish({ winner: 0, by: 'agreed' }); }, true],
          ['No, seguir', () => { send({ t: 'draw-no' }); offer = ''; render(); }],
        ]));
        nodes.push(c);
      }
      const started = s.moves.length >= 2;
      nodes.push(buttons(started
        ? [[offer === 'sent' ? 'Tablas ofrecidas…' : 'Ofrecer tablas', () => { offer = 'sent'; send({ t: 'draw' }); render(); }, false, offer !== '' || !connected()],
          ['Rendirme', () => { asking = 'resign'; render(); }, false, !connected()],
          ...(connected() ? [] : [['Salir', () => { asking = 'leave'; render(); }]])]
        : [['Salir', () => leave()]]));
    }
    nodes.push(sheet(sans));
    show(...nodes);
    paintClocks(pos);
  }

  async function playerMove(from, to, dragged) {
    const before = game(), ply = s.moves.length, round = s.round;
    if (result(before) || before.pos.turn !== s.color || !connected()) return;
    const m = await toMove(before.pos, from, to);
    // mientras elegías la pieza de coronación pudo pasar algo
    if (!s || s.round !== round || s.moves.length !== ply || result()) return;
    if (s.clock && ply) {
      if (s.since && left(s.color, s.color) <= 0) { send({ t: 'flag' }); return timeUp(s.color); }
      stopClock(s.color);
    }
    if (s.clock) s.clock[letter(s.color)] += s.clock.inc;
    addMove(uci(m));
    if (s.clock) s.since = result() ? null : Date.now();
    offer = '';
    save();
    send({ t: 'move', ply, u: uci(m), left: s.clock?.[letter(s.color)] });
    render(!dragged);
  }

  // Alguien abrió un enlace de invitación
  function join(room) {
    if (!available || !validRoom(room)) return false;
    own = s?.room === room && s.role === 'host' && !s.guest;
    if (s?.room !== room) {
      disconnect();
      s = { role: 'guest', room, key: random(16), joined: false, color: 1, clockId: 'none', clock: null, since: null, moves: [], end: null, round: 1 };
      save();
    }
    enter();
    connect();
    startBeat();
    return true;
  }

  // Si se recargó la página con una partida abierta, se vuelve a conectar
  function resume() {
    if (!available || !s || line) return;
    connect();
    startBeat();
  }

  function open() {
    if (!s) return create();
    resume();
    return enter();
  }

  // "Con un amigo": si quedó una partida ya terminada contra un desconocido, se cierra y se crea el enlace
  const invite = () => (s?.stranger && result() ? leave(create) : open());

  return {
    available,
    active: () => available && !!s,
    stranger: () => !!s?.stranger,
    open,
    invite,
    search,
    join,
    resume,
  };
}
