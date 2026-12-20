// Grade8 — assistente Claude dentro da ferramenta.
// Usa o Claude de quem está usando a página (capacidade "sample" do artefato), sem chave de API.
// Fora do Claude (GitHub Pages), o painel não aparece.

declare var claude: any;

const INSTRUCOES = `Você é o assistente do Grade8, um modelador de peças compatíveis com LEGO Technic para impressão 3D.
Responda em português do Brasil, curto e direto. Faça as mudanças com as ferramentas; não peça para a pessoa clicar se você mesmo pode fazer.

Como o Grade8 funciona:
- Há uma BIBLIOTECA de peças (moldes). Cada peça é de "blocos" (grade Technic) ou uma "viga" com trechos retos e curvos.
- O ROBÔ é feito de cópias dessas peças. A primeira é a base; cada outra fica PRESA num ponto de conexão (furo ou pino) de uma peça já no robô, usando um ponto de conexão dela mesma, girada em torno do eixo desse ponto.
- Ao exportar, tudo vira um sólido só e os furos são recortados de novo.

Grade das peças de blocos (unidades de 8 mm, Y para cima):
- Cada bloco ocupa a célula (x, y, z) inteira, de x a x+1 etc. O furo/pino atravessa a célula ao longo da "orientacao" (x, y ou z).
- Uma viga Technic deitada de 5 furos: células (0,0,0) a (4,0,0) com orientacao "y" e tipo "furo_pino".
- Uma placa: várias células com orientacao "y". Uma parede de pé com furos na horizontal: orientacao "z" ou "x".
- Tipos: furo_pino, furo_cruz, pino (pino macho saindo), eixo (eixo em cruz saindo), macico, bola.
- "inteiro": false faz meio bloco (4 mm) ao longo da orientação. "arredondado": true (padrão) deixa as pontas redondas.

Ângulos úteis no encaixe: 90, 45, 53.13 e 36.87 (triângulo 3-4-5: a outra ponta cai na grade quando o trecho tem 5 furos), 22.62 e 67.38 (5-12-13).
Depois de mudar algo, diga em uma ou duas frases o que fez. Se a pessoa pedir algo impossível de imprimir ou que não encaixa em LEGO, diga.`;

class Assistente {
	private sample: any = null;
	private historico: { role: string, content: string }[] = [];
	private ocupado = false;
	private imagens = false;

	constructor(private ed: Editor) {
		if (typeof claude === "undefined" || !claude || !claude.use) return;
		claude.use("sample").then((s: any) => {
			if (!s) return;
			this.sample = s;
			if (s.limits) s.limits().then((l: any) => { this.imagens = !!(l && l.images); }).catch(() => { });
			this.montar();
		}).catch(() => { });
	}

	private montar() {
		const caixa = document.getElementById("assistente");
		caixa.hidden = false;
		const enviar = () => this.perguntar();
		document.getElementById("ia-enviar").addEventListener("click", (e) => { e.preventDefault(); enviar(); });
		document.getElementById("ia-texto").addEventListener("keydown", (e: KeyboardEvent) => {
			if (e.key == "Enter" && !e.shiftKey) { e.preventDefault(); enviar(); }
		});
		document.getElementById("ia-limpar").addEventListener("click", (e) => {
			e.preventDefault();
			this.historico = [];
			document.getElementById("ia-log").innerHTML = "";
		});
	}

	private escrever(quem: string, texto: string): HTMLElement {
		const log = document.getElementById("ia-log");
		const d = document.createElement("div");
		d.className = "ia-msg " + quem;
		d.textContent = texto;
		log.appendChild(d);
		log.scrollTop = log.scrollHeight;
		return d;
	}

	private imagemDaVista(): Blob {
		try {
			this.ed.camera.render();
			const url = this.ed.canvas.toDataURL("image/png");
			const bin = atob(url.split(",")[1]);
			const a = new Uint8Array(bin.length);
			for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
			return new Blob([a], { type: "image/png" });
		} catch (e) { return null; }
	}

