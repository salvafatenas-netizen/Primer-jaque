// Jugar con un amigo: los dos aparatos se conectan entre sí, sin cuentas ni ELO.
import { Pos, sqName, uci } from './engine.js';
import { CLOCKS, formatClock } from './elo.js';
import { pieceSvg } from './board.js';
import { replay, canWin } from './play.js';

const KEY = 'primer-jaque-amigo';
const random = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
const letter = color => (color > 0 ? 'w' : 'b');
const validRoom = id => /^pj-[a-z2-9]{10}$/.test(id);

export function createFriend(ui) {
  const { board, promo, card, buttons, show, openStage, setSay, toMove, targetsFrom, current, newToken, stale, mark, lobby, review } = ui;
  const column = document.querySelector('#boardcol');
  const top = document.querySelector('#topbar'), bottom = document.querySelector('#bottombar');
  // Dentro de Claude la página no puede conectarse con otros aparatos
  const available = !window.claude?.use && !!window.RTCPeerConnection;

  let s = null;           // la partida
  let peer = null, conn = null, view = null, timer = 0, heard = 0, retry = 0;
  let trouble = '';       // aviso de conexión
  let asking = '';        // 'resign' | 'leave'
  let offer = '';         // 'sent' | 'received'
  let rematch = '';       // 'sent' | 'received'
  try { s = JSON.parse(localStorage.getItem(KEY)); } catch { /* sin almacenamiento */ }
  if (s && !validRoom(s.room)) s = null;

  const save = () => { try { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); } catch { /* sin almacenamiento */ } };
  const showing = () => view !== null && !stale(view);
  const connected = () => !!conn?.open;
  const send = msg => { if (connected()) conn.send({ ...msg, round: msg.round ?? s.round }); };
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
  function loadLibrary() {
    if (window.Peer) return Promise.resolve();
    return new Promise((done, fail) => {
      const tag = document.createElement('script');
      tag.src = new URL('./peerjs.min.js', import.meta.url).href;
      tag.onload = done;
      tag.onerror = () => { tag.remove(); fail(new Error('sin biblioteca')); };
      document.head.appendChild(tag);
    });
  }
  function disconnect() {
    clearTimeout(retry);
    const old = peer;
    peer = conn = null;
    old?.destroy();
  }
  const later = (fn, ms) => { clearTimeout(retry); retry = setTimeout(fn, ms); };

  async function connect() {
    if (!s) return;
    disconnect();
    try { await loadLibrary(); } catch { trouble = 'No pude cargar la conexión. Revisa tu internet.'; render(); return later(connect, 4000); }
    if (!s || peer) return;
    const options = window.__peerOptions || {};
    const mine = (peer = s.role === 'host' ? new window.Peer(s.room, options) : new window.Peer(options));
    mine.on('open', () => { if (peer !== mine) return; trouble = ''; render(); if (s.role === 'guest') call(); });
    mine.on('connection', c => { if (peer === mine && s.role === 'host') wire(c); });
    mine.on('disconnected', () => setTimeout(() => { if (peer === mine && !mine.destroyed) mine.reconnect(); }, 1500));
    mine.on('error', e => {
      if (peer !== mine) return;
      if (e.type === 'peer-unavailable') {
        trouble = 'No encuentro a tu amigo. Pídele que abra la app y la deje en pantalla; sigo intentando.';
        render();
        return later(call, 3000);
      }
      trouble = 'Problema de conexión. Sigo intentando…';
      render();
      if (e.type !== 'webrtc') later(connect, 4000);
    });
  }
  // El invitado llama al anfitrión
  function call() {
    if (!peer || peer.destroyed || peer.disconnected || connected()) return;
    conn?.close();
    wire(peer.connect(s.room, { reliable: true }));
    later(() => { if (!connected()) call(); }, 8000);
  }
  function wire(c) {
    if (s.role === 'guest') conn = c;
    c.on('open', () => {
      if (s?.role !== 'guest' || conn !== c) return;
      heard = Date.now();
      trouble = '';
      c.send({ t: 'hello', key: s.key, ...snapshot() });
      render();
    });
    c.on('data', msg => { if (s && msg && typeof msg === 'object') receive(c, msg); });
    c.on('close', () => { if (conn === c) lost(); });
    c.on('error', () => { if (conn === c) lost(); });
  }
  function lost() {
    const old = conn;
    conn = null;
    old?.close();
    offer = rematch = '';
    render();
    if (s?.role === 'guest') later(call, 2000);
  }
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

  function receive(c, msg) {
    if (s.role === 'host' && msg.t === 'hello') {
      if (typeof msg.key !== 'string') return;
      if (s.guest && s.guest !== msg.key) { c.send({ t: 'full' }); return setTimeout(() => c.close(), 500); }
      const first = !s.guest;
      s.guest = msg.key;
      if (conn && conn !== c) conn.close();
      conn = c;
      heard = Date.now();
      trouble = '';
      merge(msg);
      c.send({ t: 'welcome', color: -s.color, clockId: s.clockId, ...snapshot() });
      save();
      return first ? enter() : render();
    }
    if (c !== conn) return;
    heard = Date.now();
    // responder el latido funciona aunque la pestaña esté en segundo plano
    if (msg.t === 'ping') return send({ t: 'pong' });
    if (msg.t === 'welcome' && s.role === 'guest') {
      const first = !s.joined;
      if (first) {
        if (![1, -1].includes(msg.color) || !CLOCKS.some(k => k.id === msg.clockId) || !Number.isInteger(msg.round)) return;
        Object.assign(s, { joined: true, color: msg.color, clockId: msg.clockId, clock: newClock(msg.clockId), round: msg.round });
      }
      merge(msg);
      save();
      return first ? enter() : render();
    }
    if (msg.t === 'full') { trouble = 'Esa partida ya tiene a sus dos jugadores.'; disconnect(); return render(); }
    if (msg.t === 'bye') { trouble = 'Tu amigo salió de la partida.'; return lost(); }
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
    if (msg.t === 'draw' && !over) { offer = 'received'; return render(); }
    if (msg.t === 'draw-yes' && offer === 'sent' && !over) return finish({ winner: 0, by: 'agreed' });
    if (msg.t === 'draw-no') { offer = ''; return render(); }
    if (msg.t === 'rematch' && over) {
      if (rematch === 'sent' && s.role === 'host') return acceptRematch();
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
    if (connected()) {
      if (Date.now() - (beat.sent || 0) > 3000) { beat.sent = Date.now(); send({ t: 'ping' }); }
      if (Date.now() - heard > 15000) lost();
    }
    if (s.joined || s.guest) {
      const { pos } = game();
      if (!result() && s.clock && s.since) {
        if (pos.turn === s.color && left(s.color, pos.turn) <= 0) { send({ t: 'flag' }); timeUp(s.color); }
        // Si el otro no avisa, se le da un margen; sin conexión no se decide nada
        else if (connected() && pos.turn !== s.color && left(pos.turn, pos.turn) <= -15000) timeUp(pos.turn);
        else paintClocks(pos);
      }
    }
  }
  function startBeat() { clearInterval(timer); timer = setInterval(beat, 200); }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !s || !peer) return;
    heard = Date.now();
    if (peer.destroyed) connect();
    else if (peer.disconnected) peer.reconnect();
    else if (s.role === 'guest' && !connected()) call();
  });

  /* ---------- Pantallas ---------- */
  const tag = () => { mark('jugar'); Object.assign(current, { tab: 'jugar', lesson: null, puzzle: null }); };
  const playing = () => !!s && (s.joined || !!s.guest);

  function leave() {
    if (s) {
      if (playing() && !result() && s.moves.length >= 2) send({ t: 'resign' });
      send({ t: 'bye' });
    }
    const old = peer;
    peer = conn = null;
    clearTimeout(retry);
    clearInterval(timer);
    // un instante para que el aviso alcance a salir
    setTimeout(() => old?.destroy(), 300);
    s = null;
    trouble = asking = offer = rematch = '';
    save();
    if (location.hash.startsWith('#sala=')) history.replaceState(null, '', location.pathname);
    lobby();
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
      openStage(s.role === 'host' ? 'Invita a tu amigo' : 'Entrando a la partida', '', ['Rivales', lobby]);
      board.set({ pos: new Pos() });
    } else {
      openStage('Contra tu amigo', '', ['Rivales', lobby]);
      column.classList.add('playing');
      top.hidden = bottom.hidden = false;
      top.innerHTML = `<span class="avatar mine">${pieceSvg(letter(-s.color) + 'k')}</span><span class="who"><strong>Tu amigo</strong><em></em></span><time></time>`;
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
    if (o.by === 'resign') return won ? ['¡Ganaste!', 'Tu amigo se rindió.'] : ['Te rendiste', 'La próxima es tuya.'];
    if (o.by === 'time') {
      if (!o.winner) return ['Tablas', 'Se acabó el tiempo, pero al otro no le quedaban piezas para dar mate.'];
      return won ? ['¡Ganaste por tiempo!', 'A tu amigo se le acabó el reloj.'] : ['Se te acabó el tiempo', 'Ganó tu amigo.'];
    }
    if (o.by === 'mate') return won ? ['¡Jaque mate! Ganaste', 'Muy bien jugado.'] : ['Jaque mate', 'Ganó tu amigo.'];
    return ['Tablas', { agreed: 'Los dos aceptaron.', stalemate: 'Rey ahogado: quien debía mover no tenía jugadas.', material: 'No quedan piezas suficientes para dar mate.', repetition: 'La misma posición se repitió tres veces.', fifty: 'Pasaron 50 jugadas sin capturas ni avances de peón.' }[o.by]];
  }

  function render(animate = false) {
    if (!showing() || !s) return;
    if (!playing()) {
      setSay(trouble || (s.role === 'host' ? (peer?.open ? 'Esperando a tu amigo…' : 'Preparando la partida…') : 'Conectando con tu amigo…'));
      const nodes = s.role === 'host' ? [inviteCard()] : [];
      nodes.push(buttons([['Cancelar', leave]]));
      return show(...nodes);
    }
    const { pos, sans, status } = game();
    const o = result({ pos, status });
    const mine = pos.turn === s.color;
    const u = s.moves.at(-1);
    board.set({ pos, flipped: s.color < 0, last: u ? [u.slice(0, 2), u.slice(2, 4)] : null, animate,
      targets: from => (o || !mine || !connected() ? [] : targetsFrom(pos)(from)),
      onMove: playerMove });
    let say = o ? 'La partida terminó.' : mine ? `Te toca. Juegas con ${s.color > 0 ? 'blancas' : 'negras'}.` : 'Le toca a tu amigo.';
    if (!o && !connected()) say = trouble || 'Se cortó la conexión. Reconectando…';
    else if (!o && s.clock && !s.moves.length) say += ' El reloj arranca con la primera jugada.';
    setSay(say);
    top.querySelector('em').textContent = connected() ? 'Conectado' : 'Sin conexión';
    bottom.querySelector('em').textContent = 'Partida entre amigos';

    const nodes = [];
    if (o) {
      const [title, text] = resultText(o);
      nodes.push(card('note', title, text));
      if (rematch === 'received') {
        const c = card('', 'Tu amigo quiere la revancha', '');
        c.appendChild(buttons([['Aceptar', acceptRematch, true]]));
        nodes.push(c);
      }
      if (s.moves.length >= 2) {
        nodes.push(buttons([['Revisar partida', () => review.open({ moves: s.moves, color: s.color, rival: 'Tu amigo', back: ['Partida', enter] }), true]]));
      }
      nodes.push(buttons([
        [rematch === 'sent' ? 'Revancha pedida…' : 'Revancha', () => { if (rematch === 'received') return acceptRematch(); rematch = 'sent'; send({ t: 'rematch' }); render(); }, false, !connected() || rematch === 'sent'],
        ['Salir', leave],
      ]));
    } else if (asking) {
      const c = card('note', asking === 'resign' ? '¿Te rindes?' : '¿Salir de la partida?', asking === 'resign' ? 'Gana tu amigo.' : connected() ? 'La partida se pierde.' : 'La partida queda sin terminar.');
      c.appendChild(buttons([
        [asking === 'resign' ? 'Sí, rendirme' : 'Sí, salir', () => { if (asking === 'leave') return leave(); send({ t: 'resign' }); finish({ winner: -s.color, by: 'resign' }); }, true],
        ['Seguir jugando', () => { asking = ''; render(); }],
      ]));
      nodes.push(c);
    } else {
      if (offer === 'received') {
        const c = card('note', 'Tu amigo ofrece tablas', '');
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
        : [['Salir', leave]]));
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
    if (!available || !s || peer) return;
    connect();
    startBeat();
  }

  return {
    available,
    active: () => available && !!s,
    open: () => (s ? (resume(), enter()) : create()),
    join,
    resume,
  };
}
