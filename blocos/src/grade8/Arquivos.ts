// Grade8 — salvar arquivos, zip e 3MF.
// Dentro do Claude, o download passa pela capacidade "downloads" (a página não pode
// baixar sozinha). Fora dele (GitHub Pages, arquivo local), usa um link comum.

declare var claude: any;

let downloadsClaude: any = undefined; // undefined = ainda não perguntou; null = não existe

async function obterDownloads(): Promise<any> {
	if (downloadsClaude !== undefined) {
		return downloadsClaude;
	}
	try {
		downloadsClaude = (typeof claude !== "undefined" && claude && claude.use) ? await claude.use("downloads") : null;
	} catch (e) {
		downloadsClaude = null;
	}
	return downloadsClaude;
}

function avisar(texto: string, ms = 3500) {
	let el = document.getElementById("toast");
	if (el == null) {
		return;
	}
	el.textContent = texto;
	el.classList.add("on");
	clearTimeout((avisar as any).t);
	(avisar as any).t = setTimeout(() => el.classList.remove("on"), ms);
}

async function salvarArquivo(nome: string, dados: Uint8Array | string) {
	let d = await obterDownloads();
	if (d) {
		try {
			await d.save({ filename: nome, data: dados });
			avisar("Arquivo salvo: " + nome);
		} catch (e) {
			let c = e && e.code;
			if (c == "declined") avisar("Download cancelado.");
			else if (c == "rate_limited") avisar("Já há um download aberto. Tente de novo em instantes.");
			else if (c == "host_unavailable") avisar("Este app não salva arquivos. Abra no navegador ou no computador.");
			else avisar("Não deu para salvar: " + ((e && e.message) || c || e));
		}
		return;
	}
	let blob = new Blob([dados], { type: "application/octet-stream" });
	let link = document.createElement("a");
	link.href = URL.createObjectURL(blob);
	link.download = nome;
	document.body.appendChild(link);
	link.click();
	link.remove();
	setTimeout(() => URL.revokeObjectURL(link.href), 4000);
}

function nomeDeArquivo(nome: string): string {
	let n = nome.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
	return n.length ? n : "peca";
}

// ZIP mínimo (método "store", sem compressão).
function zipSemCompressao(arquivos: [string, string | Uint8Array][]): Uint8Array {
	let enc = new TextEncoder();
	let tab = new Uint32Array(256);
	for (let n = 0; n < 256; n++) {
		let c = n;
		for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
		tab[n] = c >>> 0;
	}
	let crc = (b: Uint8Array) => {
		let c = 0xFFFFFFFF;
		for (let i = 0; i < b.length; i++) c = tab[(c ^ b[i]) & 255] ^ (c >>> 8);
		return (c ^ 0xFFFFFFFF) >>> 0;
	};
	let partes: Uint8Array[] = [], central: Uint8Array[] = [];
	let off = 0;
	for (let [nome, conteudo] of arquivos) {
		let n = enc.encode(nome);
		let d = typeof conteudo == "string" ? enc.encode(conteudo) : conteudo;
		let c = crc(d);
		let h = new DataView(new ArrayBuffer(30));
		h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint32(14, c, true);
		h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, n.length, true);
		partes.push(new Uint8Array(h.buffer), n, d);
		let ce = new DataView(new ArrayBuffer(46));
		ce.setUint32(0, 0x02014b50, true); ce.setUint16(4, 20, true); ce.setUint16(6, 20, true); ce.setUint32(16, c, true);
		ce.setUint32(20, d.length, true); ce.setUint32(24, d.length, true); ce.setUint16(28, n.length, true); ce.setUint32(42, off, true);
		central.push(new Uint8Array(ce.buffer), n);
		off += 30 + n.length + d.length;
	}
	let tamC = central.reduce((s, b) => s + b.length, 0);
	let fim = new DataView(new ArrayBuffer(22));
	fim.setUint32(0, 0x06054b50, true); fim.setUint16(8, arquivos.length, true); fim.setUint16(10, arquivos.length, true);
	fim.setUint32(12, tamC, true); fim.setUint32(16, off, true);
	let tudo = [...partes, ...central, new Uint8Array(fim.buffer)];
	let out = new Uint8Array(tudo.reduce((s, b) => s + b.length, 0));
	let p = 0;
	for (let b of tudo) { out.set(b, p); p += b.length; }
	return out;
}

// 3MF a partir dos mesmos triângulos do STL (mm, mesmo sistema de eixos).
function gerar3MF(triangulos: Triangle[], escala: number, nome: string): Uint8Array {
	let indice = new Map<string, number>();
	let vertices: string[] = [];
	let tris: string[] = [];
	let id = (v: Vector3) => {
		// mesma troca de eixos do STLExporter: (z, x, y)
		let x = +(v.z * escala).toFixed(4), y = +(v.x * escala).toFixed(4), z = +(v.y * escala).toFixed(4);
		let k = x + "," + y + "," + z;
		let i = indice.get(k);
		if (i === undefined) {
			i = vertices.length;
			indice.set(k, i);
			vertices.push(`<vertex x="${x}" y="${y}" z="${z}"/>`);
		}
		return i;
	};
	for (let t of triangulos) {
		// mesma ordem de vértices do STL (que já sai com volume positivo, normais para fora)
		let a = id(t.v1), b = id(t.v2), c = id(t.v3);
		if (a != b && b != c && a != c) {
			tris.push(`<triangle v1="${a}" v2="${b}" v3="${c}"/>`);
		}
	}
	let esc = (s: string) => s.replace(/[&<>"']/g, ch => "&#" + ch.charCodeAt(0) + ";");
	let modelo = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="pt-BR" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
<metadata name="Title">${esc(nome)}</metadata><metadata name="Application">Grade8</metadata>
<resources><object id="1" type="model" name="${esc(nome)}"><mesh><vertices>${vertices.join("")}</vertices><triangles>${tris.join("")}</triangles></mesh></object></resources>
<build><item objectid="1"/></build></model>`;
	let tipos = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`;
	let rels = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`;
	return zipSemCompressao([["[Content_Types].xml", tipos], ["_rels/.rels", rels], ["3D/3dmodel.model", modelo]]);
}

// Guarda a peça e as medidas neste navegador (some ao limpar os dados do site).
const CHAVE_LOCAL = "grade8:blocos:v1";

function guardarLocal(dados: any) {
	try { localStorage.setItem(CHAVE_LOCAL, JSON.stringify(dados)); } catch (e) { }
}

function lerLocal(): any {
	try { return JSON.parse(localStorage.getItem(CHAVE_LOCAL) || "null"); } catch (e) { return null; }
}
