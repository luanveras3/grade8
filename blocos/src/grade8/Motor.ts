// Grade8 — conversa com o motor de união (motor.js), em segundo plano quando dá.

declare var G8Motor: any;

class Motor {
	private worker: Worker = null;
	private seq = 0;
	private pendentes = new Map<number, [(r: any) => void, (e: any) => void]>();
	private pronto: Promise<void>;
	private naPagina = false;

	constructor() {
		this.pronto = new Promise<void>((ok) => {
			try {
				// mesmo endereço do <script> do motor (com a versão), para não pegar cópia velha do cache
				const tag = document.querySelector('script[src^="motor.js"]') as HTMLScriptElement;
				this.worker = new Worker(tag ? tag.src : "motor.js");
				const t = setTimeout(() => { this.usarPagina(); ok(); }, 20000);
				this.worker.onmessage = (e: MessageEvent) => {
					const d = e.data;
					if ("pronto" in d) {
						clearTimeout(t);
						if (!d.pronto) this.usarPagina();
						ok();
						return;
					}
					const p = this.pendentes.get(d.id);
					if (!p) return;
					this.pendentes.delete(d.id);
					if (d.erro) p[1](new Error(d.erro)); else p[0](d.r);
				};
				this.worker.onerror = () => { clearTimeout(t); this.usarPagina(); ok(); };
			} catch (e) {
				this.usarPagina();
				ok();
			}
		});
	}

	private usarPagina() {
		if (this.worker) { try { this.worker.terminate(); } catch (e) { } }
		this.worker = null;
		this.naPagina = true;
	}

	private carregarJSCAD(): Promise<void> {
		if ((window as any).jscadModeling) return Promise.resolve();
		return new Promise((ok, falha) => {
			const s = document.createElement("script");
			s.src = "https://cdn.jsdelivr.net/npm/@jscad/modeling@2.12.5/dist/jscad-modeling.min.js";
			s.onload = () => ok();
			s.onerror = () => falha(new Error("não consegui carregar o motor 3D (JSCAD)"));
			document.head.appendChild(s);
		});
	}

	async chamar(pedido: any, transferir: ArrayBuffer[] = []): Promise<any> {
		await this.pronto;
		if (this.naPagina) {
			await this.carregarJSCAD();
			await new Promise(r => setTimeout(r, 0));
			return G8Motor.processar(pedido);
		}
		const id = ++this.seq;
		pedido.id = id;
		return new Promise((ok, falha) => {
			this.pendentes.set(id, [ok, falha]);
			this.worker.postMessage(pedido, transferir);
		});
	}
}

// Perfil de furos e espessuras usado pelo motor (mm), a partir das medidas do editor.
function perfilDoEditor(m: Measurements): any {
	const u = m.technicUnit;
	return {
		pino: 2 * m.pinHoleRadius * u,
		rebaixoD: 2 * m.interiorRadius * u,
		rebaixoP: m.pinHoleOffset * u,
		cruz: 4.8,            // testado na P1S
		braco: 2 * m.axleHoleSize * u,
		chanfro: 0.5,         // testado na P1S
		cheia: (1 - 2 * m.edgeMargin) * u,
		meia: (0.5 - 2 * m.edgeMargin) * u,
		largura: (1 - 2 * m.edgeMargin) * u,
		segs: Math.max(16, m.subdivisionsPerQuarter * 4)
	};
}

// Monta o pedido de união de todas as partes, em mm no referencial do mundo.
function pedidoDeUniao(pr: Projeto, m: Measurements): { pedido: any, transferir: ArrayBuffer[] } {
	const u = m.technicUnit;
	const solidos: Float32Array[] = [], vigas: any[] = [], cortes: Corte[] = [];
	for (const p of pr.partes) {
		const M = pr.mundo(p);
		if (p.tipo == "blocos") {
			if (!p.part.blocks.any()) continue;
			const malha = new PartMeshGenerator(parteSemFuros(p.part), m).getMesh();
			const a = new Float32Array(malha.triangles.length * 9);
			let i = 0;
			for (const t of malha.triangles) for (const v of [t.v1, t.v2, t.v3]) {
				const w = M.aplicar(v);
				a[i++] = w.x * u; a[i++] = w.y * u; a[i++] = w.z * u;
			}
			solidos.push(a);
			for (const c of cortesDaParte(p.part, M, m)) cortes.push(c);
		} else {
			const t = espessuraViga(p.viga, m);
			const spec = JSON.parse(JSON.stringify(p.viga));
			spec.espessura = t;
			vigas.push({ spec, mat: emMM(M, u).vezes(nucleoParaLocalMM(t)).mat4() });
			for (const c of cortesDaViga(p, M, m)) cortes.push(c);
		}
	}
	return { pedido: { tipo: "unir", solidos, vigas, cortes, pf: perfilDoEditor(m) }, transferir: solidos.map(s => s.buffer as ArrayBuffer) };
}

// Resultado da união (mm, mundo com Y para cima) -> triângulos em unidades Technic
function trianglesDaUniao(r: any, u: number): Triangle[] {
	const V = r.vert as Float32Array, T = r.tri as Uint32Array, out: Triangle[] = [];
	const p = (i: number) => new Vector3(V[i * 3] / u, V[i * 3 + 1] / u, V[i * 3 + 2] / u);
	for (let i = 0; i < T.length; i += 3) out.push(new Triangle(p(T[i]), p(T[i + 1]), p(T[i + 2])));
	return out;
}

// STL binário, com a mesma troca de eixos do Part Designer: (z, x, y) — Z para cima na impressora
function stlDaUniao(r: any, nome: string): Uint8Array {
	const V = r.vert as Float32Array, T = r.tri as Uint32Array, n = T.length / 3;
	const buf = new ArrayBuffer(84 + 50 * n), dv = new DataView(buf);
	const cab = ("Grade8 " + nome).slice(0, 79);
	for (let i = 0; i < cab.length; i++) dv.setUint8(i, cab.charCodeAt(i) & 127);
	dv.setUint32(80, n, true);
	let o = 84;
	const pt = (i: number): number[] => [V[i * 3 + 2], V[i * 3], V[i * 3 + 1]];
	for (let k = 0; k < T.length; k += 3) {
		const a = pt(T[k]), b = pt(T[k + 1]), c = pt(T[k + 2]);
		const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
		let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
		const L = Math.hypot(nx, ny, nz) || 1;
		dv.setFloat32(o, nx / L, true); dv.setFloat32(o + 4, ny / L, true); dv.setFloat32(o + 8, nz / L, true);
		o += 12;
		for (const p of [a, b, c]) { dv.setFloat32(o, p[0], true); dv.setFloat32(o + 4, p[1], true); dv.setFloat32(o + 8, p[2], true); o += 12; }
		dv.setUint16(o, 0, true); o += 2;
	}
	return new Uint8Array(buf);
}

function tdmfDaUniao(r: any, nome: string): Uint8Array {
	const V = r.vert as Float32Array, T = r.tri as Uint32Array;
	const tris: Triangle[] = [];
	// gerar3MF espera unidades Technic no referencial do Part Designer (ele aplica (z, x, y) e a escala)
	const p = (i: number) => new Vector3(V[i * 3], V[i * 3 + 1], V[i * 3 + 2]);
	for (let i = 0; i < T.length; i += 3) tris.push(new Triangle(p(T[i]), p(T[i + 1]), p(T[i + 2])));
	return gerar3MF(tris, 1, nome);
}
