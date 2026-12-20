enum MouseMode {
	None,
	Manipulate,
	Translate,
	Rotate
}

class Editor {
	camera: Camera;
	partRenderer: MeshRenderer;
	partNormalDepthRenderer: NormalDepthRenderer;
	contourEffect: ContourPostEffect;
	wireframeRenderer: WireframeRenderer;
	part: Part;
	canvas: HTMLCanvasElement;

	// Grade8: projeto com várias partes
	projeto: Projeto;
	motor: Motor = new Motor();
	othersRenderer: MeshRenderer;
	alvo: { parte: number, furo: Furo } = null;
	vendoFinal = false;
	uniao: any = null;
	uniaoChave = "";
	caixaMundo: [Vector3, Vector3] = null;
	furoVigaEscolhido = 0;

	// modos: "montagem" (robô feito de cópias das peças) e "peca" (edita uma peça da biblioteca sozinha)
	modo: "montagem" | "peca" = "montagem";
	moldeEditando = 0;
	edicao: Projeto = null;
	armado = 0;                // peça da biblioteca esperando um ponto de conexão
	selRenderer: MeshRenderer;
	pontosRenderer: MeshRenderer;
	inicioToque: [number, number] = null;
	agarrou = false;

	translation: Vector3 = new Vector3(0, 0, 0);
	center: Vector3;
	rotationX: number = 45;
	rotationY: number = -20;
	zoom: number = 5;
	zoomStep = 0.9;

	mouseMode = MouseMode.None;
	lastMousePosition: [number, number];

	handles: Handles;

	editorState: EditorState;

	style: RenderStyle = RenderStyle.Contour;

	measurements: Measurements = new Measurements();
	previousMousePostion: [number, number];

	constructor() {
		// Grade8: o projeto vem do endereço (#g8=... ou #part=...), senão da última sessão
		// neste navegador, senão começa com uma Beam 7. Só o "#" do endereço é usado.
		var salvo = lerLocal();
		if (salvo && salvo.medidas) {
			for (var chave in salvo.medidas) {
				if (chave in this.measurements && isFinite(salvo.medidas[chave])) {
					this.measurements[chave] = salvo.medidas[chave];
				}
			}
			this.measurements.enforceConstraints();
		}
		this.projeto = Editor.projetoDoEndereco();
		if (this.projeto == null && salvo) {
			try {
				if (salvo.projeto) this.projeto = Projeto.deJSON(salvo.projeto);
				else if (typeof salvo.peca == "string" && salvo.peca.length) this.projeto = Editor.projetoSimples(salvo.peca, salvo.nome || "");
			} catch (e) { this.projeto = null; }
		}
		if (this.projeto == null) {
			this.projeto = Editor.projetoSimples(catalog.items.filter(i => i.name == "Beam 7")[0].string, "Beam 7");
		}
		this.setName(this.projeto.nome);
		this.sincronizarParte();

		this.displayMeasurements();
		
		this.editorState = new EditorState();

		this.canvas = document.getElementById('canvas') as HTMLCanvasElement;
		this.canvas.tabIndex = 0;
		this.camera = new Camera(this.canvas);
		
		this.partRenderer = new MeshRenderer();
		this.partRenderer.color = new Vector3(0.60, 0.74, 0.67);
		this.camera.renderers.push(this.partRenderer);

		this.othersRenderer = new MeshRenderer();
		this.othersRenderer.color = new Vector3(0.70, 0.71, 0.73);
		this.camera.renderers.push(this.othersRenderer);

		this.pontosRenderer = new MeshRenderer();
		this.pontosRenderer.color = new Vector3(0.1, 0.75, 0.45);
		this.pontosRenderer.setMesh(new Mesh([]));
		this.camera.renderers.push(this.pontosRenderer);

		this.selRenderer = new MeshRenderer();
		this.selRenderer.color = new Vector3(1.0, 0.55, 0.1);
		this.selRenderer.setMesh(new Mesh([]));
		this.camera.renderers.push(this.selRenderer);

		this.wireframeRenderer = new WireframeRenderer();
		this.wireframeRenderer.enabled = false;
		this.camera.renderers.push(this.wireframeRenderer);

		this.partNormalDepthRenderer = new NormalDepthRenderer();
		this.camera.renderers.push(this.partNormalDepthRenderer);

		this.contourEffect = new ContourPostEffect();
		this.camera.renderers.push(this.contourEffect);

		this.handles = new Handles(this.camera);
		this.camera.renderers.push(this.handles);

		this.center = Vector3.zero();
		this.updateMesh(true);
		this.camera.size = this.zoom;
		this.camera.render();

		this.canvas.style.touchAction = "none";
		this.canvas.addEventListener("pointerdown", (event: PointerEvent) => this.onPointerDown(event));
		this.canvas.addEventListener("pointerup", (event: PointerEvent) => this.onPointerUp(event));
		this.canvas.addEventListener("pointercancel", (event: PointerEvent) => this.onPointerUp(event));
		this.canvas.addEventListener("pointermove", (event: PointerEvent) => this.onPointerMove(event));
		this.canvas.addEventListener("contextmenu", (event: Event) => event.preventDefault());
		this.canvas.addEventListener("wheel", (event: WheelEvent) => this.onScroll(event));
		window.addEventListener("keydown", (event: KeyboardEvent) => this.onKeydown(event));
		document.getElementById("clear").addEventListener("click", (event: MouseEvent) => this.clear());
		document.getElementById("share").addEventListener("click", (event: MouseEvent) => this.share());
		document.getElementById("save-stl").addEventListener("click", (event: MouseEvent) => this.saveSTL());
		document.getElementById("save-studio").addEventListener("click", (event: MouseEvent) => this.saveStudioPart());
		document.getElementById("save-3mf").addEventListener("click", (event: MouseEvent) => this.save3MF());
		document.getElementById("paste-code").addEventListener("click", (event: MouseEvent) => this.pasteCode());
		window.addEventListener("hashchange", () => this.loadFromAddress());
		document.getElementById("remove").addEventListener("click", (event: MouseEvent) => this.remove());
		document.getElementById("style").addEventListener("change", (event: MouseEvent) => this.setRenderStyle(parseInt((event.srcElement as HTMLSelectElement).value)));
        window.addEventListener("resize", (e: Event) => this.camera.onResize());
		document.getElementById("applymeasurements").addEventListener("click", (event: MouseEvent) => this.applyMeasurements());
		document.getElementById("resetmeasurements").addEventListener("click", (event: MouseEvent) => this.resetMeasurements());

		this.initializeEditor("type", (typeName: string) => this.setType(typeName));
		this.initializeEditor("orientation", (orientationName: string) => this.setOrientation(orientationName));
		this.initializeEditor("size", (sizeName: string) => this.setSize(sizeName));
		this.initializeEditor("rounded", (roundedName: string) => this.setRounded(roundedName));

		document.getElementById("blockeditor").addEventListener("toggle", (event: MouseEvent) => this.onNodeEditorClick(event));

		this.getNameTextbox().addEventListener("change", (event: Event) => this.onPartNameChange(event));
		this.getNameTextbox().addEventListener("keyup", (event: Event) => this.onPartNameChange(event));

		this.iniciarPainelPartes();
		this.atualizarPaineis();
		new Assistente(this);
	}

