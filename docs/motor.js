// Grade8 — motor de união das partes (JSCAD).
// Funciona como Web Worker (motor.js carregado com new Worker) e também direto na página,
// como plano B: lá ele só define self.G8Motor e espera o JSCAD ser carregado.
//
// Pedidos:
//   { tipo: 'viga', spec, pf }  -> malha da viga sozinha, em mm no referencial do núcleo
//   { tipo: 'unir', solidos, vigas, cortes, pf } -> peça final unida, em mm no referencial do mundo
//     solidos: [Float32Array com triângulos soltos (9 números por triângulo)]
//     vigas:   [{ spec, mat }]  mat = matriz 4x4 (coluna por coluna) núcleo mm -> mundo mm
//     cortes:  [{ tipo: 'pino'|'cruz', mat, L, abreIni, abreFim, face }]
//              cada corte vai de z=0 a z=L no seu próprio referencial (X e Y = braços da cruz)
/* global importScripts, jscadModeling, Grade8 */
(function () {
  'use strict';
  const ehWorker = typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope;
  let J = null, N = null, falha = null;

  function preparar() {
    if (N) return true;
    if (typeof jscadModeling === 'undefined' || typeof Grade8 === 'undefined') return false;
    J = jscadModeling;
    N = Grade8.criarNucleo(J);
    return true;
  }

  function corte(c, pf) {
    const { cylinder } = J.primitives;
    const { union } = J.booleans;
    const { extrudeLinear } = J.extrusions;
    const { translate, transform } = J.transforms;
    const extra = 0.3; // passa da face para o recorte não ficar rente
    const z0 = c.abreIni ? -extra : 0, z1 = c.abreFim ? c.L + extra : c.L;
    const partes = [];
    if (c.tipo === 'cruz') {
      partes.push(translate([0, 0, z0], extrudeLinear({ height: z1 - z0 }, N.perfilCruz(pf))));
    } else {
      const r = pf.pino / 2;
      partes.push(cylinder({ radius: r, height: z1 - z0, center: [0, 0, (z0 + z1) / 2], segments: pf.segs }));
      const rc = pf.rebaixoD / 2, fundo = (c.face || 0) + pf.rebaixoP;
      if (c.abreIni && c.rebaixo !== false) partes.push(cylinder({ radius: rc, height: fundo + extra, center: [0, 0, (fundo - extra) / 2], segments: pf.segs }));
      if (c.abreFim && c.rebaixo !== false) partes.push(cylinder({ radius: rc, height: fundo + extra, center: [0, 0, c.L - (fundo - extra) / 2], segments: pf.segs }));
    }
    const g = partes.length === 1 ? partes[0] : union(partes);
    return transform(c.mat, g);
  }

  function arestasSoltas(T) {
    const m = new Map();
    for (let i = 0; i < T.length; i += 3) for (let j = 0; j < 3; j++) {
      const a = T[i + j], b = T[i + (j + 1) % 3], k = a * 4194304 + b;
      m.set(k, (m.get(k) || 0) + 1);
    }
    let n = 0;
    for (const [k, c] of m) { const a = Math.floor(k / 4194304), b = k % 4194304; if ((m.get(b * 4194304 + a) || 0) !== c) n++; }
    return n;
  }

  function deTriangulos(arr) {
    const poly3 = J.geometries.poly3, geom3 = J.geometries.geom3;
    const polys = [];
    for (let i = 0; i + 8 < arr.length; i += 9) {
      const a = [arr[i], arr[i + 1], arr[i + 2]], b = [arr[i + 3], arr[i + 4], arr[i + 5]], c = [arr[i + 6], arr[i + 7], arr[i + 8]];
      // descarta triângulos sem área
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (nx * nx + ny * ny + nz * nz < 1e-12) continue;
      polys.push(poly3.create([a, b, c]));
    }
    return geom3.create(polys);
  }

  function processar(m) {
    if (!preparar()) throw new Error('motor 3D não carregou' + (falha ? ': ' + falha : ''));
    const t0 = Date.now();
    if (m.tipo === 'viga') {
      const r = N.calcular(m.spec, m.pf);
      return { vert: r.vert, tri: r.tri, furos: r.furos, avisos: r.avisos, ms: Date.now() - t0 };
    }
    if (m.tipo === 'unir') {
      const { union, subtract } = J.booleans;
      const { transform } = J.transforms;
      const corpos = [];
      for (const s of m.solidos || []) if (s.length) corpos.push(deTriangulos(s));
      for (const v of m.vigas || []) {
        const spec = JSON.parse(JSON.stringify(v.spec));
        spec.furos = {}; spec.padrao = 'nenhum'; // o corpo sai maciço; os furos vêm nos cortes
        corpos.push(transform(v.mat, N.construirSpec(spec, m.pf).geo));
      }
      if (!corpos.length) throw new Error('A peça está vazia.');
      // Faces de peças diferentes exatamente no mesmo plano fazem o CSG errar (sobra buraco na malha).
      // Cada corpo é afastado por milésimos de mm (no máximo 0,0045 mm), o que não muda nada na impressão.
      // Se ainda sobrar aresta solta, refaz com outro afastamento.
      const { translate } = J.transforms;
      const cortes = (m.cortes || []).map(c => corte(c, m.pf));
      const furos = cortes.length ? (cortes.length === 1 ? cortes[0] : union(cortes)) : null;
      let melhor = null;
      for (let tentativa = 0; tentativa < 4; tentativa++) {
        const d = i => (((i + tentativa * 3) % 7) - 3) * 0.0015;
        const afastados = corpos.map((g, k) => k === 0 ? g : translate([d(k), d(k + 2), d(k + 4)], g));
        let corpo = afastados.length === 1 ? afastados[0] : union(afastados);
        if (furos) corpo = subtract(corpo, furos);
        const malha = N.malha(corpo);
        if (!malha.tri.length) throw new Error('A peça ficou vazia depois de recortar os furos.');
        const abertas = arestasSoltas(malha.tri);
        if (!melhor || abertas < melhor.abertas) melhor = { malha, corpo, abertas, tentativas: tentativa + 1 };
        if (!abertas || corpos.length === 1) break;
      }
      return { vert: melhor.malha.vert, tri: melhor.malha.tri, volume: J.measurements.measureVolume(melhor.corpo), abertas: melhor.abertas, tentativas: melhor.tentativas, ms: Date.now() - t0 };
    }
    throw new Error('pedido desconhecido: ' + m.tipo);
  }

  if (ehWorker) {
    try {
      const c = new URLSearchParams(self.location.search).get('c');
      importScripts('https://cdn.jsdelivr.net/npm/@jscad/modeling@2.12.5/dist/jscad-modeling.min.js', 'core.js' + (c ? '?v=' + c : ''));
      preparar();
    } catch (e) { falha = String(e && e.message || e); }
    self.onmessage = e => {
      const { id } = e.data;
      try {
        const r = processar(e.data);
        self.postMessage({ id, r }, [r.vert.buffer, r.tri.buffer]);
      } catch (err) {
        self.postMessage({ id, erro: String(err && err.message || err), motor: !N });
      }
    };
    self.postMessage({ pronto: !!N, falha });
  } else {
    self.G8Motor = { processar, pronto: () => preparar() };
  }
})();
