// Calcula fuera de la pantalla para que el tablero no se congele.
import { botMove } from './bots.js';
import { analyze, hint } from './coach.js';
import { probe } from './review.js';

const jobs = { botMove, analyze, hint, probe };
self.onmessage = ({ data }) => {
  const { id, job, args } = data;
  try { self.postMessage({ id, result: jobs[job](...args) }); }
  catch (e) { self.postMessage({ id, error: String(e) }); }
};
self.postMessage({ ready: true });