	private onNodeEditorClick(event: MouseEvent) {
		this.atualizarCursor();
		this.camera.render();
	}

	private async saveSTL() {
		const r = await this.pecaUnida();
		if (r) salvarArquivo(nomeDeArquivo(this.getName()) + ".stl", stlDaUniao(r, this.getName()));
	}

	private async save3MF() {
		const r = await this.pecaUnida();
		if (r) salvarArquivo(nomeDeArquivo(this.getName()) + ".3mf", tdmfDaUniao(r, this.getName()));
	}

	private async saveStudioPart() {
		const r = await this.pecaUnida();
		if (!r) return;
		let arquivo = nomeDeArquivo(this.getName()) + ".part";
		salvarArquivo(arquivo, StudioPartExporter.conteudoDoProjeto(this.vista(), trianglesDaUniao(r, this.measurements.technicUnit), this.getName(), arquivo));
	}

	// Une todas as partes e recorta os furos (no motor JSCAD). Guarda o resultado até a próxima mudança.
	public async pecaUnida(): Promise<any> {
		const v = this.vista();
		const chave = this.modo + v.codigo() + "|" + JSON.stringify(perfilDoEditor(this.measurements)) + "|" + this.measurements.edgeMargin;
		if (this.uniao && this.uniaoChave == chave) return this.uniao;
		if (!v.partes.some(p => p.tipo == "viga" || p.part.blocks.any())) {
			avisar("A peça está vazia.");
			return null;
		}
		this.status("Unindo as partes e recortando os furos…");
		const { pedido, transferir } = pedidoDeUniao(v, this.measurements);
		try {
			const r = await this.motor.chamar(pedido, transferir);
			this.uniao = r;
			this.uniaoChave = chave;
			this.status("Peça unida: " + Math.round(r.volume) + " mm³ (" + (r.volume * 1.24 / 1000).toFixed(1) + " g em PLA maciço), calculada em " + (r.ms / 1000).toFixed(1) + " s." +
				(r.abertas ? " Atenção: a malha ficou com " + r.abertas + " aresta(s) solta(s); o Bambu Studio costuma consertar sozinho ao importar." : ""));
			return r;
		} catch (e) {
			this.status("");
			avisar("Não consegui unir as partes: " + (e && e.message || e), 6000);
			return null;
		}
	}

	private status(texto: string) {
		const el = document.getElementById("status-peca");
		if (el) el.textContent = texto;
	}



	private static projetoSimples(codigo: string, nome: string): Projeto {
		const pr = new Projeto();
		pr.nome = nome;
		const p = pr.novaBlocos(nome || "Peça 1", codigo);
		pr.ativa = p.id;
		return pr;
	}

