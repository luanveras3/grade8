// Grade8 — projeto com várias partes.
// Cada parte tem a sua grade (blocos, igual ao Part Designer) ou é uma viga com curvas.
// Uma parte fica solta (posição própria) ou encaixada num furo de outra parte, girada no
// eixo desse furo. Unidades do mundo: 1 = um passo Technic (8 mm), Y para cima.

declare var Grade8: any;

// ---------- transformações rígidas: p' = R p + t ----------
class Tr {
	constructor(public R: number[] = [1, 0, 0, 0, 1, 0, 0, 0, 1], public t: number[] = [0, 0, 0]) { }

	static id(): Tr { return new Tr(); }

	aplicar(v: Vector3): Vector3 {
		const R = this.R;
		return new Vector3(R[0] * v.x + R[1] * v.y + R[2] * v.z + this.t[0],
			R[3] * v.x + R[4] * v.y + R[5] * v.z + this.t[1],
			R[6] * v.x + R[7] * v.y + R[8] * v.z + this.t[2]);
	}

	girar(v: Vector3): Vector3 {
		const R = this.R;
		return new Vector3(R[0] * v.x + R[1] * v.y + R[2] * v.z,
			R[3] * v.x + R[4] * v.y + R[5] * v.z,
			R[6] * v.x + R[7] * v.y + R[8] * v.z);
	}

	// this ∘ b  (aplica b, depois this)
	vezes(b: Tr): Tr {
		const a = this.R, c = b.R, R: number[] = [];
		for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++)
			R.push(a[i * 3] * c[j] + a[i * 3 + 1] * c[3 + j] + a[i * 3 + 2] * c[6 + j]);
		const t = this.girar(new Vector3(b.t[0], b.t[1], b.t[2]));
		return new Tr(R, [t.x + this.t[0], t.y + this.t[1], t.z + this.t[2]]);
	}

	inversa(): Tr {
		const R = this.R;
		const Rt = [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]];
		const inv = new Tr(Rt, [0, 0, 0]);
		const t = inv.girar(new Vector3(this.t[0], this.t[1], this.t[2]));
		inv.t = [-t.x, -t.y, -t.z];
		return inv;
	}

	// matriz 4x4 coluna por coluna (serve para o Matrix4 do Part Designer e para o JSCAD)
	mat4(escala = 1): number[] {
		const R = this.R, t = this.t;
		return [R[0], R[3], R[6], 0, R[1], R[4], R[7], 0, R[2], R[5], R[8], 0, t[0] * escala, t[1] * escala, t[2] * escala, 1];
	}

	matrix4(): Matrix4 {
		return new Matrix4(this.mat4() as NumberArray16);
	}

	static rotacao(eixo: Vector3, graus: number): Tr {
		const e = eixo.normalized(), a = graus * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), k = 1 - c;
		const { x, y, z } = e;
		return new Tr([c + x * x * k, x * y * k - z * s, x * z * k + y * s,
			y * x * k + z * s, c + y * y * k, y * z * k - x * s,
			z * x * k - y * s, z * y * k + x * s, c + z * z * k]);
	}

	// base cujas colunas são (e, r, e×r)
	static base(e: Vector3, r: Vector3): Tr {
		e = e.normalized();
		r = r.minus(e.times(r.dot(e))).normalized();
		const u = e.cross(r);
		return new Tr([e.x, r.x, u.x, e.y, r.y, u.y, e.z, r.z, u.z]);
	}

	limpo(): Tr {
		const q = (v: number) => Math.abs(v - Math.round(v)) < 1e-9 ? Math.round(v) : v;
		return new Tr(this.R.map(q), this.t.map(q));
	}
}

const v3 = (a: number[]) => new Vector3(a[0], a[1], a[2]);
const arr = (v: Vector3) => [v.x, v.y, v.z];

// Um furo: centro, eixo e uma direção de referência perpendicular (braço da cruz).
interface Furo { p: Vector3; e: Vector3; r: Vector3; nome: string; }

interface Encaixe {
	alvo: number;            // id da parte onde esta está presa
	pA: number[]; eA: number[]; rA: number[];   // furo na parte alvo (coordenadas dela)
	pB: number[]; eB: number[]; rB: number[];   // furo nesta parte (coordenadas desta)
	ang: number;             // giro em torno do eixo do furo, em graus
	virar: boolean;          // encaixa pelo outro lado
	desl: number;            // deslocamento ao longo do eixo, em mm
}

type TipoParte = "blocos" | "viga";

// Peça da biblioteca (molde). As partes da montagem são cópias que apontam para um molde:
// editar o molde muda todas as cópias.
class Molde {
	id: number;
	nome: string;
	tipo: TipoParte;
	part: Part = null;
	viga: any = null;
}

