// Buscar rival: junta a dos personas que estén buscando al mismo tiempo. Sin nombres ni chat.
import { openRelay } from './relay.js';

const WAITING = 'sala-de-espera-v1';
const random = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');

export function findRival({ onFound }) {
  const me = random(12);
  let pending = null, done = false, timer = 0;
  const line = openRelay(WAITING, { onMessage: receive, onChange: () => tick() });

  function stop() {
    done = true;
    clearInterval(timer);
    line.close();
  }
  function finish(role, room) {
    stop();
    onFound(role, room);
  }
  function tick() {
    if (done || !line.online) return;
    if (pending && Date.now() - pending.at > 6000) pending = null;
    if (!pending) line.send({ t: 'seek', id: me });
  }
  function receive(m) {
    if (done || !m || typeof m.id !== 'string') return;
    // de los dos, invita el que tiene el número menor; así no se cruzan
    if (m.t === 'seek') {
      if (pending || !(me < m.id)) return;
      pending = { id: m.id, room: `pj-${random(10)}`, at: Date.now() };
      return line.send({ t: 'offer', id: me, to: m.id, room: pending.room });
    }
    if (m.to !== me || !/^pj-[a-z2-9]{10}$/.test(m.room)) return;
    if (m.t === 'offer' && !pending) {
      line.send({ t: 'accept', id: me, to: m.id, room: m.room });
      return finish('guest', m.room);
    }
    if (m.t === 'accept' && pending?.id === m.id && pending.room === m.room) return finish('host', m.room);
  }
  timer = setInterval(tick, 1500);
  return { stop, get online() { return line.online; } };
}
