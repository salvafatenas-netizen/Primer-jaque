// La voz: usa la que ya trae el celular o el computador.
const synth = window.speechSynthesis;
export const canSpeak = !!synth && !!window.SpeechSynthesisUtterance;
let voice = null, unlocked = false, current = null;

function choose() {
  const order = ['es-cl', 'es-us', 'es-419', 'es-mx', 'es-ar', 'es-co', 'es-es'];
  const rank = v => { const i = order.indexOf(v.lang.toLowerCase().replace('_', '-')); return i < 0 ? order.length : i; };
  voice = synth.getVoices().filter(v => /^es/i.test(v.lang)).sort((a, b) => rank(a) - rank(b))[0] || null;
}
if (canSpeak) {
  choose();
  synth.addEventListener?.('voiceschanged', choose);
  // El iPhone solo deja hablar después de un toque en la pantalla
  addEventListener('pointerdown', () => {
    if (unlocked) return;
    unlocked = true;
    if (!synth.speaking) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); }
  }, { capture: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) synth.cancel(); });
}

// urgent: corta lo que se esté diciendo. Si no, espera su turno y solo hay una frase en espera.
export function speak(text, { urgent = false, onStart, onEnd } = {}) {
  if (!canSpeak) return false;
  if (urgent) synth.cancel();
  else if (synth.pending) return false;
  const u = new SpeechSynthesisUtterance(text);
  if (voice) u.voice = voice;
  u.lang = voice?.lang || 'es-ES';
  u.rate = 1.05;
  u.pitch = 1.1;
  u.onstart = () => { current = u; onStart?.(); };
  u.onend = u.onerror = () => { if (current === u) current = null; onEnd?.(); };
  synth.speak(u);
  return true;
}
export function hush() { if (canSpeak) synth.cancel(); }
export const speaking = () => canSpeak && synth.speaking && !!current;
