// Grade8 — cálculo em segundo plano, para a tela não travar.
// Recebe { id, entrada, perfil } e devolve a malha pronta, ou { id, erro }.
/* global importScripts, jscadModeling, Grade8 */
let N = null, falha = null;
try {
  importScripts('https://cdn.jsdelivr.net/npm/@jscad/modeling@2.12.5/dist/jscad-modeling.min.js', 'core.js');
  N = Grade8.criarNucleo(jscadModeling);
} catch (e) { falha = String(e && e.message || e); }

self.onmessage = e => {
  const { id, entrada, perfil } = e.data;
  if (!N) { self.postMessage({ id, erro: 'motor: ' + falha, motor: true }); return; }
  const t0 = performance.now();
  try {
    const r = N.calcular(entrada, perfil);
    r.ms = performance.now() - t0;
    self.postMessage({ id, r }, [r.vert.buffer, r.tri.buffer]);
  } catch (err) {
    self.postMessage({ id, erro: String(err && err.message || err) });
  }
};
self.postMessage({ pronto: !!N, falha });