class Parte {
	id: number;
	molde: number = 0;
	nome: string;
	tipo: TipoParte;
	part: Part = null;              // blocos
	viga: any = null;               // spec da viga (núcleo Grade8)
	livre: Tr = Tr.id();
	encaixe: Encaixe = null;

	// caches (não salvos)
	malhaLocal: Mesh = null;
	malhaViga: Mesh = null;         // já em unidades da parte
	pedindoViga = false;
	versao = 0;
}

// Viga: núcleo em mm (XY deitado, furos em Z) -> unidades da parte (Y para cima, furo 1 na origem)
function vigaParaLocal(x: number, y: number, z: number, t: number): Vector3 {
	return new Vector3(x / 8, (z - t / 2) / 8, -y / 8);
}

function espessuraViga(spec: any, m: Measurements): number {
	const u = m.technicUnit;
	return spec.espessura === "meia" ? (0.5 - 2 * m.edgeMargin) * u : (1 - 2 * m.edgeMargin) * u;
}

function furosDaViga(parte: Parte): Furo[] {
	const c = Grade8.caminhoViga(parte.viga);
	return c.furos.map((f: any, i: number) => ({
		p: new Vector3(f.x / 8, 0, -f.y / 8),
		e: new Vector3(0, 1, 0),
		r: new Vector3(Math.cos(f.h), 0, -Math.sin(f.h)),
		nome: "furo " + (i + 1)
	}));
}

class Projeto {
	nome = "";
	moldes: Molde[] = [];
	proximoMolde = 1;
	partes: Parte[] = [];
	ativa: number = 0;
	proximo = 1;

	parte(id: number): Parte {
		for (const p of this.partes) if (p.id == id) return p;
		return null;
	}

	ativaParte(): Parte {
		return this.parte(this.ativa) || this.partes[0] || null;
	}

	molde(id: number): Molde {
		for (const m of this.moldes) if (m.id == id) return m;
		return null;
	}

	novoMolde(nome: string, tipo: TipoParte, codigoOuSpec: any): Molde {
		const m = new Molde();
		m.id = this.proximoMolde++;
		m.nome = nome;
		m.tipo = tipo;
		if (tipo == "blocos") m.part = Part.fromString(codigoOuSpec); else m.viga = codigoOuSpec;
		this.moldes.push(m);
		return m;
	}

	// nova cópia de um molde na montagem
	instanciar(m: Molde): Parte {
		const p = new Parte();
		p.id = this.proximo++;
		this.ligar(p, m);
		const iguais = this.partes.filter(q => q.molde == m.id).length;
		p.nome = m.nome + (iguais ? " #" + (iguais + 1) : "");
		this.partes.push(p);
		return p;
	}

	ligar(p: Parte, m: Molde) {
		p.molde = m.id;
		p.tipo = m.tipo;
		p.part = m.part;
		p.viga = m.viga;
	}

	copiasDe(m: Molde): Parte[] {
		return this.partes.filter(p => p.molde == m.id);
	}

	novaBlocos(nome: string, codigo: string): Parte {
		const p = this.instanciar(this.novoMolde(nome, "blocos", codigo));
		p.nome = nome;
		return p;
	}

	novaViga(nome: string, spec: any): Parte {
		const p = this.instanciar(this.novoMolde(nome, "viga", spec));
		p.nome = nome;
		return p;
	}

	// posição no mundo (sobe pela cadeia de encaixes)
	mundo(p: Parte, visitados: number[] = []): Tr {
		if (!p.encaixe) return p.livre;
		const alvo = this.parte(p.encaixe.alvo);
		if (!alvo || visitados.indexOf(p.id) >= 0) return p.livre;
		const MA = this.mundo(alvo, visitados.concat([p.id]));
		const E = p.encaixe;
		const eW = MA.girar(v3(E.eA)).normalized();
		const rW = Tr.rotacao(eW, E.ang).girar(MA.girar(v3(E.rA)));
		const alvoBase = Tr.base(E.virar ? eW.times(-1) : eW, rW);
		const minhaBase = Tr.base(v3(E.eB), v3(E.rB));
		const R = alvoBase.vezes(minhaBase.inversa());
		const pW = MA.aplicar(v3(E.pA)).plus(eW.times(E.desl / 8));
		const pB = R.girar(v3(E.pB));
		return new Tr(R.R, [pW.x - pB.x, pW.y - pB.y, pW.z - pB.z]);
	}

