// Tableros para elegir y apariencia clara u oscura.
export const THEMES = [
  { id: 'torneo', name: 'Torneo', light: '#ebe9d2', dark: '#5d8767' },
  { id: 'nogal', name: 'Nogal', light: '#e9d2a9', dark: '#9b6a42' },
  { id: 'marmol', name: 'Mármol', light: '#e9e9e4', dark: '#879792' },
  { id: 'mar', name: 'Mar', light: '#dbe7ef', dark: '#557fa6' },
  { id: 'pizarra', name: 'Pizarra', light: '#d8dde4', dark: '#69768a' },
  { id: 'uva', name: 'Uva', light: '#e9e1f1', dark: '#7e66a8' },
];

export function applyLook(settings) {
  const root = document.documentElement;
  const theme = THEMES.find(t => t.id === settings.board) || THEMES[0];
  root.dataset.board = theme.id;
  root.dataset.look = settings.look === 'light' ? 'light' : 'dark';
  root.style.setProperty('--light', theme.light);
  root.style.setProperty('--dark', theme.dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', root.dataset.look === 'light' ? '#eef0f3' : '#131a23');
}

// La ventana de "Tablero": se abre desde arriba en cualquier pantalla
export function setupLook(settings, save) {
  const dialog = document.querySelector('#look');
  applyLook(settings);
  const paint = () => {
    dialog.querySelectorAll('[data-board-id]').forEach(b => b.setAttribute('aria-pressed', b.dataset.boardId === document.documentElement.dataset.board));
    dialog.querySelectorAll('[data-look-id]').forEach(b => b.setAttribute('aria-pressed', b.dataset.lookId === document.documentElement.dataset.look));
  };
  dialog.querySelector('.themes').innerHTML = THEMES.map(t => `<button type="button" data-board-id="${t.id}"><span class="mini" data-board="${t.id}" style="--light:${t.light};--dark:${t.dark}" aria-hidden="true">${'<i></i>'.repeat(16)}</span>${t.name}</button>`).join('');
  dialog.onclick = e => {
    // tocar fuera de la ventana la cierra
    if (e.target === dialog) return dialog.close();
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.boardId) settings.board = b.dataset.boardId;
    else if (b.dataset.lookId) settings.look = b.dataset.lookId;
    else return dialog.close();
    applyLook(settings);
    paint();
    save();
  };
  document.querySelector('#lookbtn').onclick = () => { paint(); dialog.showModal(); };
}
