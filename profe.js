// Profe Gambito: el personaje y su conexión con la IA (Claude).
import { Pos, uci, sqName, material } from './engine.js';
import { evaluateMoves } from './coach.js';

/* ---------- El personaje (dibujo propio) ---------- */
const FACES = {
  hola: { brows: 'M33 27q6-4 12 0M55 27q6-4 12 0', mouth: 'M42 57q8 7 16 0', eyes: true },
  feliz: { brows: 'M33 25q6-5 12 0M55 25q6-5 12 0', mouth: 'M40 55q10 16 20 0z', happy: true },
  preocupado: { brows: 'M33 28l12-6M55 22l12 6', mouth: 'M44 61q6-6 12 0', eyes: true },
  pensando: { brows: 'M33 25q6-4 12-1M55 29q6-3 12 0', mouth: 'M45 59h10', eyes: true, up: true },
};

export function profeSvg(mood = 'hola') {
  const f = FACES[mood] || FACES.hola;
  const eyes = f.happy
    ? '<path class="ln" d="M35 38q4-6 8 0M57 38q4-6 8 0"/>'
    : `<g class="eyes"><circle cx="39" cy="${f.up ? 34 : 37}" r="3"/><circle cx="61" cy="${f.up ? 34 : 37}" r="3"/></g>`;
  return `<svg class="profe ${mood}" viewBox="0 0 100 124" aria-hidden="true">
    <path class="body" d="M16 117q0-10 12-12 12-12 13-33h18q1 21 13 33 12 2 12 12z"/>
    <path class="body" d="M30 70q20-8 40 0 3 7-5 8H35q-8-1-5-8z"/>
    <path class="tie" d="M50 80l-12-6v13zM50 80l12-6v13z"/><circle class="tie" cx="50" cy="80" r="3.5"/>
    <circle class="body" cx="50" cy="40" r="31"/>
    ${eyes}
    <circle class="glass" cx="39" cy="37" r="10"/><circle class="glass" cx="61" cy="37" r="10"/><path class="ln" d="M49 36q1-2 2 0M29 36l-8-3M71 36l8-3"/>
    <path class="ln" d="${f.brows}"/>
    <path class="mouth" d="${f.mouth}"/>
    <path class="hair" d="M50 49q-6-4-13 1-4 3-8 0 2 8 11 6 6-1 10-4 4 3 10 4 9 2 11-6-4 3-8 0-7-5-13-1z"/>
  </svg>`;
}

/* ---------- La IA ---------- */
let samplePromise = null;
const getSample = () => (samplePromise ??= window.claude?.use ? window.claude.use('sample') : Promise.resolve(null));

const RULES = `Eres Profe Gambito, un entrenador de ajedrez amable y paciente dentro de una app para principiantes.
Responde en español sencillo, en texto plano (sin markdown, sin listas con símbolos), en máximo 90 palabras, hablando de "tú".
Si la palabra es nueva para un principiante, explícala.
Usa la notación en español: R rey, D dama, T torre, A alfil, C caballo.
Sobre una posición concreta, usa SOLO los datos comprobados por el motor que vienen abajo. No inventes jugadas, amenazas ni ataques que no estén ahí. Si los datos no alcanzan para contestar, dilo.
Sé honesto: si una jugada fue mala, dilo con cariño y explica cómo evitarlo.
Si preguntan algo que no es de ajedrez, di amablemente que solo entrenas ajedrez.`;

export async function askProfe({ question, data = '', history = [], onText, signal }) {
  const sample = await getSample();
  if (!sample) throw { code: 'unavailable' };
  const past = history.slice(-6).map(m => `${m.role === 'user' ? 'Alumno' : 'Profe'}: ${m.text}`).join('\n');
  const prompt = `${RULES}\n\nDATOS:\n${data || '(sin posición en este momento)'}\n\n${past ? `CONVERSACIÓN ANTERIOR:\n${past}\n\n` : ''}PREGUNTA DEL ALUMNO: ${question}`;
  const out = await sample(prompt, { modelTier: 'default', cache: false, signal, onText: ({ text }) => onText?.(text) });
  return out.text;
}

export const errorText = e => ({
  unavailable: 'En esta vista no puedo usar la IA. Abre la app desde Claude con tu cuenta. Las lecciones, los ejercicios y las correcciones siguen funcionando.',
  not_granted: 'Para responderte necesito que permitas usar Claude en esta app.',
  rate_limited: 'Por ahora se alcanzó el límite de uso. Inténtalo más tarde.',
}[e?.code] || 'No pude responder esta vez. Inténtalo de nuevo.');

/* ---------- Datos comprobados de una posición ---------- */
const LETTER = ['', '', 'C', 'A', 'T', 'D', 'R'];
function pieces(pos, side) {
  const out = [];
  for (let t = 6; t >= 1; t--) {
    for (let i = 0; i < 120; i++) if (!(i & 0x88) && pos.b[i] === t * side) out.push(LETTER[t] + sqName(i));
  }
  return out.join(' ');
}

export function facts(fen) {
  const pos = new Pos(fen);
  const side = pos.turn > 0 ? 'blancas' : 'negras';
  const balance = Math.round(material(pos) / 100);
  const lines = [
    `El alumno juega y le toca mover con las ${side}.`,
    `Blancas: ${pieces(pos, 1)} (sin letra = peón).`,
    `Negras: ${pieces(pos, -1)}.`,
    `Material para el alumno: ${balance > 0 ? '+' : ''}${balance} puntos.`,
    pos.inCheck() ? 'El rey del alumno está en jaque.' : 'El alumno no está en jaque.',
  ];
  const list = evaluateMoves(pos);
  const before = material(pos);
  const describe = x => {
    const san = pos.san(x.m);
    if (x.mate) return `${san}: da jaque mate`;
    if (x.mat > 50000) return `${san}: fuerza el jaque mate`;
    if (x.mat < -50000) return `${san}: permite que le den jaque mate`;
    const d = Math.round((x.mat - before) / 100);
    return `${san}: ${d > 0 ? `gana ${d} puntos` : d < 0 ? `pierde ${-d} puntos` : 'no gana ni pierde material'}`;
  };
  if (list.length) lines.push(`Mejores jugadas según el motor (mira pocas jugadas adelante): ${list.slice(0, 3).map(describe).join('; ')}.`);
  if (!pos.inCheck()) {
    // ¿Qué amenaza el rival si el alumno no hace nada?
    const other = new Pos(fen);
    other.turn = -other.turn;
    other.ep = -1;
    const threat = evaluateMoves(other)[0];
    const gain = threat ? Math.round((threat.mat - material(other)) / 100) : 0;
    if (threat?.mate) lines.push(`Amenaza del rival: ${other.san(threat.m)} daría jaque mate.`);
    else if (gain > 0) lines.push(`Amenaza del rival si no se hace nada: ${other.san(threat.m)}, ganando ${gain} puntos.`);
  }
  return lines.join('\n');
}
export { uci };
