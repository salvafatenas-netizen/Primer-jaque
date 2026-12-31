// Canal entre dos aparatos a través de servidores públicos (MQTT sobre WebSocket).
// Nadie se conecta directo con nadie, así que sirve con wifi y con datos móviles.
// Todo va cifrado con una clave que sale del enlace de la partida.
// El de shiftr usa el puerto 443, que pasa por las redes que bloquean los demás; su usuario y clave son públicos.
const SERVERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', ['wss://public.cloud.shiftr.io', 'public', 'public']];
const enc = new TextEncoder(), dec = new TextDecoder();
const random = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => (b % 36).toString(36)).join('');

const text = s => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
function packet(type, body) {
  const size = [];
  let n = body.length;
  do { const d = n % 128; n = Math.floor(n / 128); size.push(n ? d | 128 : d); } while (n);
  return new Uint8Array([type, ...size, ...body]);
}

// Conexión a un servidor; si se cae, vuelve a abrirse sola
function server(entry, topic, onData, onChange) {
  const [url, ...login] = [].concat(entry);
  let ws = null, buffer = new Uint8Array(0), ready = false, closed = false, heard = 0, delay = 1000, retry = 0;
  const setReady = v => { if (ready !== v) { ready = v; onChange(); } };
  const write = data => { if (ws?.readyState === 1) ws.send(data); };

  function open() {
    clearTimeout(retry);
    if (closed) return;
    buffer = new Uint8Array(0);
    heard = Date.now();
    let sock;
    try { sock = new WebSocket(url, 'mqtt'); } catch { return later(); }
    ws = sock;
    sock.binaryType = 'arraybuffer';
    sock.onopen = () => write(packet(0x10, [...text('MQTT'), 4, login.length ? 0xc2 : 0x02, 0, 30, ...text('pj' + random(14)), ...login.flatMap(text)]));
    sock.onmessage = e => { if (ws === sock) { heard = Date.now(); feed(new Uint8Array(e.data)); } };
    sock.onclose = sock.onerror = () => { if (ws === sock) drop(); };
  }
  function later() {
    if (closed) return;
    clearTimeout(retry);
    retry = setTimeout(open, delay);
    delay = Math.min(delay * 2, 8000);
  }
  function drop() {
    const old = ws;
    ws = null;
    try { old?.close(); } catch { /* ya estaba cerrada */ }
    later();
    setReady(false);
  }
  // Un mensaje puede llegar partido o varios juntos
  function feed(chunk) {
    const all = new Uint8Array(buffer.length + chunk.length);
    all.set(buffer);
    all.set(chunk, buffer.length);
    buffer = all;
    for (;;) {
      let size = 0, unit = 1, i = 1, b;
      do {
        if (i >= buffer.length) return;
        b = buffer[i++];
        size += (b & 127) * unit;
        unit *= 128;
      } while (b & 128 && i < 5);
      if (buffer.length < i + size) return;
      const type = buffer[0] >> 4, body = buffer.slice(i, i + size);
      buffer = buffer.slice(i + size);
      if (type === 2) { if (body[1]) return drop(); write(packet(0x82, [0, 1, ...text(topic), 0])); }  // conectado: me suscribo
      else if (type === 9) { delay = 1000; setReady(true); }
      else if (type === 3) onData(body.slice(2 + (body[0] << 8 | body[1])));
    }
  }
  const alive = setInterval(() => {
    if (!ws) return;
    if (Date.now() - heard > 25000) drop();
    else if (ready) write(new Uint8Array([0xc0, 0]));
  }, 10000);

  open();
  return {
    get ready() { return ready; },
    publish(data) { if (ready) write(packet(0x30, [...text(topic), ...data])); },
    // al volver a la pestaña: no esperar para recuperar la conexión
    wake() {
      delay = 1000;
      if (!ws) open();
      else if (Date.now() - heard > 12000) { drop(); open(); }
    },
    close() {
      closed = true;
      clearTimeout(retry);
      clearInterval(alive);
      write(new Uint8Array([0xe0, 0]));
      ws?.close();
      ws = null;
      ready = false;
    },
  };
}

export function openRelay(room, { onMessage, onChange }) {
  const me = random(10), seen = new Set();
  let count = 0, closed = false, key = null, links = [];
  const digest = async label => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(`primer-jaque|${label}|${room}`)));
  const started = (async () => {
    key = await crypto.subtle.importKey('raw', await digest('clave'), 'AES-GCM', false, ['encrypt', 'decrypt']);
    const topic = 'primerjaque/' + Array.from((await digest('tema')).slice(0, 16), b => b.toString(16).padStart(2, '0')).join('');
    if (!closed) links = (window.__relayServers || SERVERS).map(entry => server(entry, topic, receive, onChange));
  })();
  let incoming = started, outgoing = started;   // conservan el orden

  function receive(data) {
    incoming = incoming.then(async () => {
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.slice(0, 12) }, key, data.slice(12));
      const { f, n, m } = JSON.parse(dec.decode(plain));
      const id = `${f}:${n}`;
      // lo propio y lo repetido (llega una copia por cada servidor) no interesa
      if (closed || f === me || seen.has(id)) return;
      seen.add(id);
      if (seen.size > 400) seen.delete(seen.values().next().value);
      onMessage(m);
    }).catch(e => console.warn('Mensaje descartado', e));
  }

  return {
    get online() { return links.some(l => l.ready); },
    send(m) {
      const n = ++count;
      outgoing = outgoing.then(async () => {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify({ f: me, n, m }))));
        for (const l of links) l.publish([...iv, ...sealed]);
      }).catch(e => console.warn('No pude enviar', e));
    },
    wake() { links.forEach(l => l.wake()); },
    close() {
      // primero sale lo que quedaba por enviar
      outgoing.then(() => setTimeout(() => { closed = true; links.forEach(l => l.close()); }, 300));
    },
  };
}