	private async perguntar() {
		if (this.ocupado || !this.sample) return;
		const campo = document.getElementById("ia-texto") as HTMLTextAreaElement;
		const texto = campo.value.trim();
		if (!texto) return;
		campo.value = "";
		this.escrever("eu", texto);
		const resposta = this.escrever("ia", "Pensando…");
		this.ocupado = true;
		(document.getElementById("ia-enviar") as HTMLButtonElement).disabled = true;
		const estado = JSON.stringify(this.estado());
		const msg = (this.historico.length ? "" : INSTRUCOES + "\n\n") +
			"Estado atual do projeto (JSON):\n" + estado + "\n\nPedido: " + texto;
		const conversa = this.historico.concat([{ role: "user", content: msg }]);
		try {
			const opts: any = {
				tools: this.ferramentas(),
				onText: (r: any) => { if (r && typeof r.text == "string" && r.text) resposta.textContent = r.text; },
				cache: false
			};
			const img = this.imagens && (document.getElementById("ia-imagem") as HTMLInputElement).checked ? this.imagemDaVista() : null;
			if (img) opts.images = [img];
			const r = await this.sample(conversa, opts);
			const final = (r && r.text) || "Feito.";
			resposta.textContent = final;
			this.historico = conversa.concat([{ role: "assistant", content: final }]).slice(-12);
			if (this.historico.length && this.historico[0].role != "user") this.historico.shift();
		} catch (e) {
			const c = e && e.code;
			resposta.textContent = c == "not_granted" ? "O assistente não foi autorizado." :
				c == "rate_limited" ? "Muitos pedidos seguidos; espere um pouco e tente de novo." :
					"Não deu certo: " + ((e && e.message) || c || e);
		} finally {
			this.ocupado = false;
			(document.getElementById("ia-enviar") as HTMLButtonElement).disabled = false;
		}
	}

	// ---------- o que o Claude enxerga ----------

	private estado(): any {
		const pr = this.ed.projeto, m = this.ed.measurements;
		return {
			modo: this.ed.modo,
			peca_em_edicao: this.ed.modo == "peca" ? this.ed.moldeEditando : null,
			biblioteca: pr.moldes.map(mo => {
				const tmp = Object.assign(new Parte(), { tipo: mo.tipo, part: mo.part, viga: mo.viga });
				return {
					molde: mo.id, nome: mo.nome, tipo: mo.tipo,
					pontos: pontosDaParte(tmp, m).length,
					blocos: mo.tipo == "blocos" ? Assistente.celulas(mo.part).length : undefined,
					viga: mo.tipo == "viga" ? mo.viga : undefined
				};
			}),
			robo: pr.partes.map(p => ({
				parte: p.id, nome: p.nome, molde: p.molde,
				preso_em: p.encaixe ? {
					parte: p.encaixe.alvo,
					ponto: this.indicePonto(pr.parte(p.encaixe.alvo), v3(p.encaixe.pA)),
					ponto_da_peca: (p.encaixe as any).iB || 0,
					angulo: p.encaixe.ang, virar: p.encaixe.virar, desl_mm: p.encaixe.desl
				} : "base"
			})),
			selecionada: pr.ativa || null
		};
	}

	private indicePonto(p: Parte, pos: Vector3): number {
		if (!p) return -1;
		const l = pontosDaParte(p, this.ed.measurements);
		for (let i = 0; i < l.length; i++) if (l[i].p.minus(pos).magnitude() < 1e-6) return i;
		return -1;
	}

	// células inteiras de uma peça de blocos
	private static celulas(part: Part): any[] {
		const nomes: { [t: number]: string } = {};
		nomes[BlockType.PinHole] = "furo_pino"; nomes[BlockType.AxleHole] = "furo_cruz"; nomes[BlockType.Pin] = "pino";
		nomes[BlockType.Axle] = "eixo"; nomes[BlockType.Solid] = "macico"; nomes[BlockType.BallJoint] = "bola";
		const out: any[] = [];
		for (const pos of part.blocks.keys()) {
			const b = part.blocks.get(pos);
			const f = FORWARD[b.orientation];
			const antes = part.blocks.getOrNull(pos.minus(f));
			if (antes && antes.orientation == b.orientation && pos.dot(f) % 2 != 0) continue; // segunda metade
			const prox = part.blocks.getOrNull(pos.plus(f));
			out.push({ x: Math.floor(pos.x / 2), y: Math.floor(pos.y / 2), z: Math.floor(pos.z / 2), orientacao: ["x", "y", "z"][b.orientation], tipo: nomes[b.type], inteiro: !!(prox && prox.orientation == b.orientation), arredondado: b.rounded });
		}
		return out;
	}

