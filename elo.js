// Puntos ELO y ritmos de reloj.
export const FIRST_RATING = 400;
export const FLOOR = 100;

// Probabilidad de puntuar contra un rival según la diferencia de ELO
export const expected = (me, rival) => 1 / (1 + 10 ** ((rival - me) / 400));

// score: 1 ganó, 0.5 tablas, 0 perdió. Las primeras 10 partidas mueven más puntos.
export function change(rating, games, rival, score) {
  const k = games < 10 ? 40 : 24;
  const next = Math.max(FLOOR, rating + Math.round(k * (score - expected(rating, rival))));
  return next - rating;
}

export const signed = n => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '±0');

export const CLOCKS = [
  { id: 'none', label: 'Sin reloj', secs: 0, inc: 0 },
  { id: '1+0', label: '1 min', secs: 60, inc: 0 },
  { id: '3+2', label: '3 min +2 s', secs: 180, inc: 2 },
  { id: '5+0', label: '5 min', secs: 300, inc: 0 },
  { id: '10+0', label: '10 min', secs: 600, inc: 0 },
  { id: '15+10', label: '15 min +10 s', secs: 900, inc: 10 },
];

export function formatClock(ms) {
  const s = Math.max(0, ms) / 1000;
  if (s < 20) return `0:${s.toFixed(1).padStart(4, '0')}`;
  const total = Math.ceil(s);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
