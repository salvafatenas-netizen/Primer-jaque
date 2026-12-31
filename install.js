// Primer Jaque como app: se instala desde el navegador y abre aunque no haya internet.
const NO = 'primer-jaque-sin-aviso';

export function setupInstall() {
  if (window.claude?.use) return; // dentro de Claude no se puede instalar
  navigator.serviceWorker?.register('sw.js').catch(() => {});
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone === true) return; // ya es app

  const $ = s => document.querySelector(s);
  const card = $('#install'), inMenu = $('#install-menu'), steps = $('#steps');
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const phone = ios || /Android/.test(ua);
  let offer = null, dismissed = false; // offer: el aviso de instalación que entrega Chrome
  try { dismissed = !!localStorage.getItem(NO); } catch { /* sin almacenamiento */ }
  const show = () => { inMenu.hidden = false; card.hidden = dismissed; };
  const remove = () => { offer = null; inMenu.hidden = true; card.hidden = true; };

  addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e; show(); });
  addEventListener('appinstalled', remove);
  if (phone) show();

  const install = async () => {
    if (offer) {
      const e = offer;
      offer = null;
      e.prompt();
      const choice = await e.userChoice.catch(() => null);
      if (choice?.outcome === 'accepted') remove();
      return;
    }
    const list = ios ? [
      'Abre esta página en Safari.',
      'Toca Compartir, el cuadrado con una flecha hacia arriba. Si no lo ves, está dentro del botón ⋯.',
      'Elige «Agregar a inicio». Puede que tengas que bajar en la lista.',
      'Deja activado «Abrir como app web», si aparece, y toca «Agregar».',
    ] : [
      'Abre esta página en Chrome.',
      'Toca los tres puntos ⋮, arriba a la derecha.',
      'Elige «Instalar app» o «Agregar a la pantalla principal».',
    ];
    steps.querySelector('ol').innerHTML = list.map(t => `<li>${t}</li>`).join('');
    steps.showModal();
  };
  $('#install-go').onclick = install;
  inMenu.onclick = install;
  $('#install-no').onclick = () => {
    dismissed = true;
    card.hidden = true;
    try { localStorage.setItem(NO, '1'); } catch { /* sin almacenamiento */ }
  };
}