	private static colocar(part: Part, c: any) {
		const o = c.orientacao == "x" ? Orientation.X : c.orientacao == "z" ? Orientation.Z : Orientation.Y;
		const tipos: any = { furo_pino: BlockType.PinHole, furo_cruz: BlockType.AxleHole, pino: BlockType.Pin, eixo: BlockType.Axle, macico: BlockType.Solid, bola: BlockType.BallJoint };
		const t = tipos[c.tipo] != null ? tipos[c.tipo] : BlockType.PinHole;
		const p = new Vector3(2 * Math.round(+c.x || 0), 2 * Math.round(+c.y || 0), 2 * Math.round(+c.z || 0));
		const r = c.arredondado !== false;
		part.placeBlockForced(p, new Block(o, t, r));
		if (c.inteiro !== false) part.placeBlockForced(p.plus(FORWARD[o]), new Block(o, t, r));
	}

	private static tirar(part: Part, c: any) {
		const p = new Vector3(2 * Math.round(+c.x || 0), 2 * Math.round(+c.y || 0), 2 * Math.round(+c.z || 0));
		for (const o of [Orientation.X, Orientation.Y, Orientation.Z]) {
			for (const q of [p, p.plus(FORWARD[o])]) {
				const b = part.blocks.getOrNull(q);
				if (b && b.orientation == o) part.blocks.remove(q);
			}
		}
	}

	private atualizar() {
		const ed = this.ed as any;
		for (const p of this.ed.projeto.partes) { p.malhaLocal = null; p.malhaViga = null; p.versao++; }
		if (this.ed.modo == "peca" && this.ed.edicao) for (const p of this.ed.edicao.partes) { p.malhaLocal = null; p.malhaViga = null; p.versao++; }
		ed.sincronizarParte();
		this.ed.updateMesh(true);
		this.ed.atualizarPaineis();
	}

	// ---------- ferramentas ----------

