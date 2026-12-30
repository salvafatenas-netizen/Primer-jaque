// Tablero tocable: tocar y tocar, arrastrar, o teclado (flechas y Enter).
import { sq, sqName } from './engine.js';

const PIECE = t => (t > 0 ? 'w' : 'b') + 'pnbrqk'[Math.abs(t) - 1];
const NAMES = ['', 'peón', 'caballo', 'alfil', 'torre', 'dama', 'rey'];
export const pieceSvg = id => `<svg class="pc" viewBox="0 0 40 40" aria-hidden="true"><use href="#${id}"/></svg>`;

// Copias en rojo de los dos reyes, para el jaque
function redKings() {
  if (document.getElementById('rwk')) return;
  const colors = { wk: { '#FFFFFF': '#ff4a3a', '#000000': '#5c0a04' }, bk: { '#000000': '#a5140b', '#FFFFFF': '#ffffff' } };
  for (const [id, map] of Object.entries(colors)) {
    const copy = document.getElementById(id).cloneNode(true);
    copy.id = 'r' + id;
    for (const el of [copy, ...copy.querySelectorAll('*')]) {
      for (const attr of ['fill', 'stroke']) if (map[el.getAttribute(attr)]) el.setAttribute(attr, map[el.getAttribute(attr)]);
    }
    document.querySelector('.sprite defs').appendChild(copy);
  }
}

