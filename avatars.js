// Retratos de los rivales (dibujos propios).
const line = 'stroke="#14251c" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"';
const eye = (x, y, r = 2.6) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#14251c"/><circle cx="${x + r / 3}" cy="${y - r / 3}" r="${r / 3}" fill="#fff"/>`;

const ART = {
  nova: ['#2b3a52', `<path d="M32 15V7" ${line}/><circle cx="32" cy="7" r="4" fill="#e2b04e" ${line}/><rect x="6" y="28" width="8" height="16" rx="4" fill="#8fa3c2" ${line}/><rect x="50" y="28" width="8" height="16" rx="4" fill="#8fa3c2" ${line}/>
    <rect x="11" y="15" width="42" height="42" rx="15" fill="#e9eef6" ${line}/><rect x="17" y="24" width="30" height="17" rx="8" fill="#17212f"/>
    <circle cx="25" cy="32" r="3.6" fill="#6fe0d0"/><circle cx="39" cy="32" r="3.6" fill="#6fe0d0"/><rect class="mouth" x="25" y="46" width="14" height="4" rx="2" fill="#17212f"/>`],
  tita: ['#cfe6c4', `<ellipse cx="32" cy="45" rx="24" ry="16" fill="#8a6a35" ${line}/><path d="M16 45l8-9h16l8 9M24 36l-3-5M40 36l3-5" fill="none" ${line}/>
    <circle cx="32" cy="30" r="14" fill="#8fc46a" ${line}/>${eye(26, 27)}${eye(38, 27)}<path d="M26 36q6 4 12 0" fill="none" ${line}/>`],
  pipo: ['#f6d9e2', `<ellipse cx="23" cy="17" rx="6" ry="15" fill="#f4f1ea" transform="rotate(-10 23 17)" ${line}/><ellipse cx="41" cy="17" rx="6" ry="15" fill="#f4f1ea" transform="rotate(14 41 17)" ${line}/>
    <ellipse cx="23" cy="18" rx="2.5" ry="10" fill="#e9a3b5" transform="rotate(-10 23 18)"/><ellipse cx="41" cy="18" rx="2.5" ry="10" fill="#e9a3b5" transform="rotate(14 41 18)"/>
    <circle cx="32" cy="41" r="17" fill="#f4f1ea" ${line}/>${eye(25, 37)}${eye(39, 37)}<path d="M29 44h6l-3 3z" fill="#e9a3b5" ${line}/><path d="M29 50v5h6v-5M32 50v5" fill="#fff" ${line}/>`],
  michi: ['#e2dcf4', `<path d="M13 30L14 8l15 11zM51 30L50 8 35 19z" fill="#8d8f98" ${line}/><circle cx="32" cy="36" r="20" fill="#a7a9b3" ${line}/>
    <ellipse cx="24" cy="33" rx="4.5" ry="5" fill="#d9e56a" ${line}/><ellipse cx="40" cy="33" rx="4.5" ry="5" fill="#d9e56a" ${line}/><path d="M24 30v6M40 30v6" ${line}/>
    <path d="M29 42h6l-3 3zM32 45q-2 5-6 3M32 45q2 5 6 3M22 43L7 41M22 47L9 50M42 43l15-2M42 47l13 3" fill="none" ${line}/>`],
  rufo: ['#d6e8f5', `<path d="M10 32L11 7l17 13zM54 32L53 7 36 20z" fill="#d96b23" ${line}/><path d="M13 14l-1-6 6 4zM51 14l1-6-6 4z" fill="#4a2a14"/>
    <path d="M7 30Q20 14 32 17Q44 14 57 30L32 58z" fill="#e87e2f" ${line}/><path d="M9 32q13 0 23 26Q42 32 55 32L32 58z" fill="#fbf3e6" ${line}/>
    ${eye(23, 32)}${eye(41, 32)}<path d="M18 26l9 3M46 26l-9 3" ${line}/><circle cx="32" cy="55" r="4" fill="#14251c"/>`],
  olga: ['#f7e3b5', `<path d="M13 20L12 6l13 8zM51 20l1-14-13 8z" fill="#7a5636" ${line}/><ellipse cx="32" cy="36" rx="22" ry="23" fill="#8f6842" ${line}/>
    <circle cx="23" cy="30" r="10" fill="#fdf6e3" ${line}/><circle cx="41" cy="30" r="10" fill="#fdf6e3" ${line}/>${eye(23, 30, 4)}${eye(41, 30, 4)}
    <path d="M28 39h8l-4 8z" fill="#e8a317" ${line}/><path d="M22 50l4 3 4-3M34 50l4 3 4-3" fill="none" ${line}/>`],
  bruno: ['#cdd8dd', `<path d="M10 34L13 6l16 15zM54 34L51 6 35 21z" fill="#59636b" ${line}/><path d="M8 30Q18 15 32 17Q46 15 56 30L50 40L53 45L41 48L32 60L23 48L11 45L14 40z" fill="#6f7a83" ${line}/>
    <path d="M22 40q10-12 20 0L32 59z" fill="#dfe3e6" ${line}/><path d="M18 30l10 4-9 2zM46 30l-10 4 9 2z" fill="#f2c230" ${line}/><path d="M27 46h10l-5 5z" fill="#14251c"/>`],
  aguila: ['#f4c9b8', `<path d="M8 64q4-20 24-20t24 20z" fill="#5b3a22" ${line}/><path d="M13 48Q8 12 32 8Q56 10 52 36L46 50L38 45L32 52L25 46L19 51z" fill="#fbfaf4" ${line}/>
    <path d="M30 29h18q10 3 8 18q-4-7-10-7H32z" fill="#efb21e" ${line}/><path d="M33 36h14" fill="none" ${line}/>${eye(27, 27, 3.2)}<path d="M17 20l17 4" ${line}/>`],
};

export function avatar(id) {
  const [bg, art] = ART[id] || ART[id.replace(/\d$/, '')] || ART.tita;
  return `<svg class="avatar-art" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="14" fill="${bg}"/>${art}</svg>`;
}