	// as partes que dependem de p (direta ou indiretamente)
	dependentes(p: Parte): Parte[] {
		const out: Parte[] = [];
		const busca = (id: number) => {
			for (const q of this.partes) if (q.encaixe && q.encaixe.alvo == id && out.indexOf(q) < 0) { out.push(q); busca(q.id); }
		};
		busca(p.id);
		return out;
	}

	soltar(p: Parte) {
		p.livre = this.mundo(p).limpo();
		p.encaixe = null;
	}

	paraJSON(): any {
		return {
			v: 2, nome: this.nome, ativa: this.ativa,
			moldes: this.moldes.map(m => ({
				id: m.id, nome: m.nome, tipo: m.tipo,
				blocos: m.tipo == "blocos" ? m.part.toString() : undefined,
				viga: m.tipo == "viga" ? m.viga : undefined
			})),
			partes: this.partes.map(p => ({
				id: p.id, nome: p.nome, molde: p.molde,
				livre: { R: p.livre.R, t: p.livre.t },
				encaixe: p.encaixe
			}))
		};
	}

	static deJSON(d: any): Projeto {
		const pr = new Projeto();
		if (!d || !Array.isArray(d.partes)) throw new Error("projeto vazio");
		const lerLivre = (q: any, p: Parte) => {
			if (q.livre && Array.isArray(q.livre.R) && q.livre.R.length == 9) p.livre = new Tr(q.livre.R.map(Number), q.livre.t.map(Number));
		};
		if (d.v == 2) {
			for (const q of d.moldes || []) {
				const m = new Molde();
				m.id = +q.id; m.nome = String(q.nome || "Peça"); m.tipo = q.tipo == "viga" ? "viga" : "blocos";
				if (m.tipo == "blocos") m.part = Part.fromString(String(q.blocos || "")); else m.viga = q.viga;
				pr.moldes.push(m);
				pr.proximoMolde = Math.max(pr.proximoMolde, m.id + 1);
			}
			for (const q of d.partes) {
				const m = pr.molde(+q.molde);
				if (!m) continue;
				const p = new Parte();
				p.id = +q.id; p.nome = String(q.nome || m.nome);
				pr.ligar(p, m);
				lerLivre(q, p);
				p.encaixe = q.encaixe || null;
				pr.partes.push(p);
				pr.proximo = Math.max(pr.proximo, p.id + 1);
			}
		} else {
			// versão 1: cada parte vira uma peça da biblioteca
			for (const q of d.partes) {
				const tipo: TipoParte = q.tipo == "viga" ? "viga" : "blocos";
				const m = pr.novoMolde(String(q.nome || "Peça"), tipo, tipo == "blocos" ? String(q.blocos || "") : q.viga);
				const p = new Parte();
				p.id = +q.id; p.nome = m.nome;
				pr.ligar(p, m);
				lerLivre(q, p);
				p.encaixe = q.encaixe || null;
				pr.partes.push(p);
				pr.proximo = Math.max(pr.proximo, p.id + 1);
			}
		}
		if (!pr.moldes.length) throw new Error("projeto vazio");
		pr.ativa = pr.parte(+d.ativa) ? +d.ativa : (pr.partes.length ? pr.partes[0].id : 0);
		pr.nome = String(d.nome || "");
		return pr;
	}

	codigo(): string {
		const json = JSON.stringify(this.paraJSON());
		const b = btoa(unescape(encodeURIComponent(json)));
		return "g8=" + b.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
	}

	static deCodigo(c: string): Projeto {
		let b = c.replace(/^g8=/, "").replace(/-/g, "+").replace(/_/g, "/");
		while (b.length % 4) b += "=";
		return Projeto.deJSON(JSON.parse(decodeURIComponent(escape(atob(b)))));
	}
}

// ---------- malhas ----------
function transformarMalha(m: Mesh, M: Tr): Triangle[] {
	const out: Triangle[] = [];
	for (const t of m.triangles) {
		if (t instanceof TriangleWithNormals) {
			out.push(new TriangleWithNormals(M.aplicar(t.v1), M.aplicar(t.v2), M.aplicar(t.v3), M.girar(t.n1), M.girar(t.n2), M.girar(t.n3)));
		} else {
			out.push(new Triangle(M.aplicar(t.v1), M.aplicar(t.v2), M.aplicar(t.v3)));
		}
	}
	return out;
}

// malha indexada em mm (núcleo da viga) -> triângulos nas unidades da parte
function malhaDaViga(vert: Float32Array, tri: Uint32Array, t: number): Mesh {
	const tris: Triangle[] = [];
	const p = (i: number) => vigaParaLocal(vert[i * 3], vert[i * 3 + 1], vert[i * 3 + 2], t);
	for (let i = 0; i < tri.length; i += 3) tris.push(new Triangle(p(tri[i]), p(tri[i + 1]), p(tri[i + 2])));
	return new Mesh(tris);
}

