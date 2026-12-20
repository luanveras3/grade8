// Grade8 — núcleo geométrico.
// Gera peças compatíveis com Technic (grade de 8 mm) usando o JSCAD (JavaScript puro).
// Script comum (sem import/export): na página define self.Grade8; no Web Worker,
// é carregado com importScripts. Precisa do JSCAD (self.jscadModeling) para calcular.
// Unidades: milímetros. Peças deitadas no plano XY, furos ao longo de Z.
(function () {
  'use strict';
  const P = 8; // passo da grade Technic, em mm

  // Perfil de tolerância testado numa Bambu Lab P1S (PLA), dez/2026.
  const PERFIL_P1S = {
    nome: 'Bambu P1S (testado)',
    pino: 4.9,       // Ø do furo de pino
    rebaixoD: 6.2,   // Ø do rebaixo nas faces
    rebaixoP: 0.9,   // profundidade do rebaixo
    cruz: 4.8,       // largura total do furo em cruz
    braco: 1.9,      // largura de cada braço da cruz
    chanfro: 0.5,    // chanfro nos 4 cantos internos da cruz
    cheia: 7.8,      // espessura de viga cheia
    meia: 3.8,       // espessura de meia viga
    largura: 7.4,    // largura da viga
    segs: 40,        // segmentos por círculo
  };

  const rad = d => d * Math.PI / 180;
  const deg = r => r * 180 / Math.PI;
  const round3 = v => Math.round(v * 1000) / 1000;
  const clone = o => JSON.parse(JSON.stringify(o));
  const naGrade = (x, y) => Math.abs(x / P - Math.round(x / P)) < 0.01 && Math.abs(y / P - Math.round(y / P)) < 0.01;

  // Ângulos em que um trecho reto de n furos começa e termina na grade:
  // triângulos de lados inteiros com hipotenusa n.
  function angulosNaGrade(n) {
    const out = new Set([0, 90]);
    for (let a = 1; a < n; a++) {
      const b = Math.sqrt(n * n - a * a);
      if (Math.abs(b - Math.round(b)) < 1e-9) out.add(round3(deg(Math.atan2(b, a))));
    }
    return [...out].sort((x, y) => x - y);
  }

  // Caminho da viga: posição e direção de cada furo, e pontos do contorno.
  function caminhoViga(s) {
    let x = 0, y = 0, h = 0;
    const furos = [{ x, y, h, seg: -1 }];
    const pts = [[0, 0]];
    const trechos = [];
    (s.segmentos || []).forEach((g, gi) => {
      const n = Math.max(1, Math.round(+g.furos || 1));
      const ini = { x, y };
      if (g.tipo === 'curva' && Math.abs(+g.angulo || 0) > 1e-6) {
        const th = rad(+g.angulo), sg = Math.sign(th), passo = Math.abs(th) / n;
        const R = (P / 2) / Math.sin(passo / 2);
        const cx = x + R * sg * -Math.sin(h), cy = y + R * sg * Math.cos(h);
        const h0 = h, sub = Math.max(2, Math.ceil(deg(passo) / 4));
        for (let i = 1; i <= n; i++) {
          for (let k = 1; k < sub; k++) {
            const a = h0 + sg * passo * (i - 1 + k / sub);
            pts.push([cx + R * sg * Math.sin(a), cy - R * sg * Math.cos(a)]);
          }
          const a = h0 + sg * passo * i;
          const f = { x: cx + R * sg * Math.sin(a), y: cy - R * sg * Math.cos(a), h: a, seg: gi };
          furos.push(f); pts.push([f.x, f.y]);
        }
        h = h0 + th; x = furos[furos.length - 1].x; y = furos[furos.length - 1].y;
        trechos.push({ i: gi, tipo: 'curva', raio: R, ini, fim: { x, y } });
      } else {
        h += rad(+g.angulo || 0);
        for (let i = 0; i < n; i++) {
          x += P * Math.cos(h); y += P * Math.sin(h);
          furos.push({ x, y, h, seg: gi }); pts.push([x, y]);
        }
        trechos.push({ i: gi, tipo: 'reta', direcao: round3(((deg(h) % 360) + 360) % 360), ini, fim: { x, y } });
      }
    });
    return { furos, pts, trechos };
  }

  function tipoFuro(mapa, i, n, padrao) {
    if (!mapa) return padrao;
    if (mapa[i] != null) return mapa[i];
    if (mapa[i - n] != null) return mapa[i - n]; // índices negativos: -1 = último
    return padrao;
  }

  // ------------------------------------------------------------------
  function criarNucleo(J) {
    const { cylinder, cuboid, circle, polygon, roundedRectangle, rectangle } = J.primitives;
    const { union, subtract } = J.booleans;
    const { hull } = J.hulls;
    const { extrudeLinear } = J.extrusions;
    const { translate, rotateZ, rotateX, rotateY } = J.transforms;
    const { measureVolume, measureBoundingBox } = J.measurements;
    const geom3 = J.geometries.geom3;
    const uniao = l => l.length === 1 ? l[0] : union(l);

    // --- furos (sólidos a subtrair), centrados em (0,0), de z0 a z1 ---
    function furoPino(pf, z0, z1, rebaixo) {
      const h = z1 - z0, r = pf.pino / 2;
      const l = [cylinder({ radius: r, height: h + 0.2, center: [0, 0, z0 + h / 2], segments: pf.segs })];
      if (rebaixo) {
        const hc = pf.rebaixoP + 0.1, rc = pf.rebaixoD / 2;
        l.push(cylinder({ radius: rc, height: hc, center: [0, 0, z0 - 0.1 + hc / 2], segments: pf.segs }));
        l.push(cylinder({ radius: rc, height: hc, center: [0, 0, z1 + 0.1 - hc / 2], segments: pf.segs }));
      }
      return uniao(l);
    }
    function perfilCruz(pf) {
      const a = pf.braco / 2, b = pf.cruz / 2, c = Math.max(0, Math.min(pf.chanfro, b - a - 0.05));
      // contorno anti-horário, começando no braço direito
      const q = [[b, a], [a + c, a], [a, a + c], [a, b]];
      const pts = [];
      for (let k = 0; k < 4; k++) {
        const co = Math.cos(k * Math.PI / 2), si = Math.sin(k * Math.PI / 2);
        for (const [x, y] of q) pts.push([x * co - y * si, x * si + y * co]);
      }
      return polygon({ points: pts.map(p => [round3(p[0]), round3(p[1])]) });
    }
    function furoCruz(pf, z0, z1, giro = 0) {
      const g = extrudeLinear({ height: z1 - z0 + 0.2 }, rotateZ(rad(giro), perfilCruz(pf)));
      return translate([0, 0, z0 - 0.1], g);
    }
    function furo(pf, tipo, z0, z1, rebaixo, giro) {
      if (tipo === 'cruz') return furoCruz(pf, z0, z1, giro);
      if (tipo === 'pino') return furoPino(pf, z0, z1, rebaixo);
      return null;
    }
    const espessuraDe = (pf, e) => e === 'meia' ? pf.meia : e === 'cheia' ? pf.cheia : (+e || pf.cheia);
    const usaRebaixo = (s, t, pf) => s.rebaixo === true || (s.rebaixo !== false && t >= 6 && t > 2 * pf.rebaixoP + 2);

    function construirViga(s, pf) {
      const t = espessuraDe(pf, s.espessura), w = +s.largura || pf.largura;
      const { furos, pts, trechos } = caminhoViga(s);
      const circ = p => circle({ radius: w / 2, center: p, segments: pf.segs });
      const partes = pts.length === 1 ? [circ(pts[0])] : [];
      for (let i = 1; i < pts.length; i++) partes.push(hull(circ(pts[i - 1]), circ(pts[i])));
      let corpo = extrudeLinear({ height: t }, uniao(partes));
      const nF = furos.length, tipos = [], sub = [];
      const reb = usaRebaixo(s, t, pf);
      furos.forEach((f, i) => {
        const tipo = tipoFuro(s.furos, i, nF, s.padrao || 'pino');
        tipos.push(tipo);
        const fs = furo(pf, tipo, 0, t, reb, deg(f.h));
        if (fs) sub.push(translate([f.x, f.y, 0], fs));
      });
      if (sub.length) corpo = subtract(corpo, uniao(sub));
      const avisos = [];
      loop: for (let i = 0; i < nF; i++) for (let j = i + 2; j < nF; j++)
        if (Math.hypot(furos[i].x - furos[j].x, furos[i].y - furos[j].y) < w - 0.01) {
          avisos.push(`Os furos ${i + 1} e ${j + 1} se sobrepõem: a viga cruza a si mesma.`); break loop;
        }
      trechos.forEach(tr => {
        tr.fimNaGrade = naGrade(tr.fim.x, tr.fim.y);
        if (tr.tipo === 'curva' && tr.raio < w / 2 + 0.5) avisos.push(`Curva ${tr.i + 1}: raio ${tr.raio.toFixed(1)} mm é apertado demais para a largura.`);
      });
      return {
        geo: corpo,
        furos: furos.map((f, i) => ({ x: f.x, y: f.y, z: t / 2, eixo: 'z', tipo: tipos[i], grade: naGrade(f.x, f.y), n: i + 1 })),
        trechos, avisos,
      };
    }

    // --- suporte: placa com furos na grade, parede opcional, parafusos, janelas ---
    function construirSuporte(s, pf) {
      const cols = Math.max(1, Math.round(+s.colunas || 1)), lins = Math.max(1, Math.round(+s.linhas || 1));
      const t = espessuraDe(pf, s.espessura ?? 'meia');
      const W = cols * P, H = lins * P, r = Math.min(+s.raio || 0, Math.min(W, H) / 2 - 0.01);
      const perfil = r > 0.05
        ? roundedRectangle({ size: [W, H], center: [W / 2, H / 2], roundRadius: r, segments: pf.segs })
        : rectangle({ size: [W, H], center: [W / 2, H / 2] });
      const corpos = [extrudeLinear({ height: t }, perfil)];
      const sub = [], furos = [], avisos = [];
      const reb = usaRebaixo(s, t, pf);
      for (const [k, tipo] of Object.entries(s.furos || {})) {
        const [c, l] = k.split(',').map(Number);
        if (!(c >= 0 && c < cols && l >= 0 && l < lins) || tipo === 'nenhum') continue;
        const x = c * P + P / 2, y = l * P + P / 2;
        const f = furo(pf, tipo, 0, t, reb, 0);
        if (f) { sub.push(translate([x, y, 0], f)); furos.push({ x, y, z: t / 2, eixo: 'z', tipo, grade: true }); }
      }
      const pa = s.parede;
      if (pa && pa.lado && pa.lado !== 'nenhum') {
        const pe = espessuraDe(pf, pa.espessura ?? 'meia'), alt = Math.max(1, Math.round(+pa.altura || 1));
        const Hz = t / 2 + P * alt + P / 2;
        const aoLongoX = pa.lado === 'frente' || pa.lado === 'tras';
        const n = aoLongoX ? cols : lins;
        const off = { frente: [0, -pe], tras: [0, H], esq: [-pe, 0], dir: [W, 0] }[pa.lado];
        const sx = aoLongoX ? W : pe, sy = aoLongoX ? pe : H;
        corpos.push(cuboid({ size: [sx, sy, Hz], center: [off[0] + sx / 2, off[1] + sy / 2, Hz / 2] }));
        const tipoP = pa.furos || 'pino';
        if (tipoP !== 'nenhum') {
          const rebP = pe >= 6 && pa.rebaixo !== false;
          for (let i = 0; i < n; i++) for (let k = 0; k < alt; k++) {
            const z = t / 2 + P * (k + 1), u = i * P + P / 2;
            let f = furo(pf, tipoP, 0, pe, rebP, 0); // ao longo de Z, de 0 a pe
            if (aoLongoX) f = translate([u, off[1], z], rotateX(-Math.PI / 2, f)); // Z -> +Y
            else f = translate([off[0], u, z], rotateY(Math.PI / 2, f));          // Z -> +X
            sub.push(f);
            furos.push(aoLongoX ? { x: u, y: off[1] + pe / 2, z, eixo: 'y', tipo: tipoP, grade: true }
                                : { x: off[0] + pe / 2, y: u, z, eixo: 'x', tipo: tipoP, grade: true });
          }
        }
      }
      for (const p of s.parafusos || []) {
        const d = +p.d || 3.2;
        sub.push(cylinder({ radius: d / 2, height: t + 0.2, center: [+p.x, +p.y, t / 2], segments: pf.segs }));
        if (p.x < d / 2 || p.y < d / 2 || p.x > W - d / 2 || p.y > H - d / 2) avisos.push(`Parafuso em (${p.x}, ${p.y}) sai da placa.`);
      }
      for (const j of s.janelas || []) {
        if (!(+j.w > 0 && +j.h > 0)) continue;
        const rj = Math.min(+j.r || 0, Math.min(+j.w, +j.h) / 2 - 0.01);
        const c = [+j.x + j.w / 2, +j.y + j.h / 2];
        const q = rj > 0.05 ? roundedRectangle({ size: [+j.w, +j.h], center: c, roundRadius: rj, segments: pf.segs }) : rectangle({ size: [+j.w, +j.h], center: c });
        sub.push(translate([0, 0, -0.1], extrudeLinear({ height: t + 0.2 }, q)));
      }
      let corpo = uniao(corpos);
      if (sub.length) corpo = subtract(corpo, uniao(sub));
      if (t < 3) avisos.push('Placa com menos de 3 mm: os pinos vão segurar pouco.');
      return { geo: corpo, furos, trechos: [], avisos };
    }

    function construirSpec(s, pf) {
      if (!s || !s.tipo) throw new Error('Peça sem tipo.');
      if (s.tipo === 'viga') return construirViga(s, pf);
      if (s.tipo === 'suporte') return construirSuporte(s, pf);
      throw new Error(`Tipo de peça desconhecido: ${s.tipo}`);
    }

    // --- API de código ---
    class Viga {
      constructor(o = {}) { this.spec = Object.assign({ tipo: 'viga', espessura: 'cheia', segmentos: [], furos: {} }, clone(o)); }
      reta(furos, giro = 0) { this.spec.segmentos.push({ tipo: 'reta', furos, angulo: giro }); return this; }
      curva(furos, angulo) { this.spec.segmentos.push({ tipo: 'curva', furos, angulo }); return this; }
      furo(i, tipo) { this.spec.furos[i] = tipo; return this; }
    }
    class Suporte {
      constructor(o = {}) { this.spec = Object.assign({ tipo: 'suporte', colunas: 5, linhas: 3, espessura: 'meia', raio: 2, furos: {}, parafusos: [], janelas: [] }, clone(o)); }
      furo(c, l, tipo = 'pino') { this.spec.furos[`${c},${l}`] = tipo; return this; }
      linhaDeFuros(l, tipo = 'pino') { for (let c = 0; c < this.spec.colunas; c++) this.furo(c, l, tipo); return this; }
      todosOsFuros(tipo = 'pino') { for (let l = 0; l < this.spec.linhas; l++) this.linhaDeFuros(l, tipo); return this; }
      parede(o) { this.spec.parede = Object.assign({ lado: 'tras', altura: 1, espessura: 'meia', furos: 'pino' }, o); return this; }
      parafuso(x, y, d = 3.2) { this.spec.parafusos.push({ x, y, d }); return this; }
      janela(x, y, w, h, r = 0) { this.spec.janelas.push({ x, y, w, h, r }); return this; }
    }
    const ehBuilder = x => x instanceof Viga || x instanceof Suporte;

    function executar(codigo, pf) {
      const ajuda = {
        Viga: o => new Viga(o), Suporte: o => new Suporte(o), J, perfil: pf, P,
        furoPino: (z0, z1, reb = true) => furoPino(pf, z0, z1, reb),
        furoCruz: (z0, z1, giro = 0) => furoCruz(pf, z0, z1, giro),
        peca: s => construirSpec(s.spec || s, pf).geo,
        unir: (...l) => union(l.flat()), tirar: (a, ...l) => subtract(a, union(l.flat())),
        mover: (x, y, z, g) => translate([x, y, z], g),
        girar: (graus, g, eixo = 'z') => (eixo === 'x' ? rotateX : eixo === 'y' ? rotateY : rotateZ)(rad(graus), g),
        cilindro: (r, h, x = 0, y = 0, z = 0) => cylinder({ radius: r, height: h, center: [x, y, z + h / 2], segments: pf.segs }),
        caixa: (sx, sy, sz, x = 0, y = 0, z = 0) => cuboid({ size: [sx, sy, sz], center: [x + sx / 2, y + sy / 2, z + sz / 2] }),
      };
      const f = new Function(...Object.keys(ajuda), '"use strict";\n' + codigo);
      return resolver(f(...Object.values(ajuda)), pf);
    }
    function resolver(r, pf) {
      if (r == null) throw new Error('O código não retornou nada. Termine com "return" e a peça.');
      const lista = Array.isArray(r) ? r : [r];
      const res = lista.map(x => {
        if (ehBuilder(x)) return construirSpec(x.spec, pf);
        if (x && x.polygons) return { geo: x, furos: [], trechos: [], avisos: [] };
        throw new Error('Retorne uma Viga, um Suporte ou um sólido.');
      });
      const specs = lista.filter(ehBuilder).map(x => x.spec);
      return {
        geo: res.length === 1 ? res[0].geo : union(res.map(x => x.geo)),
        furos: [].concat(...res.map(x => x.furos)), trechos: [].concat(...res.map(x => x.trechos)), avisos: [].concat(...res.map(x => x.avisos)),
        spec: lista.length === 1 && specs.length === 1 ? specs[0] : null,
      };
    }

    // Sólido -> malha indexada e fechada. O CSG do JSCAD deixa "juntas em T"
    // (um vértice no meio da aresta do vizinho); aqui elas são costuradas.
    function malha(geo) {
      const polys = geom3.toPolygons(J.modifiers.generalize({ snap: true, triangulate: true }, geo));
      const idx = new Map(), V = [];
      const id = p => {
        const k = `${Math.round(p[0] * 2000)},${Math.round(p[1] * 2000)},${Math.round(p[2] * 2000)}`;
        let i = idx.get(k);
        if (i === undefined) { i = V.length / 3; idx.set(k, i); V.push(p[0], p[1], p[2]); }
        return i;
      };
      let T = [];
      for (const pl of polys) {
        const v = pl.vertices.map(id);
        for (let i = 1; i + 1 < v.length; i++) T.push([v[0], v[i], v[i + 1]]);
      }
      T = T.filter(t => t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]);
      costurar(V, T);
      const tri = new Uint32Array(T.length * 3);
      T.forEach((t, i) => tri.set(t, i * 3));
      return { vert: new Float32Array(V), tri };
    }
    function costurar(V, T) {
      const chave = (a, b) => a < b ? a * 4194304 + b : b * 4194304 + a;
      for (let passo = 0; passo < 6; passo++) {
        const cont = new Map();
        for (const t of T) for (let k = 0; k < 3; k++) { const c = chave(t[k], t[(k + 1) % 3]); cont.set(c, (cont.get(c) || 0) + 1); }
        const borda = new Set();
        for (const t of T) for (let k = 0; k < 3; k++) if (cont.get(chave(t[k], t[(k + 1) % 3])) === 1) { borda.add(t[k]); borda.add(t[(k + 1) % 3]); }
        if (!borda.size) return;
        const cel = 1, grade = new Map();
        const ck = (x, y, z) => `${Math.floor(x / cel)},${Math.floor(y / cel)},${Math.floor(z / cel)}`;
        for (const v of borda) { const k = ck(V[v * 3], V[v * 3 + 1], V[v * 3 + 2]); if (!grade.has(k)) grade.set(k, []); grade.get(k).push(v); }
        let mudou = false;
        const novo = [];
        for (const t of T) {
          let feito = false;
          for (let k = 0; k < 3 && !feito; k++) {
            const a = t[k], b = t[(k + 1) % 3], c = t[(k + 2) % 3];
            if (cont.get(chave(a, b)) !== 1) continue;
            const ax = V[a * 3], ay = V[a * 3 + 1], az = V[a * 3 + 2];
            const dx = V[b * 3] - ax, dy = V[b * 3 + 1] - ay, dz = V[b * 3 + 2] - az, L2 = dx * dx + dy * dy + dz * dz;
            if (L2 < 1e-12) continue;
            const meio = [];
            const x0 = Math.min(ax, ax + dx), x1 = Math.max(ax, ax + dx), y0 = Math.min(ay, ay + dy), y1 = Math.max(ay, ay + dy), z0 = Math.min(az, az + dz), z1 = Math.max(az, az + dz);
            for (let gx = Math.floor(x0 / cel); gx <= Math.floor(x1 / cel); gx++)
              for (let gy = Math.floor(y0 / cel); gy <= Math.floor(y1 / cel); gy++)
                for (let gz = Math.floor(z0 / cel); gz <= Math.floor(z1 / cel); gz++)
                  for (const v of grade.get(`${gx},${gy},${gz}`) || []) {
                    if (v === a || v === b) continue;
                    const px = V[v * 3] - ax, py = V[v * 3 + 1] - ay, pz = V[v * 3 + 2] - az;
                    const u = (px * dx + py * dy + pz * dz) / L2;
                    if (u <= 1e-6 || u >= 1 - 1e-6) continue;
                    const ex = px - u * dx, ey = py - u * dy, ez = pz - u * dz;
                    if (ex * ex + ey * ey + ez * ez < 1e-6) meio.push([u, v]);
                  }
            if (!meio.length) continue;
            meio.sort((p, q) => p[0] - q[0]);
            const seq = [a, ...meio.map(m => m[1]), b];
            for (let i = 0; i + 1 < seq.length; i++) if (seq[i] !== seq[i + 1]) novo.push([seq[i], seq[i + 1], c]);
            feito = mudou = true;
          }
          if (!feito) novo.push(t);
        }
        T.length = 0; for (const t of novo) T.push(t);
        if (!mudou) return;
      }
    }

    function calcular(entrada, pf) {
      let r;
      if (typeof entrada === 'string') r = executar(entrada, pf);
      else r = resolver(Object.assign(Object.create((entrada.tipo === 'viga' ? Viga : Suporte).prototype), { spec: entrada }), pf);
      const m = malha(r.geo);
      if (!m.tri.length) throw new Error('A peça ficou vazia.');
      const bb = measureBoundingBox(r.geo);
      return {
        vert: m.vert, tri: m.tri, volume: measureVolume(r.geo),
        caixa: { min: [...bb[0]], max: [...bb[1]] },
        furos: r.furos, trechos: r.trechos, avisos: r.avisos, spec: r.spec,
      };
    }

    return { calcular, Viga, Suporte, construirSpec, malha, perfilCruz };
  }

  // ------------------------------------------------------------------
  // Spec -> código (o modo visual escreve o código equivalente)
  function specParaCodigo(s) {
    const L = [];
    const op = o => JSON.stringify(o).replace(/"(\w+)":/g, '$1: ').replace(/,/g, ', ');
    if (s.tipo === 'viga') {
      const o = { espessura: s.espessura };
      if (s.largura) o.largura = s.largura;
      L.push(`return Viga(${op(o)})`);
      for (const g of s.segmentos) {
        if (g.tipo === 'curva') L.push(`  .curva(${g.furos}, ${g.angulo})`);
        else L.push(`  .reta(${g.furos}${+g.angulo ? ', ' + g.angulo : ''})`);
      }
      for (const [i, t] of Object.entries(s.furos || {})) if (t !== (s.padrao || 'pino')) L.push(`  .furo(${i}, '${t}')`);
    } else if (s.tipo === 'suporte') {
      L.push(`return Suporte(${op({ colunas: s.colunas, linhas: s.linhas, espessura: s.espessura, raio: s.raio })})`);
      for (const [k, t] of Object.entries(s.furos || {})) if (t && t !== 'nenhum') { const [c, l] = k.split(','); L.push(`  .furo(${c}, ${l}, '${t}')`); }
      if (s.parede && s.parede.lado && s.parede.lado !== 'nenhum') L.push(`  .parede(${op(s.parede)})`);
      for (const p of s.parafusos || []) L.push(`  .parafuso(${p.x}, ${p.y}, ${p.d})`);
      for (const j of s.janelas || []) L.push(`  .janela(${j.x}, ${j.y}, ${j.w}, ${j.h}${+j.r ? ', ' + j.r : ''})`);
    }
    return L.join('\n');
  }

  // ------------------------------------------------------------------
  // Exportação
  function paraSTL(vert, tri, nome = 'grade8') {
    const n = tri.length / 3, buf = new ArrayBuffer(84 + n * 50), dv = new DataView(buf);
    const cab = `${nome} - Grade8`.slice(0, 79);
    for (let i = 0; i < cab.length; i++) dv.setUint8(i, cab.charCodeAt(i) & 127);
    dv.setUint32(80, n, true);
    let o = 84;
    for (let t = 0; t < n; t++) {
      const a = tri[t * 3] * 3, b = tri[t * 3 + 1] * 3, c = tri[t * 3 + 2] * 3;
      const ux = vert[b] - vert[a], uy = vert[b + 1] - vert[a + 1], uz = vert[b + 2] - vert[a + 2];
      const vx = vert[c] - vert[a], vy = vert[c + 1] - vert[a + 1], vz = vert[c + 2] - vert[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1;
      for (const q of [nx / l, ny / l, nz / l]) { dv.setFloat32(o, q, true); o += 4; }
      for (const i of [a, b, c]) for (let k = 0; k < 3; k++) { dv.setFloat32(o, vert[i + k], true); o += 4; }
      dv.setUint16(o, 0, true); o += 2;
    }
    return new Uint8Array(buf);
  }

  function para3MF(vert, tri, nome = 'grade8') {
    const V = [], T = [];
    for (let i = 0; i < vert.length; i += 3) V.push(`<vertex x="${+vert[i].toFixed(4)}" y="${+vert[i + 1].toFixed(4)}" z="${+vert[i + 2].toFixed(4)}"/>`);
    for (let i = 0; i < tri.length; i += 3) T.push(`<triangle v1="${tri[i]}" v2="${tri[i + 1]}" v3="${tri[i + 2]}"/>`);
    const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
    const modelo = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="pt-BR" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
<metadata name="Title">${esc(nome)}</metadata><metadata name="Application">Grade8</metadata>
<resources><object id="1" type="model" name="${esc(nome)}"><mesh><vertices>${V.join('')}</vertices><triangles>${T.join('')}</triangles></mesh></object></resources>
<build><item objectid="1"/></build></model>`;
    const tipos = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`;
    const rels = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`;
    return zipSemCompressao([['[Content_Types].xml', tipos], ['_rels/.rels', rels], ['3D/3dmodel.model', modelo]]);
  }

  // Peça customizada para o BrickLink Studio / LDraw (.dat).
  // LDraw: 1 LDU = 0,4 mm, eixo Y para baixo. Mapeamos (x, y, z) -> (x, -z, y).
  // A origem fica no centro do primeiro furo, no meio da espessura.
  function paraLDraw(vert, tri, nome, zMeio = 0) {
    const k = 1 / 0.4, f = v => +v.toFixed(3);
    const L = [`0 ${nome}`, `0 Name: ${nome.replace(/\s+/g, '_')}.dat`, '0 Author: Grade8', '0 !LDRAW_ORG Unofficial_Part', ''];
    const p = i => `${f(vert[i * 3] * k)} ${f(-(vert[i * 3 + 2] - zMeio) * k)} ${f(vert[i * 3 + 1] * k)}`;
    for (let i = 0; i < tri.length; i += 3) L.push(`3 16 ${p(tri[i])} ${p(tri[i + 1])} ${p(tri[i + 2])}`);
    return L.join('\r\n') + '\r\n';
  }

  // ZIP mínimo (método "store"), suficiente para o 3MF.
  function zipSemCompressao(arquivos) {
    const enc = new TextEncoder(), partes = [], central = [];
    let off = 0;
    const tab = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; tab[n] = c >>> 0; }
    const crc = b => { let c = 0xFFFFFFFF; for (const x of b) c = tab[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
    for (const [nome, txt] of arquivos) {
      const n = enc.encode(nome), d = enc.encode(txt), c = crc(d);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint32(14, c, true);
      h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, n.length, true);
      partes.push(new Uint8Array(h.buffer), n, d);
      const ce = new DataView(new ArrayBuffer(46));
      ce.setUint32(0, 0x02014b50, true); ce.setUint16(4, 20, true); ce.setUint16(6, 20, true); ce.setUint32(16, c, true);
      ce.setUint32(20, d.length, true); ce.setUint32(24, d.length, true); ce.setUint16(28, n.length, true); ce.setUint32(42, off, true);
      central.push(new Uint8Array(ce.buffer), n);
      off += 30 + n.length + d.length;
    }
    const tamC = central.reduce((s, b) => s + b.length, 0);
    const fim = new DataView(new ArrayBuffer(22));
    fim.setUint32(0, 0x06054b50, true); fim.setUint16(8, arquivos.length, true); fim.setUint16(10, arquivos.length, true);
    fim.setUint32(12, tamC, true); fim.setUint32(16, off, true);
    const tudo = [...partes, ...central, new Uint8Array(fim.buffer)];
    const out = new Uint8Array(tudo.reduce((s, b) => s + b.length, 0));
    let p = 0; for (const b of tudo) { out.set(b, p); p += b.length; }
    return out;
  }

  self.Grade8 = { P, PERFIL_P1S, angulosNaGrade, caminhoViga, criarNucleo, specParaCodigo, paraSTL, para3MF, paraLDraw };
})();
