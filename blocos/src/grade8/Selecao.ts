// Grade8 — furos de cada parte e seleção por clique (raio da câmera).

interface Ponto extends Furo {
	h: number;            // metade do comprimento do furo/pino ao longo do eixo (unidades Technic)
	tipo: string;         // "pino", "cruz", "pino macho", "eixo"
	bloco?: Vector3;      // partes de blocos: bloco do cursor que corresponde a este furo
	o?: Orientation;
	cheio?: boolean;
}

// Furos e pinos de uma parte, nas coordenadas dela.
function pontosDaParte(p: Parte, m: Measurements): Ponto[] {
	if (p.tipo == "viga") {
		const h = espessuraViga(p.viga, m) / 2 / m.technicUnit;
		const mapa = p.viga.furos || {}, padrao = p.viga.padrao || "pino";
		const lista = furosDaViga(p);
		const n = lista.length;
		return lista.map((f, i) => {
			const t = mapa[i] != null ? mapa[i] : (mapa[i - n] != null ? mapa[i - n] : padrao);
			return { p: f.p, e: f.e, r: f.r, nome: "furo " + (i + 1), h, tipo: t == "cruz" ? "cruz" : "pino" };
		}).filter(f => f.tipo != "nenhum");
	}
	const part = p.part, out: Ponto[] = [];
	const nomeTipo: { [t: number]: string } = {};
	nomeTipo[BlockType.PinHole] = "pino"; nomeTipo[BlockType.AxleHole] = "cruz";
	nomeTipo[BlockType.Pin] = "pino macho"; nomeTipo[BlockType.Axle] = "eixo";
	for (const pos of part.blocks.keys()) {
		const b = part.blocks.get(pos);
		if (!(b.type in nomeTipo)) continue;
		const antes = part.blocks.getOrNull(pos.minus(b.forward));
		if (antes && antes.orientation == b.orientation && antes.type == b.type) continue; // não é início de fila
		// percorre a fila em unidades inteiras (2 blocos de meio passo)
		let atual = pos;
		while (true) {
			const prox = part.blocks.getOrNull(atual.plus(b.forward));
			const cheio = !!(prox && prox.orientation == b.orientation && prox.type == b.type);
			const f = furoDoCursor(atual, cheio, b.orientation);
			out.push({ p: f.p, e: f.e, r: f.r, nome: "", h: cheio ? 0.5 : 0.25, tipo: nomeTipo[b.type], bloco: atual, o: b.orientation, cheio });
			if (!cheio) break;
			const depois = part.blocks.getOrNull(atual.plus(b.forward.times(2)));
			if (!depois || depois.orientation != b.orientation || depois.type != b.type) break;
			atual = atual.plus(b.forward.times(2));
		}
	}
	out.forEach((f, i) => f.nome = (f.tipo == "pino macho" ? "pino " : f.tipo == "eixo" ? "eixo " : "furo ") + (i + 1));
	return out;
}

interface Acerto { parte: Parte; t: number; ponto?: Ponto; indice?: number; local?: Vector3; }

function raioLocal(r: Ray, M: Tr): Ray {
	const inv = M.inversa();
	return new Ray(inv.aplicar(r.point), inv.girar(r.direction).normalized());
}

function raioTriangulo(r: Ray, t: Triangle): number {
	const e1 = t.v2.minus(t.v1), e2 = t.v3.minus(t.v1);
	const p = r.direction.cross(e2), det = e1.dot(p);
	if (Math.abs(det) < 1e-12) return -1;
	const inv = 1 / det, s = r.point.minus(t.v1), u = s.dot(p) * inv;
	if (u < 0 || u > 1) return -1;
	const q = s.cross(e1), v = r.direction.dot(q) * inv;
	if (v < 0 || u + v > 1) return -1;
	return e2.dot(q) * inv;
}