// furo do cursor de uma parte de blocos (centro do bloco sob o cursor)
function furoDoCursor(bloco: Vector3, cheio: boolean, o: Orientation): Furo {
	let c = bloco.plus(Vector3.one()).times(0.5);
	if (!cheio) c = c.minus(FORWARD[o].times(0.25));
	return { p: c, e: FORWARD[o], r: RIGHT[o], nome: "cursor" };
}

// ---------- para a união (mm no mundo) ----------
function parteSemFuros(part: Part): Part {
	const nova = new Part();
	for (const pos of part.blocks.keys()) {
		const b = part.blocks.get(pos);
		const tipo = (b.type == BlockType.PinHole || b.type == BlockType.AxleHole) ? BlockType.Solid : b.type;
		nova.blocks.set(pos, new Block(b.orientation, tipo, b.rounded));
	}
	return nova;
}

interface Corte { tipo: string; mat: number[]; L: number; abreIni: boolean; abreFim: boolean; face: number; rebaixo: boolean; }

// mesma posição, com a translação em mm
function emMM(M: Tr, u: number): Tr {
	return new Tr(M.R.slice(), M.t.map(x => x * u));
}

function cortesDaParte(part: Part, M: Tr, m: Measurements): Corte[] {
	const u = m.technicUnit, out: Corte[] = [];
	const livre = (q: Vector3, b: Block) => {
		for (let a = 0; a <= 1; a++) for (let c = 0; c <= 1; c++)
			if (!part.isSmallBlockFree(q.plus(b.right.times(a)).plus(b.up.times(c)))) return false;
		return true;
	};
	for (const pos of part.blocks.keys()) {
		const b = part.blocks.get(pos);
		if (b.type != BlockType.PinHole && b.type != BlockType.AxleHole) continue;
		const antes = part.blocks.getOrNull(pos.minus(b.forward));
		if (antes && antes.orientation == b.orientation && antes.type == b.type) continue; // não é o início da fila
		let n = 1, fim = pos;
		while (true) {
			const prox = part.blocks.getOrNull(fim.plus(b.forward));
			if (!prox || prox.orientation != b.orientation || prox.type != b.type) break;
			fim = fim.plus(b.forward); n++;
		}
		const origem = pos.times(0.5).plus(b.right.plus(b.up).times(0.5));
		const local = new Tr([b.right.x, b.up.x, b.forward.x, b.right.y, b.up.y, b.forward.y, b.right.z, b.up.z, b.forward.z],
			[origem.x, origem.y, origem.z]);
		const W = M.vezes(local);
		out.push({
			tipo: b.type == BlockType.AxleHole ? "cruz" : "pino",
			mat: W.mat4(u),
			L: n * 0.5 * u,
			abreIni: livre(pos.minus(b.forward), b),
			abreFim: livre(fim.plus(b.forward), b),
			face: m.edgeMargin * u,
			rebaixo: true
		});
	}
	return out;
}

function cortesDaViga(parte: Parte, M: Tr, m: Measurements): Corte[] {
	const u = m.technicUnit, t = espessuraViga(parte.viga, m);
	const c = Grade8.caminhoViga(parte.viga);
	const n = c.furos.length, out: Corte[] = [];
	const mapa = parte.viga.furos || {};
	const reb = t >= 6;
	c.furos.forEach((f: any, i: number) => {
		let tipo = mapa[i] != null ? mapa[i] : (mapa[i - n] != null ? mapa[i - n] : (parte.viga.padrao || "pino"));
		if (tipo == "nenhum") return;
		// referencial do corte no núcleo: X = direção da viga, Z = eixo do furo
		const ch = Math.cos(f.h), sh = Math.sin(f.h);
		const nucleo = new Tr([ch, -sh, 0, sh, ch, 0, 0, 0, 1], [f.x, f.y, 0]);
		const W = emMM(M, u).vezes(nucleoParaLocalMM(t)).vezes(nucleo);
		out.push({ tipo: tipo == "cruz" ? "cruz" : "pino", mat: W.mat4(), L: t, abreIni: true, abreFim: true, face: 0, rebaixo: reb });
	});
	return out;
}

// núcleo da viga (mm) -> parte (mm): (x, y, z) -> (x, z - t/2, -y)
function nucleoParaLocalMM(t: number): Tr {
	return new Tr([1, 0, 0, 0, 0, 1, 0, -1, 0], [0, -t / 2, 0]);
}
