// Nova, la rival que habla: comenta la partida según lo que pasa en el tablero.
// No es una IA que conversa: son frases preparadas que responden a lo que ve el motor.
import { speak, speaking, hush } from './voice.js';

const PIECE = ['', 'peón', 'caballo', 'alfil', 'torre', 'dama', 'rey'];
const WORD = { C: 'caballo', A: 'alfil', T: 'torre', D: 'dama', R: 'rey' };

// "Cxe4+" se escribe así, pero se dice "caballo come en e4, jaque"
export const spoken = text => text
  .replace(/O-O-O/g, 'enroque largo').replace(/O-O/g, 'enroque corto')
  .replace(/(^|[^\p{L}])([CATDR])([a-h]?[1-8]?)(x?)([a-h][1-8])([+#]?)/gu,
    (_, pre, p, from, x, to, c) => `${pre}${WORD[p]}${x ? ' come en' : ' a'} ${to}${c === '#' ? ', jaque mate' : c ? ', jaque' : ''}`)
  .replace(/(^|[^\p{L}])([a-h])x([a-h][1-8])(=[CATD])?[+#]?/gu, (_, pre, f, to) => `${pre}peón ${f} come en ${to}`)
  .replace(/[«»]/g, '');

const OPENINGS = {
  'e4 e5 Cf3 Cc6 Ab5': 'La apertura española. Una de las más jugadas de la historia.',
  'e4 e5 Cf3 Cc6 Ac4': 'La italiana. Ese alfil apunta a f7, el punto débil de las negras.',
  'e4 e5 Cf3 Cc6 d4': 'La escocesa. El centro se abre al tiro.',
  'e4 e5 f4': 'Gambito de rey. ¡Qué valiente!',
  'e4 e5 Dh5': 'La dama salió tempranito. Ojo con f7.',
  'e4 c5': 'Defensa siciliana. Esto se va a poner peleado.',
  'e4 e6': 'Defensa francesa. Firme, cuesta romperla.',
  'e4 c6': 'Defensa Caro Kann. Muy sólida.',
  'e4 d5': 'Defensa escandinava. Directo al centro.',
  'd4 d5 c4': 'Gambito de dama. Se ofrece un peón para mandar en el centro.',
  'd4 Cf6 c4 g6': 'India de rey. Ese alfil va a la diagonal larga.',
  'd4 d5 Af4': 'El sistema Londres. Ordenado y tranquilo.',
};

const LINES = {
  start: {
    1: ['Hola, soy Nova. Juguemos tranquilos, yo te voy comentando.', '¡Buena! Soy Nova. Mueve cuando quieras.'],
    2: ['Soy Nova. Voy a jugar en serio, así que atento.', 'Hola, soy Nova. A ver qué traes hoy.'],
    3: ['Nova en modo brígido. No voy a regalar nada.', 'Modo brígido activado. Piensa cada jugada.'],
  },
  again: ['Sigamos donde quedamos.', 'Ya, volviste. Sigamos.'],
  bad: ['Uy, ojo.', 'Epa.', 'Mmm, eso me conviene.', 'Ay, cuidado.'],
  miss: ['Me salvé.', 'Uf, la dejaste pasar.', 'Tenías algo mejor.'],
  capture: ['¡Buena! Esa me dolió.', 'Bien visto.', 'Oye, esa pieza era mía.'],
  castle: ['Bien enrocado. Tu rey quedó guardado.', 'Enroque. Así se cuida al rey.'],
  develop: ['Bien, sacando piezas.', 'Buena, a pelear el centro.'],
  quiet: ['Mmm, interesante.', 'Ya veo tu idea.', 'Sólido. Me haces pensar.', 'Ajá. A ver qué hago.', 'Vas bien, sigue así.'],
  check: ['¡Jaque!', 'Jaque. ¿Para dónde vas?', 'Jaque, cuida a tu rey.'],
  gaveCheck: ['¡Me diste jaque!', 'Uy, a mi rey no.', 'Jaque a mí. Ya vas a ver.'],
  idle: ['Sin apuro, piénsalo bien.', 'Antes de mover, mira si algo queda sin defensa.', 'Revisa los jaques y las capturas.', 'Aquí te espero.'],
  lowClock: ['¡Ojo con el reloj!', 'Te queda poco tiempo.'],
  takeback: ['Ya, borramos esa. Prueba otra.', 'Deshecho. Ahora piénsalo de nuevo.'],
  lose: ['¡Me ganaste! Jugaste muy bien.', 'Bien hecho, esa fue tuya.'],
  win: ['Gané esta. La próxima es tuya si cuidas tus piezas.', 'Jaque y listo. ¿Revisamos la partida?'],
  draw: ['Tablas. Estuvo pareja.', 'Empate. ¿Otra?'],
};

export function createNova({ level, muted, onText, onTalk }) {
  let quiet = 0, last = '', pending = 0;
  const pick = key => {
    const list = Array.isArray(LINES[key]) ? LINES[key] : LINES[key][level];
    const options = list.length > 1 ? list.filter(x => x !== last) : list;
    return (last = options[Math.floor(Math.random() * options.length)]);
  };
  // Muestra la frase y, si la voz está activada, la dice
  function say(text, urgent = false) {
    const id = ++pending;
    const show = () => onText(text);
    if (muted()) return show();
    if (urgent || !speaking()) show();
    speak(spoken(text), { urgent, onStart: () => { show(); onTalk(true); }, onEnd: () => { if (id === pending) onTalk(false); } });
  }
  return {
    say,
    hush,
    start: moves => say(pick(moves ? 'again' : 'start'), true),
    opening(sans) {
      const line = OPENINGS[sans.join(' ')];
      if (line) say(line);
      return !!line;
    },
    // Sobre la jugada de la persona, con lo que dijo el entrenador
    judge(r, { check, opened }) {
      if (r.kind === 'bad') return say(`${pick('bad')} ${r.title.replace(/[¡!]/g, '')}.`);
      if (r.kind === 'miss') return say(`${pick('miss')} ${r.title}.`);
      if (check) return say(pick('gaveCheck'));
      if (opened) return;
      if (r.kind === 'great') return say(pick(r.title === '¡Enrocaste!' ? 'castle' : 'capture'));
      if (r.title === 'Ojo con la dama') return say('Ojo, sacaste la dama muy temprano.');
      // las jugadas normales no se comentan todas, para no cansar
      if (++quiet % 3 === 0) say(pick(r.title === 'Buen desarrollo' ? 'develop' : 'quiet'));
    },
    // Sobre su propia jugada
    moved({ type, cap, castle, promo, check, opened }) {
      if (promo) return say('¡Coroné! Tengo una dama nueva.');
      if (cap) return say(`Me llevo tu ${PIECE[cap]}.${check ? ' ¡Y jaque!' : ''}`);
      if (check) return say(pick('check'));
      if (castle) return say('Me enroco. Mi rey se va a guardar.');
      if (!opened && type > 1 && type < 6 && Math.random() < 0.15) say(`Muevo mi ${PIECE[type]}.`);
    },
    idle: () => say(pick('idle')),
    lowClock: () => say(pick('lowClock'), true),
    takeback: () => say(pick('takeback'), true),
    end: result => say(pick(result), true),
  };
}