	private static projetoDoTexto(texto: string): Projeto {
		texto = texto.trim().replace(/^.*#/, "").replace(/^\?/, "");
		if (!texto.length) return null;
		const g = texto.match(/(?:^|&)g8=([^&]+)/);
		if (g) return Projeto.deCodigo(g[1]);
		const p = new URLSearchParams(texto.indexOf("=") >= 0 ? texto : "part=" + texto);
		if (!p.has("part")) return null;
		const pr = Editor.projetoSimples(p.get("part"), p.get("name") || "");
		if (!pr.partes[0].part.blocks.any()) throw new Error("vazia");
		return pr;
	}

	private static projetoDoEndereco(): Projeto {
		try {
			const h = location.hash || "";
			if (h.length > 1) return Editor.projetoDoTexto(h);
			const q = new URLSearchParams(location.search);
			if (q.has("part")) return Editor.projetoSimples(q.get("part"), q.get("name") || "");
		} catch (e) { }
		return null;
	}

	public codigoDaPeca(): string {
		this.projeto.nome = this.getNameTextbox().value.trim();
		return this.projeto.codigo();
	}

	public escreverEndereco() {
		try {
			history.replaceState(null, "", "#" + this.codigoDaPeca());
		} catch (e) { }
	}

	public loadFromAddress() {
		const h = (location.hash || "").replace(/^#/, "");
		if (!h.length || h == this.codigoDaPeca()) return;
		try {
			const pr = Editor.projetoDoTexto(h);
			if (pr) this.trocarProjeto(pr);
		} catch (err) {
			avisar("Esse código de peça não é válido.");
		}
	}

	public trocarProjeto(pr: Projeto) {
		this.projeto = pr;
		this.modo = "montagem";
		this.edicao = null;
		this.armado = 0;
		this.alvo = null;
		this.vendoFinal = false;
		this.setName(pr.nome);
		this.sincronizarParte();
		this.updateMesh(true);
		this.atualizarPaineis();
	}

	private pasteCode() {
		let texto = (document.getElementById("part-code") as HTMLInputElement).value.trim();
		if (!texto.length) {
			avisar("Cole um código de peça no campo acima.");
			return;
		}
		try {
			const pr = Editor.projetoDoTexto(texto);
			if (!pr) throw new Error("inválido");
			this.trocarProjeto(pr);
			avisar("Peça carregada.");
		} catch (err) {
			avisar("Esse código de peça não é válido.");
		}
	}

	public guardar() {
		let medidas: { [k: string]: number } = {};
		let padrao = DEFAULT_MEASUREMENTS as any;
		for (let m of NAMED_MEASUREMENTS) {
			let k = (m as any).name;
			if (this.measurements[k] != padrao[k]) medidas[k] = this.measurements[k];
		}
		this.projeto.nome = this.getNameTextbox().value.trim();
		guardarLocal({ projeto: this.projeto.paraJSON(), medidas: medidas });
		let campo = document.getElementById("part-code") as HTMLInputElement;
		if (campo && document.activeElement != campo) campo.value = this.codigoDaPeca();
		this.escreverEndereco();
	}

	private initializeEditor(elementId: string, onchange: (value: string) => void) {
		var element = document.getElementById(elementId);
		for (var i = 0; i < element.children.length; i++) {
			var child = element.children[i];
			if (child.tagName.toLowerCase() == "label") {				
				child.addEventListener("click", (event: Event) => onchange(((event.target as HTMLElement).previousElementSibling as HTMLInputElement).value));
			}
		}
	}

	private clear() {
		if (!this.podeEditarBlocos()) return;
		this.part.blocks.clear();
		this.updateMesh();
	}

	private share() {
		let codigo = this.codigoDaPeca();
		this.escreverEndereco();
		let ok = () => avisar("Código copiado. Cole no campo \"Código da peça\" para abrir de novo.");
		if (navigator.clipboard && navigator.clipboard.writeText) {
			navigator.clipboard.writeText(codigo).then(ok, () => this.mostrarCodigo());
		} else {
			this.mostrarCodigo();
		}
	}

	private mostrarCodigo() {
		let campo = document.getElementById("part-code") as HTMLInputElement;
		campo.value = this.codigoDaPeca();
		campo.focus();
		campo.select();
		avisar("Copie o código selecionado no campo.");
	}

	private remove() {
		if (!this.podeEditarBlocos()) return;
		this.part.clearBlock(this.handles.getSelectedBlock(), this.editorState.orientation);
		if (this.editorState.fullSize) {
			this.part.clearBlock(this.handles.getSelectedBlock().plus(FORWARD[this.editorState.orientation]), this.editorState.orientation);
		}
		this.updateMesh();
	}

	private setType(typeName: string) {
		this.editorState.type = BLOCK_TYPE[typeName];
		this.updateBlock();
	}

	private setOrientation(orientatioName: string) {
		this.editorState.orientation = ORIENTATION[orientatioName];
		this.handles.setMode(this.editorState.fullSize, this.editorState.orientation);
		this.updateBlock();
	}

	private setSize(sizeName: string) {
		this.editorState.fullSize = sizeName == "full";
		this.handles.setMode(this.editorState.fullSize, this.editorState.orientation);
		this.camera.render();
	}

	private setRounded(roundedName: string) {
		this.editorState.rounded = roundedName == "true";
		this.updateBlock();
	}

	private setRenderStyle(style: RenderStyle) {
		this.style = style;
		this.partNormalDepthRenderer.enabled = style == RenderStyle.Contour;
		this.contourEffect.enabled = style == RenderStyle.Contour;
		this.partRenderer.enabled = style != RenderStyle.Wireframe;
		this.othersRenderer.enabled = style != RenderStyle.Wireframe;
		this.wireframeRenderer.enabled = style == RenderStyle.SolidWireframe || style == RenderStyle.Wireframe;
		this.updateMesh();
	}

	private updateBlock() {
		if (!this.podeEditarBlocos()) return;
		this.part.placeBlockForced(this.handles.getSelectedBlock(), new Block(this.editorState.orientation, this.editorState.type, this.editorState.rounded));
		if (this.editorState.fullSize) {
			this.part.placeBlockForced(this.handles.getSelectedBlock().plus(FORWARD[this.editorState.orientation]),
				new Block(this.editorState.orientation, this.editorState.type, this.editorState.rounded));
		}
		this.updateMesh();
	}

	public updateMesh(center = false) {
		const pr = this.vista(), ativa = pr.ativaParte();
		const M = ativa ? pr.mundo(ativa) : Tr.id();
		this.vendoFinal = false;
		let local: Mesh = new Mesh([]);
		if (ativa && ativa.tipo == "blocos") {
			local = new PartMeshGenerator(ativa.part, this.measurements).getMesh();
			ativa.malhaLocal = local;
		} else if (ativa) {
			local = this.malhaDe(ativa);
		}
		this.guardar();
		this.uniao = null;
		this.status("");

		const M4 = M.matrix4();
		this.partRenderer.transform = M4;
		this.wireframeRenderer.transform = M4;
		this.partRenderer.setMesh(local);
		if (this.wireframeRenderer.enabled) this.wireframeRenderer.setMesh(local);

		const outros: Triangle[] = [];
		const todos: Triangle[] = transformarMalha(local, M);
		for (const p of pr.partes) {
			if (p === ativa) continue;
			for (const t of transformarMalha(this.malhaDe(p), pr.mundo(p))) { outros.push(t); todos.push(t); }
		}
		this.othersRenderer.transform = Matrix4.getIdentity();
		this.partNormalDepthRenderer.transform = Matrix4.getIdentity();
		this.othersRenderer.setMesh(new Mesh(outros));
		this.partNormalDepthRenderer.setMesh(new Mesh(todos));
		this.caixaMundo = Editor.caixa(todos);

		this.handles.setFrame(M4);
		this.atualizarCursor();
		this.atualizarBotaoFinal();
		this.atualizarMarcadores();

		const newCenter = (center && this.caixaMundo ? this.caixaMundo[0].plus(this.caixaMundo[1]).times(0.5) : this.centroDaAtiva()).times(-1);
		if (center) {
			this.ajustarZoom();
			this.translation = Vector3.zero();
		} else {
			this.translation = this.translation.plus(this.getRotation().transformDirection(this.center.minus(newCenter)));
		}
		this.center = newCenter;
		this.updateTransform();
		this.handles.updateTransforms();
		this.camera.render();
	}

	// Grade8: enquadra a peça inteira, também em tela estreita (celular em pé).
	private ajustarZoom() {
		if (!this.caixaMundo) {
			return;
		}
		const [a, b] = this.caixaMundo;
		const tamanho = Math.max(b.x - a.x, b.y - a.y, b.z - a.z);
		let proporcao = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight);
		this.zoom = Math.max(3, tamanho * 1.15 + 1) / Math.min(1, proporcao);
		this.camera.size = this.zoom;
	}

	private getRotation(): Matrix4 {
		return Matrix4.getRotation(new Vector3(0, this.rotationX, this.rotationY));
	}

	private updateTransform() {
		this.camera.transform = 
			Matrix4.getTranslation(this.center)
			.times(this.getRotation())
			.times(Matrix4.getTranslation(this.translation.plus(new Vector3(0, 0, -15))));
	}

	// Grade8: ponteiro (mouse, caneta e toque). Um dedo: puxa as setas ou gira; dois dedos: zoom e arrastar.
	private toques = new Map<number, [number, number]>();
	private distanciaPinca = 0;
	private centroPinca: [number, number] = [0, 0];

	private onPointerDown(event: PointerEvent) {
		if (event.isPrimary) { this.inicioToque = [event.clientX, event.clientY]; this.agarrou = false; }
		if (event.pointerType == "mouse") {
			this.onMouseDown(event);
			return;
		}
		this.canvas.focus();
		try { this.canvas.setPointerCapture(event.pointerId); } catch (e) { }
		this.toques.set(event.pointerId, [event.clientX, event.clientY]);
		if (this.toques.size == 1) {
			if (this.handles.visible && this.handles.onMouseDown(event)) {
				this.mouseMode = MouseMode.Manipulate;
				this.agarrou = true;
			} else {
				this.mouseMode = MouseMode.Rotate;
			}
			this.previousMousePostion = [event.clientX, event.clientY];
		} else if (this.toques.size == 2) {
			this.agarrou = true;
			this.handles.onMouseUp();
			this.mouseMode = MouseMode.Translate;
			let [a, b] = Array.from(this.toques.values());
			this.distanciaPinca = Math.hypot(a[0] - b[0], a[1] - b[1]);
			this.centroPinca = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
		}
		event.preventDefault();
	}

	private onPointerUp(event: PointerEvent) {
		const ehClique = event.isPrimary && this.inicioToque && !this.agarrou && this.mouseMode != MouseMode.Manipulate
			&& Math.hypot(event.clientX - this.inicioToque[0], event.clientY - this.inicioToque[1]) < 7
			&& (event.pointerType != "mouse" || (event.button == 0 && !event.shiftKey && !event.ctrlKey));
		if (event.pointerType != "mouse" && this.toques.size > 1) this.agarrou = true;
		this.inicioToque = null;
		if (ehClique) setTimeout(() => this.clicar(event), 0);
		if (event.pointerType == "mouse") {
			this.onMouseUp(event);
			return;
		}
		this.toques.delete(event.pointerId);
		if (this.toques.size == 0) {
			this.onMouseUp(event);
		} else {
			this.mouseMode = MouseMode.None;
		}
	}

	private onPointerMove(event: PointerEvent) {
		if (event.pointerType == "mouse") {
			this.onMouseMove(event);
			return;
		}
		if (!this.toques.has(event.pointerId)) {
			return;
		}
		this.toques.set(event.pointerId, [event.clientX, event.clientY]);
		if (this.toques.size >= 2 && this.mouseMode == MouseMode.Translate) {
			let [a, b] = Array.from(this.toques.values());
			let d = Math.hypot(a[0] - b[0], a[1] - b[1]);
			let c: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
			if (this.distanciaPinca > 0 && d > 0) {
				this.zoom = clamp(0.5, 60, this.zoom * this.distanciaPinca / d);
				this.camera.size = this.zoom;
			}
			this.translation = this.translation.plus(new Vector3(c[0] - this.centroPinca[0], -(c[1] - this.centroPinca[1]), 0).times(this.camera.size / this.canvas.clientHeight));
			this.distanciaPinca = d;
			this.centroPinca = c;
			this.updateTransform();
			this.camera.render();
		} else if (this.mouseMode == MouseMode.Rotate) {
			let dx = event.clientX - this.previousMousePostion[0];
			let dy = event.clientY - this.previousMousePostion[1];
			this.previousMousePostion = [event.clientX, event.clientY];
			this.rotationX -= dx * 0.6;
			this.rotationY = clamp(-90, 90, this.rotationY - dy * 0.6);
			this.updateTransform();
			this.camera.render();
		} else if (this.mouseMode == MouseMode.Manipulate) {
			this.handles.onMouseMove(event);
		}
		event.preventDefault();
	}

	private onMouseDown(event: MouseEvent) {
		this.canvas.focus();
		const {ctrlKey, shiftKey} = event;
		if (event.button === 0 && !ctrlKey && !shiftKey) {
			if (this.handles.visible && this.handles.onMouseDown(event)) {
				this.mouseMode = MouseMode.Manipulate;
				this.agarrou = true;
			} else {
				// Grade8: arrastar com o botão esquerdo também gira a vista
				this.mouseMode = MouseMode.Rotate;
			}
		} else if (event.button === 1 || shiftKey) {
			this.mouseMode = MouseMode.Translate;
			this.previousMousePostion = [event.clientX, event.clientY];
		} else if (event.button === 2 || ctrlKey) {
			this.mouseMode = MouseMode.Rotate;
		}
		event.preventDefault();
	}

	private onMouseUp(event: MouseEvent) {
		this.mouseMode = MouseMode.None;
		this.handles.onMouseUp();
		event.preventDefault();
	}

	private onMouseMove(event: MouseEvent) {
		switch (this.mouseMode) {
			case MouseMode.None:
			case MouseMode.Manipulate:
				this.handles.onMouseMove(event);
				break;
			case MouseMode.Translate:
				this.translation = this.translation.plus(new Vector3(event.clientX - this.previousMousePostion[0], -(event.clientY - this.previousMousePostion[1]), 0).times(this.camera.size / this.canvas.clientHeight));
				this.previousMousePostion = [event.clientX, event.clientY];
				this.updateTransform();
				this.camera.render();
				break;
			case MouseMode.Rotate:
				this.rotationX -= event.movementX * 0.6;
				this.rotationY = clamp(-90, 90, this.rotationY - event.movementY * 0.6);
				
				this.updateTransform();
				this.camera.render();
				break;
		}
	}

	private onScroll(event: WheelEvent) {
		this.zoom *= event.deltaY < 0 ? this.zoomStep : 1 / this.zoomStep;
		this.camera.size = this.zoom;
		this.camera.render();
	}

	private onKeydown(event: KeyboardEvent) {
		const keyActions: { [key: string]: () => void } = {
			'1': () => this.setType('pinhole'),
			'2': () => this.setType('axlehole'),
			'3': () => this.setType('pin'),
			'4': () => this.setType('axle'),
			'5': () => this.setType('solid'),
			'6': () => this.setType('balljoint'),
			'y': () => this.setOrientation('y'),
			'z': () => this.setOrientation('z'),
			'x': () => this.setOrientation('x'),
			'PageUp': () => this.handles.move(new Vector3(0, 1, 0)),
			'PageDown': () => this.handles.move(new Vector3(0, -1, 0)),
			'ArrowLeft': () => this.handles.move(new Vector3(0, 0, 1)),
			'ArrowRight': () => this.handles.move(new Vector3(0, 0, -1)),
			'ArrowUp': () => this.handles.move(new Vector3(-1, 0, 0)),
			'ArrowDown': () => this.handles.move(new Vector3(1, 0, 0)),
			'Backspace': () => this.remove(),
			'Delete': () => this.remove(),
		};

		if (event.key in keyActions && document.activeElement == this.canvas && this.podeEditarBlocos()) {
			keyActions[event.key]();
		}
	}
	private displayMeasurements() {
		for (var namedMeasurement of NAMED_MEASUREMENTS) {
			namedMeasurement.applyToDom(this.measurements);
		}
	}

	public applyMeasurements() {
		for (var namedMeasurement of NAMED_MEASUREMENTS) {
			namedMeasurement.readFromDOM(this.measurements);
		}
		this.measurements.enforceConstraints();
		this.displayMeasurements();
		this.limparCaches();
		this.updateMesh();
	}

	private resetMeasurements() {
		this.measurements = new Measurements();
		this.displayMeasurements();
		this.limparCaches();
		this.updateMesh();
	}

	public getNameTextbox(): HTMLInputElement {
		return document.getElementById('partName') as HTMLInputElement;
	}

	public getName(): string {
		var name = this.getNameTextbox().value.trim();
		if (name.length == 0) {
			name = 'peca';
		}
		return name;
	}

	private onPartNameChange(event: Event) {
		var name = this.getNameTextbox().value.trim();
		this.projeto.nome = name;
		document.title = name.length == 0 ? 'Grade8 · Blocos' : name + ' · Grade8';
		this.guardar();
	}

	public setName(name: string) {
		document.title = name.length == 0 ? 'Grade8 · Blocos' : name + ' · Grade8';
		this.getNameTextbox().value = name;
		if (this.projeto) this.projeto.nome = name;
	}

	// ===================== Grade8: biblioteca e montagem =====================

	// O que está na tela: o robô (montagem) ou uma peça sozinha (edição).
	public vista(): Projeto {
		return this.modo == "peca" && this.edicao ? this.edicao : this.projeto;
	}

	private podeEditarBlocos(): boolean {
		if (this.modo != "peca") return false;
		const a = this.vista().ativaParte();
		return !!a && a.tipo == "blocos";
	}

	private sincronizarParte() {
		const a = this.vista().ativaParte();
		if (a) this.vista().ativa = a.id;
		this.part = a && a.tipo == "blocos" ? a.part : new Part();
	}

	private limparCaches() {
		for (const pr of [this.projeto, this.edicao]) if (pr) for (const p of pr.partes) { p.malhaLocal = null; p.malhaViga = null; }
	}

	private malhaDe(p: Parte): Mesh {
		if (p.tipo == "blocos") {
			if (!p.malhaLocal) p.malhaLocal = new PartMeshGenerator(p.part, this.measurements).getMesh();
			return p.malhaLocal;
		}
		if (!p.malhaViga) this.pedirViga(p);
		return p.malhaViga || new Mesh([]);
	}

	private pedirViga(p: Parte) {
		if (p.pedindoViga) return;
		p.pedindoViga = true;
		const versao = p.versao;
		const t = espessuraViga(p.viga, this.measurements);
		const spec = JSON.parse(JSON.stringify(p.viga));
		spec.espessura = t;
		this.motor.chamar({ tipo: "viga", spec, pf: perfilDoEditor(this.measurements) }).then((r: any) => {
			p.pedindoViga = false;
			p.malhaViga = malhaDaViga(r.vert, r.tri, t);
			if (versao != p.versao) { p.malhaViga = null; this.pedirViga(p); }
			if (this.vista().partes.indexOf(p) >= 0) this.updateMesh();
		}, (e: any) => {
			p.pedindoViga = false;
			avisar("Não consegui desenhar a viga: " + (e && e.message || e), 6000);
		});
	}

	private static caixa(tris: Triangle[]): [Vector3, Vector3] {
		if (!tris.length) return null;
		let a = [Infinity, Infinity, Infinity], b = [-Infinity, -Infinity, -Infinity];
		for (const t of tris) for (const v of [t.v1, t.v2, t.v3]) {
			a = [Math.min(a[0], v.x), Math.min(a[1], v.y), Math.min(a[2], v.z)];
			b = [Math.max(b[0], v.x), Math.max(b[1], v.y), Math.max(b[2], v.z)];
		}
		return [v3(a), v3(b)];
	}

	private centroDaAtiva(): Vector3 {
		const pr = this.vista(), a = pr.ativaParte();
		if (!a) return this.caixaMundo ? this.caixaMundo[0].plus(this.caixaMundo[1]).times(0.5) : Vector3.zero();
		const M = pr.mundo(a);
		if (a.tipo == "blocos") {
			if (!a.part.blocks.any()) return M.aplicar(Vector3.zero());
			return M.aplicar(a.part.getCenter().times(0.5));
		}
		const f = furosDaViga(a);
		return M.aplicar(f[Math.floor(f.length / 2)].p);
	}

	private atualizarCursor() {
		const aberto = (document.getElementById("blockeditor") as HTMLDetailsElement).open;
		this.handles.visible = this.podeEditarBlocos() && aberto && !this.vendoFinal;
	}

	// ---------- marcadores dos pontos de conexão ----------

	private atualizarMarcadores() {
		const pr = this.vista(), m = this.measurements;
		const ringsDe = (lista: { parte: Parte, ponto: Ponto }[], rin: number, rout: number) => {
			const tris: Triangle[] = [];
			for (const { parte, ponto } of lista) {
				const W = pr.mundo(parte).vezes(quadroDoFuro(ponto));
				for (const t of transformarMalha(malhaMarcador(ponto.h, rin, rout), W)) tris.push(t);
			}
			return new Mesh(tris);
		};
		// todos os pontos, enquanto uma peça espera onde entrar
		if (this.modo == "montagem" && this.armado && !this.vendoFinal) {
			const todos: { parte: Parte, ponto: Ponto }[] = [];
			for (const p of pr.partes) for (const f of pontosDaParte(p, m)) todos.push({ parte: p, ponto: f });
			this.pontosRenderer.setMesh(ringsDe(todos, 0.3, 0.42));
		} else {
			this.pontosRenderer.setMesh(new Mesh([]));
		}
		// o ponto onde a peça selecionada está presa
		const a = pr.ativaParte();
		if (this.modo == "montagem" && a && a.encaixe && !this.vendoFinal) {
			const alvo = pr.parte(a.encaixe.alvo);
			if (alvo) {
				const f: Ponto = { p: v3(a.encaixe.pA), e: v3(a.encaixe.eA), r: v3(a.encaixe.rA), nome: "", h: 0.5, tipo: "pino" };
				this.selRenderer.setMesh(ringsDe([{ parte: alvo, ponto: f }], 0.44, 0.56));
				return;
			}
		}
		this.selRenderer.setMesh(new Mesh([]));
	}

	// ---------- clique / toque ----------

	private clicar(event: MouseEvent) {
		const raio = this.camera.getScreenToWorldRay(event);
		const pr = this.vista();
		const ac = escolher(raio, pr, (p) => this.malhaDe(p), this.measurements);
		if (this.vendoFinal) return;
		if (this.modo == "peca") {
			if (!ac || ac.parte.tipo != "blocos") return;
			let alvo: { bloco: Vector3, o: Orientation } = null;
			if (ac.ponto && ac.ponto.bloco) alvo = { bloco: ac.ponto.bloco, o: ac.ponto.o };
			else if (ac.local) alvo = blocoNoPonto(ac.parte.part, ac.local, raioLocal(raio, pr.mundo(ac.parte)).direction.times(-1));
			if (alvo) this.levarCursor(alvo.bloco, alvo.o);
			return;
		}
		// montagem
		if (this.armado) {
			if (ac && ac.ponto) { this.adicionarEm(ac.parte, ac.ponto); return; }
			avisar("Toque num furo ou pino do robô (os anéis verdes).");
			return;
		}
		if (ac) this.selecionarCopia(ac.parte.id);
		else this.selecionarCopia(0);
	}

	private levarCursor(bloco: Vector3, o: Orientation) {
		this.editorState.orientation = o;
		const r = document.getElementById(["x", "y", "z"][o]) as HTMLInputElement;
		if (r) r.checked = true;
		this.handles.setMode(this.editorState.fullSize, o, false);
		this.handles.setSelectedBlock(bloco);
		this.camera.render();
	}

	// ---------- montagem ----------

	private selecionarCopia(id: number) {
		this.projeto.ativa = id;
		this.updateMesh();
		this.atualizarPaineis();
	}

	private armar(moldeId: number) {
		const m = this.projeto.molde(moldeId);
		if (!m) return;
		if (!this.projeto.partes.length) {
			// primeira peça do robô: vira a base, solta na origem
			const p = this.projeto.instanciar(m);
			p.livre = Tr.id();
			this.projeto.ativa = p.id;
			this.armado = 0;
			this.updateMesh(true);
			this.atualizarPaineis();
			avisar("\"" + m.nome + "\" é a base do robô. Agora adicione outras peças nos furos dela.");
			return;
		}
		this.armado = this.armado == moldeId ? 0 : moldeId;
		this.projeto.ativa = 0;
		this.updateMesh();
		this.atualizarPaineis();
	}

	private adicionarEm(alvo: Parte, ponto: Ponto) {
		const m = this.projeto.molde(this.armado);
		if (!m) return;
		const p = this.projeto.instanciar(m);
		const meus = pontosDaParte(p, this.measurements);
		if (!meus.length) {
			this.projeto.partes.splice(this.projeto.partes.indexOf(p), 1);
			avisar("Essa peça não tem nenhum furo ou pino para encaixar. Edite a peça e ponha um.");
			return;
		}
		const f = meus[0];
		p.encaixe = { alvo: alvo.id, pA: arr(ponto.p), eA: arr(ponto.e), rA: arr(ponto.r), pB: arr(f.p), eB: arr(f.e), rB: arr(f.r), ang: 0, virar: false, desl: 0 };
		(p.encaixe as any).iB = 0;
		this.armado = 0;
		this.projeto.ativa = p.id;
		this.updateMesh(true);
		this.atualizarPaineis();
	}

	private trocarPontoProprio(passo: number) {
		const p = this.projeto.ativaParte();
		if (!p || !p.encaixe) return;
		const meus = pontosDaParte(p, this.measurements);
		if (meus.length < 2) { avisar("Essa peça só tem um ponto de conexão."); return; }
		const E = p.encaixe as any;
		const i = (((E.iB || 0) + passo) % meus.length + meus.length) % meus.length;
		const f = meus[i];
		E.iB = i; E.pB = arr(f.p); E.eB = arr(f.e); E.rB = arr(f.r);
		this.updateMesh();
		this.atualizarPaineis();
	}

	private mudarEncaixe(f: (e: Encaixe) => void) {
		const a = this.projeto.ativaParte();
		if (!a || !a.encaixe) return;
		f(a.encaixe);
		this.updateMesh();
		this.atualizarPaineis();
	}

	private removerCopia() {
		const a = this.projeto.ativaParte();
		if (!a) return;
		const presas = this.projeto.partes.filter(q => q.encaixe && q.encaixe.alvo == a.id);
		if (presas.length && !confirm("Há " + presas.length + " peça(s) presa(s) nesta. Remover todas juntas?")) return;
		const fora = [a].concat(this.projeto.dependentes(a));
		this.projeto.partes = this.projeto.partes.filter(q => fora.indexOf(q) < 0);
		this.projeto.ativa = 0;
		this.updateMesh();
		this.atualizarPaineis();
	}

	// ---------- biblioteca / edição de peça ----------

	private novaPeca(tipo: TipoParte) {
		const n = this.projeto.moldes.length + 1;
		const m = tipo == "blocos"
			? this.projeto.novoMolde("Peça " + n, "blocos", "0y17y11ey11y1dy12dy1")
			: this.projeto.novoMolde("Viga curva " + n, "viga", {
				tipo: "viga", espessura: "cheia", padrao: "pino", furos: {},
				segmentos: [{ tipo: "reta", furos: 2, angulo: 0 }, { tipo: "curva", furos: 3, angulo: 90 }, { tipo: "reta", furos: 2, angulo: 0 }]
			});
		this.editarPeca(m.id);
	}

	private editarPeca(moldeId: number) {
		const m = this.projeto.molde(moldeId);
		if (!m) return;
		this.modo = "peca";
		this.armado = 0;
		this.moldeEditando = m.id;
		const ed = new Projeto();
		ed.nome = this.projeto.nome;
		ed.moldes = [m];
		const p = ed.instanciar(m);
		p.nome = m.nome;
		ed.ativa = p.id;
		this.edicao = ed;
		this.sincronizarParte();
		if (m.tipo == "blocos" && m.part.blocks.any()) {
			const primeiro = m.part.blocks.keys().next().value;
			this.levarCursor(primeiro, m.part.blocks.get(primeiro).orientation);
		}
		this.updateMesh(true);
		this.atualizarPaineis();
	}

	private voltarMontagem() {
		if (this.modo != "peca") return;
		const m = this.projeto.molde(this.moldeEditando);
		this.modo = "montagem";
		this.edicao = null;
		// as cópias desta peça no robô precisam ser redesenhadas
		if (m) for (const p of this.projeto.copiasDe(m)) { p.malhaLocal = null; p.malhaViga = null; p.versao++; }
		this.sincronizarParte();
		this.updateMesh(true);
		this.atualizarPaineis();
	}

	private duplicarPeca() {
		const m = this.projeto.molde(this.moldeEditando);
		if (!m) return;
		const c = this.projeto.novoMolde(m.nome + " (cópia)", m.tipo, m.tipo == "blocos" ? m.part.toString() : JSON.parse(JSON.stringify(m.viga)));
		this.editarPeca(c.id);
	}

	private apagarPeca() {
		const m = this.projeto.molde(this.moldeEditando);
		if (!m) return;
		if (this.projeto.moldes.length <= 1) { avisar("A biblioteca precisa de pelo menos uma peça."); return; }
		const copias = this.projeto.copiasDe(m);
		if (copias.length && !confirm("\"" + m.nome + "\" está " + copias.length + " vez(es) no robô. Apagar a peça e tirar essas cópias (e o que estiver preso nelas)?")) return;
		let fora: Parte[] = [];
		for (const c of copias) fora = fora.concat([c], this.projeto.dependentes(c));
		this.projeto.partes = this.projeto.partes.filter(q => fora.indexOf(q) < 0);
		this.projeto.moldes.splice(this.projeto.moldes.indexOf(m), 1);
		this.modo = "peca";
		this.voltarMontagem();
	}

	// ---------- vista final ----------

	private atualizarBotaoFinal() {
		const b = document.getElementById("ver-final");
		if (b) b.textContent = this.vendoFinal ? "Voltar a editar" : "Ver peça final";
	}

	private async alternarVistaFinal() {
		if (this.vendoFinal) { this.updateMesh(); return; }
		const r = await this.pecaUnida();
		if (!r) return;
		const malha = new Mesh(trianglesDaUniao(r, this.measurements.technicUnit));
		this.partRenderer.setMesh(new Mesh([]));
		this.othersRenderer.transform = Matrix4.getIdentity();
		this.othersRenderer.setMesh(malha);
		this.partNormalDepthRenderer.setMesh(malha);
		if (this.wireframeRenderer.enabled) { this.wireframeRenderer.transform = Matrix4.getIdentity(); this.wireframeRenderer.setMesh(malha); }
		this.vendoFinal = true;
		this.atualizarCursor();
		this.atualizarBotaoFinal();
		this.atualizarMarcadores();
		this.camera.render();
	}

	// ---------- painéis ----------

	private iniciarPainelPartes() {
		const liga = (id: string, f: () => void) => { const b = document.getElementById(id); if (b) b.addEventListener("click", (e) => { e.preventDefault(); f(); }); };
		liga("ver-final", () => this.alternarVistaFinal());
		liga("aba-montagem", () => this.voltarMontagem());
		liga("aba-peca", () => {
			if (this.modo == "peca") return;
			const a = this.projeto.ativaParte();
			this.editarPeca(a ? a.molde : (this.moldeEditando && this.projeto.molde(this.moldeEditando) ? this.moldeEditando : this.projeto.moldes[0].id));
		});
		liga("nova-blocos", () => this.novaPeca("blocos"));
		liga("nova-viga", () => this.novaPeca("viga"));
		liga("duplicar-peca", () => this.duplicarPeca());
		liga("apagar-peca", () => this.apagarPeca());
		liga("voltar-montagem", () => this.voltarMontagem());
		liga("novo-projeto", () => {
			if (!confirm("Começar um projeto novo? O atual só fica salvo se você copiou o código dele.")) return;
			this.trocarProjeto(Editor.projetoSimples(catalog.items.filter(i => i.name == "Beam 7")[0].string, ""));
		});
		const nome = document.getElementById("nome-molde") as HTMLInputElement;
		nome.addEventListener("input", () => {
			const m = this.projeto.molde(this.moldeEditando);
			if (!m) return;
			m.nome = nome.value;
			this.guardar();
		});
		// barra sobre o desenho
		const barra = document.getElementById("barra");
		barra.addEventListener("click", (e) => {
			const b = (e.target as HTMLElement).closest("button") as HTMLElement;
			if (!b) return;
			const acao = b.dataset.acao;
			if (acao == "cancelar") { this.armado = 0; this.updateMesh(); this.atualizarPaineis(); }
			else if (acao == "ang") this.mudarEncaixe(E => { E.ang = +b.dataset.v; });
			else if (acao == "virar") this.mudarEncaixe(E => { E.virar = !E.virar; });
			else if (acao == "subir") this.mudarEncaixe(E => { E.desl += 2; });
			else if (acao == "descer") this.mudarEncaixe(E => { E.desl -= 2; });
			else if (acao == "ponto") this.trocarPontoProprio(+b.dataset.v);
			else if (acao == "remover") this.removerCopia();
			else if (acao == "editar") { const a = this.projeto.ativaParte(); if (a) this.editarPeca(a.molde); }
			else if (acao == "fechar") this.selecionarCopia(0);
		});
		barra.addEventListener("change", (e) => {
			const i = e.target as HTMLInputElement;
			if (i.id == "ang-livre") {
				const v = parseFloat(i.value.replace(",", "."));
				if (isFinite(v)) this.mudarEncaixe(E => { E.ang = v; });
			}
		});
	}

	public atualizarPaineis() {
		const peca = this.modo == "peca";
		document.getElementById("aba-montagem").classList.toggle("on", !peca);
		document.getElementById("aba-peca").classList.toggle("on", peca);
		document.getElementById("painel-montagem").hidden = peca;
		document.getElementById("painel-peca").hidden = !peca;
		const a = this.vista().ativaParte();
		document.getElementById("blockeditor").hidden = !peca || !a || a.tipo != "blocos";
		document.getElementById("catalog").hidden = !peca || !a || a.tipo != "blocos";
		document.getElementById("painel-viga").hidden = !peca || !a || a.tipo != "viga";
		if (peca) {
			const m = this.projeto.molde(this.moldeEditando);
			(document.getElementById("nome-molde") as HTMLInputElement).value = m ? m.nome : "";
			const copias = m ? this.projeto.copiasDe(m).length : 0;
			document.getElementById("info-molde").textContent = copias ? "Esta peça está " + copias + " vez(es) no robô; as mudanças valem para todas." : "Esta peça ainda não está no robô.";
			if (a && a.tipo == "viga") this.desenharPainelViga();
		} else {
			this.desenharBiblioteca();
			this.desenharRobo();
		}
		this.desenharBarra();
		this.atualizarCursor();
	}

	private desenharBiblioteca() {
		const el = document.getElementById("lista-moldes");
		el.innerHTML = "";
		for (const m of this.projeto.moldes) {
			const card = document.createElement("div");
			card.className = "molde" + (this.armado == m.id ? " armado" : "");
			const pontos = pontosDaParte(Object.assign(new Parte(), { tipo: m.tipo, part: m.part, viga: m.viga }), this.measurements).length;
			const copias = this.projeto.copiasDe(m).length;
			const t = document.createElement("div");
			t.className = "molde-txt";
			const b = document.createElement("b"); b.textContent = m.nome || "Peça";
			const sp = document.createElement("span");
			sp.textContent = (m.tipo == "viga" ? "viga curva" : "blocos") + " · " + pontos + " ponto(s)" + (copias ? " · " + copias + " no robô" : "");
			t.appendChild(b); t.appendChild(sp);
			const add = document.createElement("button");
			add.className = this.armado == m.id ? "principal" : "";
			add.textContent = !this.projeto.partes.length ? "Usar como base" : (this.armado == m.id ? "Escolha o furo…" : "Adicionar");
			add.addEventListener("click", () => this.armar(m.id));
			const ed = document.createElement("button");
			ed.textContent = "Editar";
			ed.addEventListener("click", () => this.editarPeca(m.id));
			card.appendChild(t); card.appendChild(add); card.appendChild(ed);
			el.appendChild(card);
		}
	}

	private desenharRobo() {
		const el = document.getElementById("lista-robo");
		el.innerHTML = "";
		if (!this.projeto.partes.length) {
			const p = document.createElement("p");
			p.className = "passo";
			p.textContent = "O robô está vazio. Escolha uma peça da biblioteca e toque em \"Usar como base\".";
			el.appendChild(p);
			return;
		}
		for (const p of this.projeto.partes) {
			const b = document.createElement("button");
			b.type = "button";
			b.className = "item-parte" + (p.id == this.projeto.ativa ? " ativa" : "");
			const alvo = p.encaixe ? this.projeto.parte(p.encaixe.alvo) : null;
			const n = document.createElement("b"); n.textContent = p.nome;
			const sp = document.createElement("span");
			sp.textContent = alvo ? "no " + Editor.nomeDoPonto(this.projeto, p) + " de " + alvo.nome + (p.encaixe.ang ? " · " + (+p.encaixe.ang.toFixed(2)) + "°" : "") : "base";
			b.appendChild(n); b.appendChild(sp);
			b.addEventListener("click", () => this.selecionarCopia(p.id));
			el.appendChild(b);
		}
	}

	private static nomeDoPonto(pr: Projeto, p: Parte): string {
		const alvo = pr.parte(p.encaixe.alvo);
		if (!alvo) return "ponto";
		const pa = v3(p.encaixe.pA);
		const lista = pontosDaParte(alvo, editor.measurements);
		for (const f of lista) if (f.p.minus(pa).magnitude() < 1e-6) return f.nome;
		return "ponto";
	}

	private desenharBarra() {
		const barra = document.getElementById("barra");
		const esc = (t: string) => t.replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
		let h = "";
		if (this.modo == "montagem" && this.armado) {
			const m = this.projeto.molde(this.armado);
			h = '<span class="titulo">Toque num anel verde para pôr <b>' + esc(m ? m.nome : "") + '</b> ali</span><button data-acao="cancelar">Cancelar</button>';
		} else if (this.modo == "montagem") {
			const a = this.projeto.ativaParte();
			if (a) {
				h = '<span class="titulo"><b>' + esc(a.nome) + '</b>' + (a.encaixe ? "" : " (base)") + '</span>';
				if (a.encaixe) {
					const E = a.encaixe as any;
					const nPontos = pontosDaParte(a, this.measurements).length;
					h += '<div class="angulos">';
					for (const g of [-90, -67.38, -53.13, -45, -36.87, -22.62, 0, 22.62, 36.87, 45, 53.13, 67.38, 90, 180]) {
						h += '<button class="chip' + (Math.abs(E.ang - g) < 0.01 ? " on" : "") + '" data-acao="ang" data-v="' + g + '">' + String(g).replace(".", ",").replace("-", "−") + '°</button>';
					}
					h += '<label class="livre">° <input id="ang-livre" type="text" inputmode="decimal" value="' + (+E.ang.toFixed(3)) + '"></label></div>';
					h += '<div class="acoes">';
					if (nPontos > 1) h += '<button data-acao="ponto" data-v="-1">◀</button><span class="qual">' + esc(pontosDaParte(a, this.measurements)[E.iB || 0] ? pontosDaParte(a, this.measurements)[E.iB || 0].nome : "") + ' dela</span><button data-acao="ponto" data-v="1">▶</button>';
					h += '<button data-acao="virar">Virar</button><button data-acao="subir">▲ 2 mm</button><button data-acao="descer">▼ 2 mm</button>';
				} else {
					h += '<div class="acoes">';
				}
				h += '<button data-acao="editar">Editar peça</button><button data-acao="remover" class="perigo">Remover</button><button data-acao="fechar" title="Fechar">×</button></div>';
			}
		}
		barra.innerHTML = h;
		barra.hidden = !h;
	}

	private desenharPainelViga() {
		const a = this.vista().ativaParte(), s = a.viga;
		const el = document.getElementById("corpo-viga");
		let h = '<div class="group"><span class="editorhint">Espessura</span>' +
			'<input type="radio" id="vg-cheia" name="vg-esp" value="cheia"' + (s.espessura != "meia" ? " checked" : "") + '><label class="radiolabel" for="vg-cheia">Cheia</label>' +
			'<input type="radio" id="vg-meia" name="vg-esp" value="meia"' + (s.espessura == "meia" ? " checked" : "") + '><label class="radiolabel" for="vg-meia">Meia</label></div>';
		h += '<div class="group"><span class="editorhint">Furos</span>' +
			'<input type="radio" id="vg-pino" name="vg-furo" value="pino"' + (s.padrao != "cruz" ? " checked" : "") + '><label class="radiolabel" for="vg-pino">Pino</label>' +
			'<input type="radio" id="vg-cruz" name="vg-furo" value="cruz"' + (s.padrao == "cruz" ? " checked" : "") + '><label class="radiolabel" for="vg-cruz">Cruz</label></div>';
		h += '<p class="fineprint">Trechos, a partir do furo 1. Na reta, o ângulo é o giro antes dela; na curva, quanto ela vira.</p>';
		s.segmentos.forEach((g: any, i: number) => {
			h += '<div class="trecho" data-i="' + i + '"><select data-k="tipo"><option value="reta"' + (g.tipo == "reta" ? " selected" : "") + '>Reta</option><option value="curva"' + (g.tipo == "curva" ? " selected" : "") + '>Curva</option></select>' +
				'<label>furos <input data-k="furos" type="number" min="1" max="40" value="' + (+g.furos) + '"></label>' +
				'<label>ângulo <input data-k="angulo" type="number" step="any" value="' + (+g.angulo) + '"></label>' +
				'<button class="mini apagar-trecho" title="Apagar trecho">×</button></div>';
		});
		h += '<div class="part-buttons"><button id="vg-reta">+ Reta</button><button id="vg-curva">+ Curva</button></div>';
		el.innerHTML = h;
		const mudou = () => { a.versao++; a.malhaViga = null; this.updateMesh(); this.desenharPainelViga(); };
		el.querySelectorAll('input[name="vg-esp"]').forEach(r => r.addEventListener("change", () => { s.espessura = (r as HTMLInputElement).value; mudou(); }));
		el.querySelectorAll('input[name="vg-furo"]').forEach(r => r.addEventListener("change", () => { s.padrao = (r as HTMLInputElement).value; mudou(); }));
		el.querySelectorAll(".trecho").forEach(row => {
			const i = +(row as HTMLElement).dataset.i;
			row.querySelectorAll("[data-k]").forEach(c => c.addEventListener("change", () => {
				const k = (c as HTMLElement).dataset.k, v = (c as HTMLInputElement).value;
				s.segmentos[i][k] = k == "tipo" ? v : (k == "furos" ? Math.max(1, Math.min(40, Math.round(+v) || 1)) : (+v || 0));
				mudou();
			}));
			row.querySelector(".apagar-trecho").addEventListener("click", () => {
				if (s.segmentos.length <= 1) { avisar("A viga precisa de pelo menos um trecho."); return; }
				s.segmentos.splice(i, 1); mudou();
			});
		});
		document.getElementById("vg-reta").addEventListener("click", () => { s.segmentos.push({ tipo: "reta", furos: 2, angulo: 0 }); mudou(); });
		document.getElementById("vg-curva").addEventListener("click", () => { s.segmentos.push({ tipo: "curva", furos: 3, angulo: 90 }); mudou(); });
	}

	public carregarDoCatalogo(codigo: string, nome: string) {
		if (!this.podeEditarBlocos()) { avisar("Abra uma peça de blocos em \"Editar peça\" para usar o catálogo."); return; }
		const m = this.projeto.molde(this.moldeEditando);
		const nova = Part.fromString(codigo);
		this.part.blocks.clear();
		for (const pos of nova.blocks.keys()) this.part.blocks.set(pos, nova.blocks.get(pos));
		if (m) m.nome = nome;
		this.updateMesh(true);
		this.atualizarPaineis();
	}
}