export function createBoard(root) {
  redKings();
  root.innerHTML = '<div class="squares" role="group" aria-label="Tablero"></div><svg class="arrows" viewBox="0 0 80 80" aria-hidden="true"></svg><div class="banner" role="status" hidden>¡Jaque mate!</div>';
  const [grid, svg, banner] = root.children;
  let lastMate = '';
  let view = {}, selected = null, targets = [], cells = {}, dragFrom = null, focusSq = 'e2', flipped = null;

  function build(flip) {
    flipped = flip;
    grid.innerHTML = '';
    cells = {};
    for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
      const f = flip ? 7 - col : col, r = flip ? row : 7 - row;
      const name = 'abcdefgh'[f] + (r + 1);
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.sq = name;
      b.dataset.row = row; b.dataset.col = col;
      b.className = 'sq ' + ((f + r) % 2 ? 'light' : 'dark');
      b.innerHTML = `<span class="slot"></span>${col === 0 ? `<i class="rank">${r + 1}</i>` : ''}${row === 7 ? `<i class="file">${'abcdefgh'[f]}</i>` : ''}`;
      grid.appendChild(b);
      cells[name] = b;
    }
  }

  const xy = name => {
    const f = name.charCodeAt(0) - 97, r = +name[1] - 1;
    return [(flipped ? 7 - f : f) * 10 + 5, (flipped ? r : 7 - r) * 10 + 5];
  };

  function paint() {
    const pos = view.pos;
    const inCheck = !!pos && pos.inCheck();
    const kingSq = inCheck ? sqName(pos.turn > 0 ? pos.wk : pos.bk) : null;
    const mate = inCheck && !pos.moves().length;
    const mateKey = mate ? pos.key() : '';
    const fresh = mate && mateKey !== lastMate;
    lastMate = mateKey;
    banner.hidden = !mate;
    if (mate) banner.classList.toggle('low', xy(kingSq)[1] < 40);
    for (const [name, el] of Object.entries(cells)) {
      const p = view.pos ? view.pos.b[sq(name)] : 0;
      const slot = el.firstChild;
      const star = view.stars?.includes(name);
      let piece = p ? pieceSvg((name === kingSq ? 'r' : '') + PIECE(p)) : '';
      if (mate && name === kingSq) piece = piece.replace('class="pc"', `class="pc fallen${xy(name)[0] > 40 ? ' left' : ''}"`);
      const html = p ? piece : star ? '<svg class="star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l2.9 6.3 6.9.7-5.2 4.6 1.5 6.8L12 17l-6.1 3.4 1.5-6.8L2.200 9l6.900-.7z"/></svg>' : '';
      if (slot.dataset.h !== html) { slot.innerHTML = html; slot.dataset.h = html; }
      if (fresh && name === kingSq) {
        const king = slot.firstElementChild;
        king.classList.remove('anim');
        king.getBoundingClientRect();
        king.classList.add('anim');
        banner.classList.remove('anim');
        banner.getBoundingClientRect();
        banner.classList.add('anim');
      }
      const want = view.badge?.sq === name ? view.badge : null;
      let dot = el.querySelector('.badge');
      if (want) {
        if (!dot) dot = el.appendChild(document.createElement('b'));
        dot.className = `badge k-${want.kind}`;
        dot.textContent = want.mark;
      } else dot?.remove();
      el.classList.toggle('sel', name === selected);
      el.classList.toggle('target', targets.includes(name) || !!view.dots?.includes(name));
      el.classList.toggle('capture', (targets.includes(name) || !!view.dots?.includes(name)) && !!p);
      el.classList.toggle('mark', !!view.marks?.includes(name));
      el.classList.toggle('last', !!view.last?.includes(name));
      el.classList.toggle('check', kingSq === name);
      el.tabIndex = name === focusSq ? 0 : -1;
      el.setAttribute('aria-label', name + (p ? `, ${NAMES[Math.abs(p)]} ${p > 0 ? 'blanco' : 'negro'}` : star ? ', estrella' : '') + (targets.includes(name) ? ', jugada posible' : ''));
    }
    svg.innerHTML = (view.arrows || []).map(([a, b, kind = 'idea']) => {
      const [x1, y1] = xy(a), [x2, y2] = xy(b);
      const len = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / len, uy = (y2 - y1) / len;
      const ex = x2 - ux * 4.2, ey = y2 - uy * 4.2;
      return `<g class="ar ${kind}"><line x1="${x1 + ux * 3}" y1="${y1 + uy * 3}" x2="${ex}" y2="${ey}"/><polygon points="${x2 - ux * 0.6},${y2 - uy * 0.6} ${ex - uy * 2.6},${ey + ux * 2.6} ${ex + uy * 2.6},${ey - ux * 2.6}"/></g>`;
    }).join('');
  }

  function choose(name) {
    selected = name;
    targets = name && view.targets ? view.targets(name) : [];
    if (!targets.length) selected = null;
    paint();
  }

  function press(name) {
    focusSq = name;
    if (selected && targets.includes(name)) { const from = selected; choose(null); view.onMove(from, name); return; }
    if (name === selected) { choose(null); return; }
    choose(name);
    if (!selected) view.onTap?.(name);
    else dragFrom = name;
  }

  grid.addEventListener('pointerdown', e => {
    const b = e.target.closest('.sq');
    if (!b || e.button > 0) return;
    dragFrom = null;
    press(b.dataset.sq);
  });
  grid.addEventListener('pointerup', e => {
    const b = document.elementFromPoint(e.clientX, e.clientY)?.closest('.sq');
    if (dragFrom && b && selected === dragFrom && targets.includes(b.dataset.sq)) {
      const from = dragFrom;
      choose(null);
      view.onMove(from, b.dataset.sq, true);
    }
    dragFrom = null;
  });
  grid.addEventListener('click', e => {
    const b = e.target.closest('.sq');
    if (b && e.detail === 0) press(b.dataset.sq);
  });
  grid.addEventListener('keydown', e => {
    const d = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
    const b = e.target.closest('.sq');
    if (!d || !b) return;
    e.preventDefault();
    const next = grid.children[Math.min(7, Math.max(0, +b.dataset.row + d[0])) * 8 + Math.min(7, Math.max(0, +b.dataset.col + d[1]))];
    focusSq = next.dataset.sq;
    paint();
    next.focus();
  });

  return {
    set(next) {
      if (flipped !== !!next.flipped) build(!!next.flipped);
      view = next;
      selected = null;
      targets = [];
      paint();
      if (next.animate && next.last) {
        const [from, to] = next.last;
        const piece = cells[to]?.querySelector('.pc');
        if (piece && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          const a = cells[from].getBoundingClientRect(), b = cells[to].getBoundingClientRect();
          piece.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: 'none' }], { duration: 220, easing: 'ease-out' });
        }
      }
    },
  };
}
export { sqName };
