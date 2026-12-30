// Lecciones y ejercicios. Para agregar uno, copia un bloque y cambia la posición (FEN).
import { START } from './engine.js';
import { EXTRA } from './extra.js';

const EMPTY = '8/8/8/8/8/8/8/8 w - - 0 1';
const info = (text, fen, extra = {}) => ({ t: 'info', text, fen, ...extra });
const tap = (text, square, ok) => ({ t: 'tap', text, fen: EMPTY, square, ok });
const stars = (text, fen, list) => ({ t: 'stars', text, fen, stars: list });
const move = (text, fen, accept, ok, no, extra = {}) => ({ t: 'move', text, fen, accept, ok, no, ...extra });

export const LESSONS = [
  { id: 'tablero', title: 'El tablero', icon: 'wr', sub: 'Columnas, filas y cómo se llama cada casilla', steps: [
    info('El ajedrez se juega en 64 casillas. Las columnas van de la a a la h y las filas del 1 al 8. La casilla de abajo a tu derecha siempre es clara.', EMPTY, { marks: ['h1'] }),
    info('Cada casilla tiene nombre: primero la letra de la columna y después el número de la fila. La marcada es e4.', EMPTY, { marks: ['e4'] }),
    tap('Toca la casilla c3.', 'c3', 'Exacto, columna c, fila 3.'),
    tap('Ahora toca la casilla f6.', 'f6', 'Muy bien.'),
    info('Así empieza una partida. Las blancas mueven primero. La dama va en una casilla de su color: la blanca en d1 y la negra en d8.', START, { marks: ['d1', 'd8'] }),
  ] },
  { id: 'torre', title: 'La torre', icon: 'wr', sub: 'Líneas rectas', steps: [
    info('La torre se mueve en línea recta, hacia adelante, atrás o a los lados, las casillas que quiera. No puede saltar piezas.', '8/8/8/8/3R4/8/8/8 w - - 0 1', { dots: 'd4' }),
    stars('Recoge las estrellas con la torre. Tócala y después toca a dónde va.', '8/8/8/8/8/8/8/R7 w - - 0 1', ['a5', 'e5', 'e2']),
    stars('Ahora hay un peón estorbando. Busca otro camino.', '8/8/8/8/8/2P5/8/2R5 w - - 0 1', ['c6', 'h6']),
  ] },
  { id: 'alfil', title: 'El alfil', icon: 'wb', sub: 'Diagonales', steps: [
    info('El alfil se mueve en diagonal, las casillas que quiera. Siempre se queda en casillas del mismo color.', '8/8/8/8/3B4/8/8/8 w - - 0 1', { dots: 'd4' }),
    stars('Recoge las estrellas con el alfil.', '8/8/8/8/8/8/8/2B5 w - - 0 1', ['f4', 'd6', 'a3']),
  ] },
  { id: 'dama', title: 'La dama', icon: 'wq', sub: 'La pieza más poderosa', steps: [
    info('La dama combina torre y alfil: se mueve recto o en diagonal, las casillas que quiera.', '8/8/8/8/3Q4/8/8/8 w - - 0 1', { dots: 'd4' }),
    stars('Recoge las estrellas con la dama. Trata de usar pocas jugadas.', '8/8/8/8/8/8/8/3Q4 w - - 0 1', ['d7', 'a4', 'h4', 'h8']),
  ] },
  { id: 'rey', title: 'El rey', icon: 'wk', sub: 'Un paso a la vez', steps: [
    info('El rey avanza una sola casilla en cualquier dirección. Es la pieza más importante: si queda atrapado, pierdes la partida.', '8/8/8/8/3K4/8/8/8 w - - 0 1', { dots: 'd4' }),
    stars('Camina con el rey hasta cada estrella.', '8/8/8/8/8/8/8/4K3 w - - 0 1', ['e2', 'd3', 'e4']),
  ] },
  { id: 'caballo', title: 'El caballo', icon: 'wn', sub: 'Salta en L', steps: [
    info('El caballo salta en forma de L: dos casillas en una dirección y una hacia el lado. Es la única pieza que puede saltar sobre otras.', '8/8/8/8/3N4/8/8/8 w - - 0 1', { dots: 'd4' }),
    stars('Recoge las estrellas saltando con el caballo.', '8/8/8/8/8/8/8/1N6 w - - 0 1', ['c3', 'e4', 'f6']),
    move('Al comenzar, el caballo está encerrado, pero puede saltar. Saca uno.', START, ['g1f3', 'g1h3', 'b1c3', 'b1a3'], 'Saltó por encima de los peones. Hacia el centro (f3 o c3) queda mejor.', 'Prueba con uno de los caballos.'),
  ] },
  { id: 'peon', title: 'El peón', icon: 'wp', sub: 'Avanza recto y captura en diagonal', steps: [
    info('El peón avanza una casilla hacia adelante y nunca retrocede. Solo en su primera jugada puede avanzar dos.', '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', { arrows: [['e2', 'e4']] }),
    move('Avanza tu peón dos casillas.', '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', ['e2e4'], 'Eso es.', 'Toca el peón y avánzalo dos casillas, hasta e4.'),
    move('El peón captura distinto de como avanza: una casilla en diagonal. Captura el caballo.', '4k3/8/8/3n4/4P3/8/8/4K3 w - - 0 1', ['e4d5'], 'Capturado. Un peón por un caballo es un gran negocio.', 'El caballo está en diagonal a tu peón.'),
    info('Si hay una pieza justo delante, el peón queda bloqueado. Estos dos no pueden moverse.', '4k3/8/8/4p3/4P3/8/8/4K3 w - - 0 1', { marks: ['e4', 'e5'] }),
  ] },
  { id: 'valor', title: 'Cuánto vale cada pieza', icon: 'wq', sub: 'Qué conviene capturar', steps: [
    info('Las piezas no valen lo mismo: peón 1, caballo 3, alfil 3, torre 5 y dama 9. El rey no tiene precio. Sirve para saber si un cambio conviene.', START),
    move('Tu alfil puede capturar dos piezas. Elige la que vale más.', '6k1/8/8/1r3n2/8/3B4/8/4K3 w - - 0 1', ['d3b5'], 'La torre vale 5 y el caballo 3.', 'Cuenta: ¿vale más la torre o el caballo?'),
    move('Ojo con esta. Una pieza está defendida y la otra no. ¿Cuál conviene capturar con la dama?', '7k/8/2p5/1r6/6b1/8/4Q3/6K1 w - - 0 1', ['e2g4'], 'Bien visto. Si capturabas la torre, el peón se comía tu dama.', 'Mira si alguien puede recapturar después.'),
  ] },
  { id: 'jaque', title: 'Jaque', icon: 'bk', sub: 'Atacar al rey y salvar al tuyo', steps: [
    info('Jaque es cuando el rey está atacado. Hay que resolverlo en esa misma jugada: mover el rey, tapar el ataque o capturar a la pieza que ataca.', '4r1k1/8/8/8/8/8/8/4K3 w - - 0 1', { arrows: [['e8', 'e1']] }),
    move('Dale jaque al rey negro con tu torre.', '4k3/8/8/8/8/8/8/R5K1 w - - 0 1', 'check', 'Jaque. El rey negro tiene que responder.', 'Pon la torre en la misma fila o columna que el rey.'),
    move('Ahora el jaque es para ti. Mueve tu rey a una casilla segura.', '4r1k1/8/8/8/8/8/8/4K3 w - - 0 1', 'any', 'Tu rey salió de la línea de la torre.', ''),
    move('Esta vez tapa el jaque con tu alfil.', '4r1k1/8/8/8/8/8/3B4/4K3 w - - 0 1', ['d2e3'], 'El alfil se puso en el camino.', 'Eso también sale del jaque, pero ahora practica tapando con el alfil.'),
    move('Ahora captura a la pieza que te da jaque.', '4r1k1/8/8/8/Q7/8/8/4K3 w - - 0 1', ['a4e8'], 'Se acabó la amenaza.', 'Tu dama puede llegar hasta la torre en diagonal.'),
  ] },
  { id: 'mate', title: 'Jaque mate', icon: 'bk', sub: 'Cómo se gana', steps: [
    info('Jaque mate es un jaque sin salida: el rey no puede moverse, nadie puede tapar y nadie puede capturar al atacante. Ahí termina la partida.', '3R2k1/5ppp/8/8/8/8/8/6K1 b - - 0 1', { arrows: [['d8', 'g8']] }),
    move('Da jaque mate en una jugada.', '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'mate', 'Jaque mate. Sus propios peones lo encerraron.', 'El rey está atrapado detrás de sus peones. Atácalo por la última fila.'),
    move('Otro: usa la dama con ayuda de tu rey.', '7k/8/5K2/8/8/8/6Q1/8 w - - 0 1', 'mate', 'Jaque mate. Tu rey protege a la dama.', 'Pon la dama pegada al rey negro, donde tu rey la proteja.'),
  ] },
  { id: 'ahogado', title: 'Rey ahogado', icon: 'bk', sub: 'Cuando nadie gana', steps: [
    info('Si le toca al rival, no está en jaque y no tiene ninguna jugada, es rey ahogado. La partida queda en tablas, o sea, empatada.', '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'),
    move('Vas ganando. Da jaque mate sin ahogar al rey.', '7k/8/6K1/8/8/8/8/5Q2 w - - 0 1', 'mate', 'Mate. El rey está en jaque, así que no es ahogado.', 'Necesitas dar jaque y que no tenga salida. Si no hay jaque, cuidado con ahogarlo.'),
  ] },
  { id: 'enroque', title: 'El enroque', icon: 'wk', sub: 'Protege a tu rey', steps: [
    info('En el enroque mueves el rey dos casillas hacia una torre y la torre pasa al otro lado. Se puede si ninguno se ha movido, no hay piezas en medio y el rey no está en jaque ni pasa por una casilla atacada.', 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1'),
    move('Enroque corto: mueve tu rey dos casillas a la derecha.', 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1', ['e1g1'], 'La torre saltó sola al otro lado.', 'El rey va de e1 a g1.'),
    move('Enroque largo: mueve tu rey dos casillas a la izquierda.', 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1', ['e1c1'], 'Enroque largo hecho.', 'El rey va de e1 a c1.'),
  ] },
  { id: 'coronar', title: 'Coronar un peón', icon: 'wq', sub: 'El premio por llegar al final', steps: [
    move('Cuando un peón llega a la última fila se convierte en dama, torre, alfil o caballo. Corona tu peón.', '8/4P3/8/8/8/2k5/8/4K3 w - - 0 1', ['e7e8q', 'e7e8r', 'e7e8b', 'e7e8n'], 'Coronado. Casi siempre conviene pedir dama.', 'Lleva el peón a e8.'),
  ] },
  { id: 'alpaso', title: 'Captura al paso', icon: 'wp', sub: 'La regla que casi nadie conoce', steps: [
    info('Si un peón rival avanza dos casillas y queda al lado del tuyo, puedes capturarlo como si hubiera avanzado solo una. Vale únicamente en la jugada siguiente.', '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2', { arrows: [['d7', 'd5']] }),
    move('El peón negro acaba de avanzar dos. Captúralo al paso.', '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2', ['e5d6'], 'Capturaste al paso.', 'Mueve tu peón en diagonal hacia d6.'),
  ] },
  { id: 'apertura', title: 'Cómo empezar una partida', icon: 'wn', sub: 'Centro, piezas y enroque', steps: [
    info('Tres ideas para empezar bien: pelea por el centro, saca caballos y alfiles, y enroca pronto. Deja la dama para después.', START, { marks: ['d4', 'e4', 'd5', 'e5'] }),
    move('Primero el centro: avanza dos casillas el peón que está delante de tu rey.', START, ['e2e4'], 'Ese peón abre camino al alfil y a la dama.', 'Es el peón de e2.'),
    move('Ahora saca un caballo hacia el centro.', 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', ['g1f3', 'b1c3'], 'Desde ahí el caballo controla el centro.', 'Lleva un caballo a f3 o a c3.'),
    move('Saca el alfil que está junto a tu rey.', 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', ['f1c4', 'f1b5'], 'El alfil ya está activo.', 'Prueba llevarlo a c4 o b5.'),
    move('Y ahora protege a tu rey con el enroque.', 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', ['e1g1'], 'Centro, piezas fuera y rey seguro. Así se empieza.', 'El rey va de e1 a g1.'),
  ] },
];

export const CATEGORIES = [
  { id: 'mate', title: 'Jaque mate en una', sub: 'Encuentra la jugada que termina la partida' },
  { id: 'gana', title: 'Gana material', sub: 'Captura lo que conviene' },
  { id: 'tenedor', title: 'Tenedor', sub: 'Ataca dos piezas a la vez' },
  { id: 'rayos', title: 'Clavada y enfilada', sub: 'Usa las líneas rectas y diagonales' },
  { id: 'jaque', title: 'Sal del jaque', sub: 'Elige la mejor defensa' },
  { id: 'mate2', title: 'Jaque mate en dos', sub: 'Tu primera jugada prepara el mate' },
  { id: 'mate3', title: 'Jaque mate en tres', sub: 'Calcula tres jugadas seguidas' },
  { id: 'combo', title: 'Golpe táctico', sub: 'Una jugada prepara y la siguiente cobra' },
];

export const LEVELS = [
  { id: 1, title: 'Fácil', sub: 'Las ideas básicas, casi siempre en una jugada.' },
  { id: 2, title: 'Medio', sub: 'Hay que pensar dos jugadas.' },
  { id: 3, title: 'Difícil', sub: 'Jugadas escondidas y mates en tres.' },
];

// moves: cada turno tuyo es una lista de jugadas correctas; entre medio va la respuesta rival
const pz = (id, cat, fen, moves, why, prompt) => ({ id, cat, fen, moves, why, prompt });
const MATE1 = ['mate'];

const BASIC = [
  pz('m1', 'mate', '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', [MATE1], 'La última fila quedó sin defensa y sus peones le cierran la salida.'),
  pz('m2', 'mate', '6k1/R7/1R6/8/8/8/8/6K1 w - - 0 1', [MATE1], 'Una torre cierra la fila de abajo y la otra da el jaque.'),
  pz('m3', 'mate', '7k/8/5K2/8/8/8/6Q1/8 w - - 0 1', [MATE1], 'La dama pegada al rey, protegida por el tuyo.'),
  pz('m4', 'mate', 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', [MATE1], 'Es el mate del pastor: dama y alfil atacan juntos la casilla f7.'),
  pz('m5', 'mate', '6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1', [MATE1], 'Es el mate de la coz: el rey está encerrado por sus propias piezas y el caballo salta.'),
  pz('m6', 'mate', '6k1/5p1p/6pB/8/8/8/5PPP/3R2K1 w - - 0 1', [MATE1], 'El alfil tapa las casillas de escape y la torre remata.'),

  pz('g1', 'gana', '6k1/8/2p5/1n3b2/8/3Q4/8/6K1 w - - 0 1', [['d3f5']], 'El alfil estaba solo. El caballo tenía un peón cuidándolo.'),
  pz('g2', 'gana', '4k3/8/5r2/8/4N3/8/8/4K3 w - - 0 1', [['e4f6']], 'Te llevas una torre y además das jaque.'),
  pz('g3', 'gana', '3q2k1/5ppp/8/8/7B/8/5PPP/6K1 w - - 0 1', [['h4d8']], 'Las piezas lejanas también capturan. Revisa siempre las diagonales largas.'),
  pz('g4', 'gana', '3q1rk1/8/8/8/8/8/8/3R2K1 w - - 0 1', [['d1d8']], 'Aunque recapturen, cambias una torre de 5 por una dama de 9.', 'La dama está defendida. ¿Qué haces?'),

  pz('t1', 'tenedor', 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', [['d5c7'], 'e8d8', ['c7a8']], 'El jaque obligó al rey a moverse y la torre quedó para ti.'),
  pz('t2', 'tenedor', '6k1/3q1p1p/6p1/8/4N3/8/5PPP/6K1 w - - 0 1', [['e4f6'], 'g8g7', ['f6d7']], 'El caballo atacó rey y dama a la vez.'),
  pz('t3', 'tenedor', '4k3/8/2n1b3/8/2PPP3/8/8/4K3 w - - 0 1', [['d4d5'], 'e6d7', ['d5c6']], 'Un peón atacó dos piezas y solo una podía escapar.'),
  pz('t4', 'tenedor', '4k3/8/8/8/7b/8/8/3Q2K1 w - - 0 1', [['d1a4', 'd1h5'], 'e8f8', ['a4h4', 'h5h4']], 'La dama dio jaque y a la vez apuntó al alfil suelto.'),

  pz('r1', 'rayos', '4q3/8/8/4k3/8/8/8/R5K1 w - - 0 1', [['a1e1'], 'e5d5', ['e1e8']], 'Enfilada: el rey tuvo que apartarse y detrás estaba la dama.'),
  pz('r2', 'rayos', '7r/8/8/4k3/8/8/8/2B3K1 w - - 0 1', [['c1b2'], 'e5e6', ['b2h8']], 'Enfilada en diagonal: primero el rey, detrás la torre.'),
  pz('r3', 'rayos', '4k3/4q3/8/8/8/8/3K4/R7 w - - 0 1', [['a1e1'], 'e7e1', ['d2e1']], 'Clavada: la dama no podía salir de la línea porque dejaba a su rey en jaque.', 'La dama y el rey negros están en la misma columna.'),

  pz('s1', 'jaque', '6k1/8/8/8/3b4/8/6PP/3R2K1 w - - 0 1', [['d1d4']], 'Capturar al atacante era lo mejor: además ganaste un alfil.'),
  pz('s2', 'jaque', '7k/8/8/8/2B5/8/5PPP/1r4K1 w - - 0 1', [['c4f1']], 'El alfil tapó el jaque y tu rey lo protege.'),
  pz('s3', 'jaque', '6k1/8/8/8/8/8/5q2/4R1K1 w - - 0 1', [['g1f2']], 'El rey también captura, si la pieza no está defendida.'),
];

export const PUZZLES = [...BASIC.map(p => ({ ...p, level: 1 })), ...EXTRA];