function raioDisco(r: Ray, c: Vector3, e: Vector3, raio: number): number {
	const den = r.direction.dot(e);
	if (Math.abs(den) < 1e-6) return -1;
	const t = c.minus(r.point).dot(e) / den;
	if (t < 0) return -1;
	return r.get(t).minus(c).magnitude() <= raio ? t : -1;
}

// O que está debaixo do clique: o corpo mais próximo e, se houver, um furo/pino visível nele.
function escolher(raio: Ray, pr: Projeto, malhas: (p: Parte) => Mesh, m: Measurements): Acerto {
	let corpo: Acerto = null, furo: Acerto = null;
	for (const p of pr.partes) {
		const M = pr.mundo(p);
		const rl = raioLocal(raio, M);
		for (const t of malhas(p).triangles) {
			const d = raioTriangulo(rl, t);
			if (d > 0 && (!corpo || d < corpo.t)) corpo = { parte: p, t: d, local: rl.get(d) };
		}
		pontosDaParte(p, m).forEach((f, i) => {
			const R = f.tipo == "pino macho" || f.tipo == "eixo" ? 0.36 : 0.44;
			for (const s of [1, -1]) {
				const d = raioDisco(rl, f.p.plus(f.e.times(s * (f.h + 0.05))), f.e, R);
				if (d > 0 && (!furo || d < furo.t)) furo = { parte: p, t: d, ponto: f, indice: i };
			}
		});
	}
	if (furo && (!corpo || furo.t <= corpo.t + 0.15)) return furo;
	return corpo;
}

// Bloco de uma parte de blocos que contém um ponto local (para levar o cursor até ele).
function blocoNoPonto(part: Part, q: Vector3, n: Vector3): { bloco: Vector3, o: Orientation } {
	const dentro = q.minus(n.times(0.02)).times(2);
	const pequeno = new Vector3(Math.floor(dentro.x), Math.floor(dentro.y), Math.floor(dentro.z));
	for (const o of [Orientation.X, Orientation.Y, Orientation.Z]) {
		for (let a = 0; a <= 1; a++) for (let c = 0; c <= 1; c++) {
			const pos = pequeno.minus(RIGHT[o].times(a)).minus(UP[o].times(c));
			const b = part.blocks.getOrNull(pos);
			if (b && b.orientation == o) {
				// cursor de bloco inteiro: começa no primeiro meio-bloco da unidade
				const antes = part.blocks.getOrNull(pos.minus(FORWARD[o]));
				const inicio = antes && antes.orientation == o && (pos.dot(FORWARD[o]) % 2 != 0) ? pos.minus(FORWARD[o]) : pos;
				return { bloco: inicio, o };
			}
		}
	}
	return null;
}

// Marcador: anel nas duas pontas do furo, no referencial do furo (X = r, Y = e×r, Z = e).
function malhaMarcador(h: number, raioIn: number, raioOut: number): Mesh {
	const tris: Triangle[] = [], n = 32;
	for (const s of [1, -1]) {
		const z = s * (h + 0.03);
		for (let i = 0; i < n; i++) {
			const a1 = 2 * Math.PI * i / n, a2 = 2 * Math.PI * (i + 1) / n;
			const p = (r: number, a: number) => new Vector3(r * Math.cos(a), r * Math.sin(a), z);
			const A = p(raioIn, a1), B = p(raioOut, a1), C = p(raioOut, a2), D = p(raioIn, a2);
			for (const [x, y, w] of [[A, B, C], [A, C, D]]) { tris.push(new Triangle(x, y, w)); tris.push(new Triangle(x, w, y)); }
		}
	}
	return new Mesh(tris);
}

function quadroDoFuro(f: Furo): Tr {
	const e = f.e.normalized(), r = f.r.minus(e.times(f.r.dot(e))).normalized(), u = e.cross(r);
	return new Tr([r.x, u.x, e.x, r.y, u.y, e.y, r.z, u.z, e.z], [f.p.x, f.p.y, f.p.z]);
}
