// Gambitos y jaques mates: mirar la línea jugada por jugada y después hacerla de memoria.
import { Pos, START, uci } from './engine.js';
import { pieceSvg } from './board.js';
import { GAMBITS, MATES } from './theory.js';

const VIEWS = {
  gambitos: {
    title: 'Gambitos', items: GAMBITS,
    lead: 'Un gambito es regalar un peón al empezar para sacar tus piezas antes y atacar.',
    groups: [['Con blancas', g => g.side === 'w'], ['Con negras', g => g.side === 'b']],
  },
  mates: {
    title: 'Jaques mates', items: MATES,
    lead: 'Los mates que conviene saber, para darlos y para que no te los hagan.',
    groups: [['Desde el principio de la partida', m => m.when === 'inicio'], ['Al final de la partida', m => m.when === 'final']],
  },
};
const wait = ms => new Promise(r => setTimeout(r, ms));
const colorName = side => (side === 'w' ? 'blancas' : 'negras');
const squares = u => [u.slice(0, 2), u.slice(2, 4)];

export function createStudy({ board, card, buttons, show, openStage, setSay, toMove, targetsFrom, current, mark, newToken, stale, data, save, showList, playLine }) {
  const key = (item, variant) => (variant ? `${item.id}-${variant}` : item.id);

  // La lista de una de las dos secciones, como texto para la pantalla de Aprender
  function list(view) {
    const v = VIEWS[view];
    const done = v.items.filter(i => data.study[i.id]).length;
    return `<div><h2>${v.title}</h2><p class="lead">${v.lead}</p></div>
      <div><p class="lead">${done} de ${v.items.length} aprendidos</p><div class="meter"><i style="width:${done / v.items.length * 100}%"></i></div></div>
      ${v.groups.map(([title, test]) => `<div class="group"><h3>${title}</h3><ol class="path">${v.items.filter(test).map((item, i) => `<li><button type="button" data-study="${item.id}"><span class="n">${i + 1}</span>${pieceSvg(item.icon)}<span><strong>${item.name}</strong><small>${item.sub}</small></span><span class="tick">${data.study[item.id] ? '✓' : ''}</span></button></li>`).join('')}</ol></div>`).join('')}`;
  }
  const bind = root => root.querySelectorAll('[data-study]').forEach(b => (b.onclick = () => open(b.dataset.study)));

  function open(id, variant) {
    const view = GAMBITS.some(g => g.id === id) ? 'gambitos' : 'mates';
    const items = VIEWS[view].items;
    const item = items.find(i => i.id === id);
    const line = variant ? item[variant] : item;
    const flipped = line.side === 'b';
    const start = line.fen || START;
    const n = line.moves.length;
    let t = 0;

    const replayTo = k => {
      const pos = new Pos(start);
      for (let i = 0; i < k; i++) pos.make(pos.find(line.moves[i][0]));
      return pos;
    };
    const names = (() => {
      const pos = new Pos(start);
      return line.moves.map(([u]) => { const m = pos.find(u), san = pos.san(m); pos.make(m); return san; });
    })();
    const numbered = i => `${Math.floor(i / 2) + 1}${i % 2 ? '…' : '.'} ${names[i]}`;
    const lastOf = k => (k ? squares(line.moves[k - 1][0]) : null);

    Object.assign(current, { tab: 'aprender', lesson: null, puzzle: null });
    mark('aprender');
    openStage(line.name, line.intro, [VIEWS[view].title, showList]);
    document.querySelector('#head .say').classList.add('study'); // alto fijo: el tablero no salta

    // Los otros caminos desde esta pantalla
    const extras = () => [
      ...(item.defense && !variant ? [['Cómo defenderte', () => open(id, 'defense')]] : []),
      ...(variant ? [['Ver cómo se hace', () => open(id)]] : []),
      ...(item.from ? [['Jugar una partida así', () => playLine(item.moves.slice(0, item.from).map(m => m[0]), item.side === 'w' ? 1 : -1, item.name)]] : []),
    ];

    // Mirar: k jugadas hechas
    function watch(k, animate = false) {
      t = newToken();
      // la explicación va sobre el tablero, para leerla sin bajar
      setSay(k ? `${numbered(k - 1)}  ${line.moves[k - 1][1]}` : line.intro);
      board.set({ pos: replayTo(k), flipped, last: lastOf(k), arrows: k ? line.moves[k - 1][2] : [], animate });
      const sheet = document.createElement('div');
      sheet.className = 'moves';
      sheet.setAttribute('aria-label', 'Jugadas');
      names.forEach((san, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = i % 2 ? san : `${i / 2 + 1}. ${san}`;
        if (i === k - 1) b.setAttribute('aria-current', 'step');
        b.onclick = () => watch(i + 1);
        sheet.appendChild(b);
      });
      show(
        buttons([['‹ Atrás', () => watch(k - 1), false, k === 0],
          k < n ? ['Siguiente ›', () => watch(k + 1, true), true] : ['Volver al inicio', () => watch(0)],
          ['Practicar', practice, k === n]]),
        extras().length ? buttons(extras()) : null,
        k === n && line.tip ? card('great', 'Para recordar', line.tip) : null,
        sheet);
    }

    // Practicar: tú haces tus jugadas y la app responde
    function practice() {
      const token = (t = newToken());
      const mine = i => (i % 2 === 0) === (line.side === 'w');
      const pos = new Pos(start);
      let i = 0, locked = true, last = null, arrows = [];
      setSay(`Ahora tú, con ${colorName(line.side)}. Haz las jugadas de memoria.`);

      const draw = (extra = {}) => board.set({ pos, flipped, last, arrows, ...extra,
        targets: from => (locked ? [] : targetsFrom(pos)(from)),
        onMove: playerMove });
      const help = () => buttons([
        ['Ver la jugada', () => {
          arrows = [squares(line.moves[i][0])];
          draw();
          show(help(), card('note', numbered(i), line.moves[i][1]));
        }],
        ['Volver a mirar', () => watch(0)],
      ]);
      const make = (u, animate) => {
        pos.make(pos.find(u));
        last = squares(u);
        arrows = [];
        i++;
        draw({ animate });
      };

      function done() {
        data.study[key(item, variant)] = true;
        save();
        const next = items[items.indexOf(item) + 1];
        const nodes = [
          ...(next ? [[`Siguiente: ${next.name}`, () => open(next.id), true]] : [['Ver todos', showList, true]]),
          ['Repetir', practice], ...extras(),
        ];
        setSay('Te salió completo.');
        show(card('great', '¡Te lo sabes!', line.tip || line.moves[n - 1][1]), buttons(nodes));
      }

      async function turn() {
        if (i >= n) return done();
        const said = i ? [numbered(i - 1), line.moves[i - 1][1]] : ['', 'Empiezas tú.'];
        if (mine(i)) {
          locked = false;
          draw();
          return show(help(), card('note', ...said));
        }
        locked = true;
        draw();
        show(card('note', said[0], i ? said[1] : 'Mira la primera jugada del rival.'));
        await wait(i ? 1100 : 700);
        if (stale(token) || t !== token) return;
        make(line.moves[i][0], true);
        turn();
      }

      async function playerMove(from, to, dragged) {
        if (locked) return;
        locked = true;
        const m = await toMove(pos, from, to);
        if (stale(token)) return;
        const u = uci(m), [want, , , also] = line.moves[i];
        pos.make(m);
        const mated = pos.status() === 'mate';
        pos.unmake();
        if (u === want || mated) {
          make(u, !dragged);
          if (mated) i = n; // cualquier mate vale
          return turn();
        }
        const played = pos.san(m);
        pos.make(m);
        draw({ last: [from, to], animate: !dragged });
        show(help(), card('bad', 'Esa no es', also?.includes(u) ? `${played} también sirve, pero aquí practicamos otra.` : 'En esta línea se juega otra. Si no te acuerdas, toca «Ver la jugada».'));
        await wait(900);
        if (stale(token) || t !== token) return;
        pos.unmake();
        locked = false;
        draw();
      }
      turn();
    }

    watch(0);
  }

  return { list, bind, open };
}