	private ferramentas(): any[] {
		const ed = this.ed, pr = () => ed.projeto, m = ed.measurements;
		const celula = {
			type: "object", properties: {
				x: { type: "integer" }, y: { type: "integer" }, z: { type: "integer" },
				orientacao: { type: "string", enum: ["x", "y", "z"] },
				tipo: { type: "string", enum: ["furo_pino", "furo_cruz", "pino", "eixo", "macico", "bola"] },
				inteiro: { type: "boolean" }, arredondado: { type: "boolean" }
			}, required: ["x", "y", "z", "orientacao", "tipo"]
		};
		const segmentos = {
			type: "array", items: {
				type: "object", properties: {
					tipo: { type: "string", enum: ["reta", "curva"] }, furos: { type: "integer", minimum: 1, maximum: 40 },
					angulo: { type: "number", description: "reta: giro antes do trecho; curva: quanto ela vira (graus)" }
				}, required: ["tipo", "furos", "angulo"]
			}
		};
		const exige = (c: any, msg: string) => { if (!c) throw new Error(msg); return c; };
		return [
			{
				name: "ver_pontos", description: "Lista os pontos de conexão (furos e pinos) de uma parte do robô ou de um molde da biblioteca, com o número de cada um e a posição em mm no mundo.",
				inputSchema: { type: "object", properties: { parte: { type: "integer" }, molde: { type: "integer" } } },
				execute: (a: any) => {
					let p: Parte = a.parte ? pr().parte(a.parte) : null, M = Tr.id();
					if (p) M = pr().mundo(p);
					else { const mo = exige(pr().molde(a.molde), "Parte ou molde não encontrado."); p = Object.assign(new Parte(), { tipo: mo.tipo, part: mo.part, viga: mo.viga }); }
					return pontosDaParte(p, m).map((f, i) => {
						const c = M.aplicar(f.p).times(m.technicUnit), e = M.girar(f.e);
						return { ponto: i, nome: f.nome, tipo: f.tipo, centro_mm: [+c.x.toFixed(1), +c.y.toFixed(1), +c.z.toFixed(1)], eixo: [+e.x.toFixed(2), +e.y.toFixed(2), +e.z.toFixed(2)] };
					}).slice(0, 200);
				}
			},
			{
				name: "ver_blocos", description: "Lista as células de uma peça de blocos da biblioteca.",
				inputSchema: { type: "object", properties: { molde: { type: "integer" } }, required: ["molde"] },
				execute: (a: any) => { const mo = exige(pr().molde(a.molde), "Molde não encontrado."); if (mo.tipo != "blocos") throw new Error("Não é peça de blocos."); return Assistente.celulas(mo.part).slice(0, 400); }
			},
			{
				name: "criar_peca_blocos", description: "Cria uma peça de blocos nova na biblioteca a partir de células.",
				inputSchema: { type: "object", properties: { nome: { type: "string" }, blocos: { type: "array", items: celula } }, required: ["nome", "blocos"] },
				execute: (a: any) => {
					const mo = pr().novoMolde(String(a.nome || "Peça"), "blocos", "");
					for (const c of a.blocos || []) Assistente.colocar(mo.part, c);
					this.atualizar();
					return { molde: mo.id, pontos: pontosDaParte(Object.assign(new Parte(), { tipo: "blocos", part: mo.part }), m).length };
				}
			},
			{
				name: "editar_peca_blocos", description: "Muda uma peça de blocos da biblioteca (vale para todas as cópias no robô).",
				inputSchema: { type: "object", properties: { molde: { type: "integer" }, limpar: { type: "boolean" }, adicionar: { type: "array", items: celula }, remover: { type: "array", items: { type: "object", properties: { x: { type: "integer" }, y: { type: "integer" }, z: { type: "integer" } } } }, nome: { type: "string" } }, required: ["molde"] },
				execute: (a: any) => {
					const mo = exige(pr().molde(a.molde), "Molde não encontrado.");
					if (mo.tipo != "blocos") throw new Error("Não é peça de blocos.");
					if (a.limpar) mo.part.blocks.clear();
					for (const c of a.remover || []) Assistente.tirar(mo.part, c);
					for (const c of a.adicionar || []) Assistente.colocar(mo.part, c);
					if (a.nome) mo.nome = String(a.nome);
					this.atualizar();
					return { molde: mo.id, celulas: Assistente.celulas(mo.part).length };
				}
			},
			{
				name: "criar_viga", description: "Cria uma viga com trechos retos e curvos na biblioteca.",
				inputSchema: { type: "object", properties: { nome: { type: "string" }, espessura: { type: "string", enum: ["cheia", "meia"] }, furos: { type: "string", enum: ["pino", "cruz"] }, segmentos }, required: ["nome", "segmentos"] },
				execute: (a: any) => {
					const mo = pr().novoMolde(String(a.nome || "Viga"), "viga", { tipo: "viga", espessura: a.espessura == "meia" ? "meia" : "cheia", padrao: a.furos == "cruz" ? "cruz" : "pino", furos: {}, segmentos: a.segmentos });
					this.atualizar();
					return { molde: mo.id };
				}
			},
			{
				name: "editar_viga", description: "Muda uma viga da biblioteca.",
				inputSchema: { type: "object", properties: { molde: { type: "integer" }, nome: { type: "string" }, espessura: { type: "string", enum: ["cheia", "meia"] }, furos: { type: "string", enum: ["pino", "cruz"] }, segmentos }, required: ["molde"] },
				execute: (a: any) => {
					const mo = exige(pr().molde(a.molde), "Molde não encontrado.");
					if (mo.tipo != "viga") throw new Error("Não é viga.");
					if (a.nome) mo.nome = String(a.nome);
					if (a.espessura) mo.viga.espessura = a.espessura;
					if (a.furos) mo.viga.padrao = a.furos;
					if (Array.isArray(a.segmentos) && a.segmentos.length) mo.viga.segmentos = a.segmentos;
					this.atualizar();
					return { molde: mo.id };
				}
			},
			{
				name: "copiar_do_catalogo", description: "Copia uma peça LEGO pronta do catálogo para a biblioteca. Sem 'nome', devolve a lista do catálogo.",
				inputSchema: { type: "object", properties: { nome: { type: "string" } } },
				execute: (a: any) => {
					if (!a.nome) return catalog.items.map(i => i.name);
					const it = catalog.items.filter(i => i.name.toLowerCase().trim() == String(a.nome).toLowerCase().trim())[0];
					if (!it) throw new Error("Não achei no catálogo. Chame sem nome para ver a lista.");
					const mo = pr().novoMolde(it.name.trim(), "blocos", it.string);
					this.atualizar();
					return { molde: mo.id };
				}
			},
			{
				name: "adicionar_no_robo", description: "Põe uma cópia de um molde no robô, presa no ponto 'no_ponto' da parte 'em_parte'. Se o robô estiver vazio, vira a base (sem em_parte).",
				inputSchema: { type: "object", properties: { molde: { type: "integer" }, em_parte: { type: "integer" }, no_ponto: { type: "integer" }, ponto_da_peca: { type: "integer" }, angulo: { type: "number" }, virar: { type: "boolean" }, desl_mm: { type: "number" } }, required: ["molde"] },
				execute: (a: any) => {
					const mo = exige(pr().molde(a.molde), "Molde não encontrado.");
					if (!pr().partes.length) {
						const p = pr().instanciar(mo); p.livre = Tr.id(); pr().ativa = p.id;
						this.atualizar();
						return { parte: p.id, base: true };
					}
					const alvo = exige(pr().parte(a.em_parte), "Parte 'em_parte' não encontrada.");
					const pa = pontosDaParte(alvo, m), f = exige(pa[a.no_ponto | 0], "Ponto inexistente; use ver_pontos.");
					const p = pr().instanciar(mo);
					const meus = pontosDaParte(p, m);
					const iB = Math.max(0, Math.min(meus.length - 1, a.ponto_da_peca | 0));
					const g = meus[iB];
					if (!g) { pr().partes.pop(); throw new Error("A peça não tem ponto de conexão."); }
					p.encaixe = { alvo: alvo.id, pA: arr(f.p), eA: arr(f.e), rA: arr(f.r), pB: arr(g.p), eB: arr(g.e), rB: arr(g.r), ang: +a.angulo || 0, virar: !!a.virar, desl: +a.desl_mm || 0 };
					(p.encaixe as any).iB = iB;
					pr().ativa = p.id;
					this.atualizar();
					return { parte: p.id };
				}
			},
			{
				name: "ajustar_encaixe", description: "Muda ângulo, lado, deslocamento ou o ponto da própria peça de uma parte já presa.",
				inputSchema: { type: "object", properties: { parte: { type: "integer" }, angulo: { type: "number" }, virar: { type: "boolean" }, desl_mm: { type: "number" }, ponto_da_peca: { type: "integer" } }, required: ["parte"] },
				execute: (a: any) => {
					const p = exige(pr().parte(a.parte), "Parte não encontrada.");
					const E = exige(p.encaixe, "Essa parte é a base; não está presa.");
					if (a.angulo != null) E.ang = +a.angulo;
					if (a.virar != null) E.virar = !!a.virar;
					if (a.desl_mm != null) E.desl = +a.desl_mm;
					if (a.ponto_da_peca != null) {
						const meus = pontosDaParte(p, m), g = exige(meus[a.ponto_da_peca | 0], "Ponto inexistente.");
						E.pB = arr(g.p); E.eB = arr(g.e); E.rB = arr(g.r); (E as any).iB = a.ponto_da_peca | 0;
					}
					pr().ativa = p.id;
					this.atualizar();
					return { ok: true };
				}
			},
			{
				name: "remover_do_robo", description: "Tira uma parte do robô (e o que estiver preso nela).",
				inputSchema: { type: "object", properties: { parte: { type: "integer" } }, required: ["parte"] },
				execute: (a: any) => {
					const p = exige(pr().parte(a.parte), "Parte não encontrada.");
					const fora = [p].concat(pr().dependentes(p));
					pr().partes = pr().partes.filter(q => fora.indexOf(q) < 0);
					pr().ativa = 0;
					this.atualizar();
					return { removidas: fora.length };
				}
			},
			{
				name: "abrir", description: "Mostra o robô (montagem) ou abre um molde para edição na tela.",
				inputSchema: { type: "object", properties: { modo: { type: "string", enum: ["montagem", "peca"] }, molde: { type: "integer" } }, required: ["modo"] },
				execute: (a: any) => {
					const e = ed as any;
					if (a.modo == "peca") e.editarPeca(+a.molde || (pr().moldes[0] && pr().moldes[0].id)); else e.voltarMontagem();
					return { modo: ed.modo };
				}
			}
		];
	}
}
