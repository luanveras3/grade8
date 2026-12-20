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
		salvarArquivo(arquivo, StudioPartExporter.conteudoDoProjeto(this.projeto, trianglesDaUniao(r, this.measurements.technicUnit), this.getName(), arquivo));
	}

	// Une todas as partes e recorta os furos (no motor JSCAD). Guarda o resultado até a próxima mudança.
	public async pecaUnida(): Promise<any> {
		const chave = this.projeto.codigo() + "|" + JSON.stringify(perfilDoEditor(this.measurements)) + "|" + this.measurements.edgeMargin;
		if (this.uniao && this.uniaoChave == chave) return this.uniao;
		if (!this.projeto.partes.some(p => p.tipo == "viga" || p.part.blocks.any())) {
			avisar("A peça está vazia.");
			return null;
		}
		this.status("Unindo as partes e recortando os furos…");
		const { pedido, transferir } = pedidoDeUniao(this.projeto, this.measurements);
		try {
			const r = await this.motor.chamar(pedido, transferir);
			this.uniao = r;
			this.uniaoChave = chave;
			this.status("Peça unida: " + Math.round(r.volume) + " mm³ (" + (r.volume * 1.24 / 1000).toFixed(1) + " g em PLA maciço), calculada em " + (r.ms / 1000).toFixed(1) + " s.");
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
		const p = pr.novaBlocos("Parte 1", codigo);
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
		if (this.projeto.ativaParte().tipo != "blocos") { avisar("Para tirar uma viga, apague a parte."); return; }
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
		if (this.projeto.ativaParte().tipo != "blocos") return;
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
		if (this.projeto.ativaParte().tipo != "blocos") return;
		this.part.placeBlockForced(this.handles.getSelectedBlock(), new Block(this.editorState.orientation, this.editorState.type, this.editorState.rounded));
		if (this.editorState.fullSize) {
			this.part.placeBlockForced(this.handles.getSelectedBlock().plus(FORWARD[this.editorState.orientation]),
				new Block(this.editorState.orientation, this.editorState.type, this.editorState.rounded));
		}
		this.updateMesh();
	}

	public updateMesh(center = false) {
		const pr = this.projeto, ativa = pr.ativaParte();
		const M = pr.mundo(ativa);
		this.vendoFinal = false;
		let local: Mesh;
		if (ativa.tipo == "blocos") {
			local = new PartMeshGenerator(ativa.part, this.measurements).getMesh();
			ativa.malhaLocal = local;
		} else {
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
		if (event.pointerType == "mouse") {
			this.onMouseDown(event);
			return;
		}
		this.canvas.focus();
		try { this.canvas.setPointerCapture(event.pointerId); } catch (e) { }
		this.toques.set(event.pointerId, [event.clientX, event.clientY]);
		if (this.toques.size == 1) {
			if (this.handles.onMouseDown(event)) {
				this.mouseMode = MouseMode.Manipulate;
			} else {
				this.mouseMode = MouseMode.Rotate;
			}
			this.previousMousePostion = [event.clientX, event.clientY];
		} else if (this.toques.size == 2) {
			this.handles.onMouseUp();
			this.mouseMode = MouseMode.Translate;
			let [a, b] = Array.from(this.toques.values());
			this.distanciaPinca = Math.hypot(a[0] - b[0], a[1] - b[1]);
			this.centroPinca = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
		}
		event.preventDefault();
	}

	private onPointerUp(event: PointerEvent) {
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
			if (this.handles.onMouseDown(event)) {
				this.mouseMode = MouseMode.Manipulate;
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

		if (event.key in keyActions && document.activeElement == this.canvas && this.projeto.ativaParte().tipo == "blocos") {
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

	// ===================== Grade8: partes =====================

	private sincronizarParte() {
		const a = this.projeto.ativaParte();
		this.projeto.ativa = a.id;
		this.part = a.tipo == "blocos" ? a.part : new Part();
	}

	private limparCaches() {
		for (const p of this.projeto.partes) { p.malhaLocal = null; p.malhaViga = null; }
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
			if (this.projeto.partes.indexOf(p) >= 0) this.updateMesh();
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
		const a = this.projeto.ativaParte(), M = this.projeto.mundo(a);
		if (a.tipo == "blocos") {
			if (!a.part.blocks.any()) return M.aplicar(Vector3.zero());
			return M.aplicar(a.part.getCenter().times(0.5));
		}
		const f = furosDaViga(a);
		return M.aplicar(f[Math.floor(f.length / 2)].p);
	}

	private atualizarCursor() {
		const a = this.projeto.ativaParte();
		const aberto = (document.getElementById("blockeditor") as HTMLDetailsElement).open;
		this.handles.visible = a.tipo == "blocos" && aberto && !this.vendoFinal;
	}

	private furoAtual(): Furo {
		const a = this.projeto.ativaParte();
		if (a.tipo == "blocos") {
			// o eixo vem do bloco que já está sob o cursor (se houver), senão da direção escolhida
			const sel = this.handles.getSelectedBlock();
			const b = a.part.blocks.getOrNull(sel);
			const f = furoDoCursor(sel, this.editorState.fullSize, b ? b.orientation : this.editorState.orientation);
			f.nome = "furo do cursor";
			return f;
		}
		const lista = furosDaViga(a);
		return lista[Math.min(this.furoVigaEscolhido, lista.length - 1)];
	}

	private selecionarParte(id: number) {
		if (this.projeto.ativa == id) return;
		this.projeto.ativa = id;
		this.sincronizarParte();
		this.furoVigaEscolhido = 0;
		const a = this.projeto.ativaParte();
		if (a.tipo == "blocos" && a.part.blocks.any()) {
			const primeiro = a.part.blocks.keys().next().value;
			const b = a.part.blocks.get(primeiro);
			this.editorState.orientation = b.orientation;
			(document.getElementById(["x", "y", "z"][b.orientation]) as HTMLInputElement).checked = true;
			this.handles.setMode(this.editorState.fullSize, b.orientation, false);
			this.handles.setSelectedBlock(primeiro);
		}
		this.updateMesh();
		this.atualizarPaineis();
	}

	private posicaoLivre(): Tr {
		const c = this.caixaMundo;
		const x = c ? Math.ceil(c[1].x * 2) / 2 + 1.5 : 0;
		return new Tr(undefined, [x, 0, 0]);
	}

	private novaParteBlocos() {
		const n = this.projeto.partes.length + 1;
		const p = this.projeto.novaBlocos("Parte " + n, "0y17y11ey11y1dy12dy1"); // Beam 3
		p.livre = this.posicaoLivre();
		this.handles.setSelectedBlock(Vector3.zero());
		this.selecionarParte(p.id);
		avisar("Parte nova criada ao lado. Edite os blocos dela ou encaixe num furo.");
	}

	private novaParteViga() {
		const n = this.projeto.partes.length + 1;
		const p = this.projeto.novaViga("Viga curva " + n, {
			tipo: "viga", espessura: "cheia", padrao: "pino", furos: {},
			segmentos: [{ tipo: "reta", furos: 2, angulo: 0 }, { tipo: "curva", furos: 3, angulo: 90 }, { tipo: "reta", furos: 2, angulo: 0 }]
		});
		p.livre = this.posicaoLivre();
		this.selecionarParte(p.id);
	}

	private duplicarParte() {
		const a = this.projeto.ativaParte();
		const n = this.projeto.partes.length + 1;
		const p = a.tipo == "blocos" ? this.projeto.novaBlocos(a.nome + " (cópia)", a.part.toString())
			: this.projeto.novaViga(a.nome + " (cópia)", JSON.parse(JSON.stringify(a.viga)));
		const M = this.projeto.mundo(a);
		p.livre = new Tr(M.R.slice(), [M.t[0], M.t[1], M.t[2] + 1.5]);
		this.selecionarParte(p.id);
	}

	private apagarParte() {
		if (this.projeto.partes.length <= 1) { avisar("A peça precisa de pelo menos uma parte."); return; }
		const a = this.projeto.ativaParte();
		for (const q of this.projeto.partes) if (q.encaixe && q.encaixe.alvo == a.id) this.projeto.soltar(q);
		if (this.alvo && this.alvo.parte == a.id) this.alvo = null;
		this.projeto.partes.splice(this.projeto.partes.indexOf(a), 1);
		this.projeto.ativa = this.projeto.partes[0].id;
		this.sincronizarParte();
		this.updateMesh();
		this.atualizarPaineis();
	}

	// ---------- encaixe ----------

	private marcarAlvo() {
		const a = this.projeto.ativaParte();
		this.alvo = { parte: a.id, furo: this.furoAtual() };
		avisar("Furo marcado em \"" + a.nome + "\". Agora ative a outra parte e escolha o furo dela.");
		this.atualizarPaineis();
	}

	private encaixar() {
		const a = this.projeto.ativaParte();
		if (!this.alvo) return;
		if (this.alvo.parte == a.id) { avisar("O furo alvo é desta mesma parte. Ative a outra parte."); return; }
		const alvoParte = this.projeto.parte(this.alvo.parte);
		if (!alvoParte) { this.alvo = null; this.atualizarPaineis(); return; }
		if (this.projeto.dependentes(a).indexOf(alvoParte) >= 0) { avisar("Não dá: aquela parte já está presa nesta."); return; }
		const fA = this.alvo.furo, fB = this.furoAtual();
		a.encaixe = { alvo: alvoParte.id, pA: arr(fA.p), eA: arr(fA.e), rA: arr(fA.r), pB: arr(fB.p), eB: arr(fB.e), rB: arr(fB.r), ang: 0, virar: false, desl: 0 };
		this.updateMesh();
		this.atualizarPaineis();
	}

	private mudarEncaixe(f: (e: Encaixe) => void) {
		const a = this.projeto.ativaParte();
		if (!a.encaixe) return;
		f(a.encaixe);
		this.updateMesh();
		this.atualizarPaineis();
	}

	private moverLivre(d: Vector3) {
		const a = this.projeto.ativaParte();
		if (a.encaixe) return;
		a.livre = new Tr(a.livre.R, [a.livre.t[0] + d.x, a.livre.t[1] + d.y, a.livre.t[2] + d.z]);
		this.updateMesh();
	}

	private girarLivre(eixo: Vector3) {
		const a = this.projeto.ativaParte();
		if (a.encaixe) return;
		const c = this.centroDaAtiva();
		const R = Tr.rotacao(eixo, 90);
		const ida = new Tr(undefined, [c.x, c.y, c.z]), volta = new Tr(undefined, [-c.x, -c.y, -c.z]);
		a.livre = ida.vezes(R).vezes(volta).vezes(a.livre).limpo();
		this.updateMesh();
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
		const tris = trianglesDaUniao(r, this.measurements.technicUnit);
		const malha = new Mesh(tris);
		this.partRenderer.setMesh(new Mesh([]));
		this.othersRenderer.transform = Matrix4.getIdentity();
		this.othersRenderer.setMesh(malha);
		this.partNormalDepthRenderer.setMesh(malha);
		if (this.wireframeRenderer.enabled) { this.wireframeRenderer.transform = Matrix4.getIdentity(); this.wireframeRenderer.setMesh(malha); }
		this.vendoFinal = true;
		this.atualizarCursor();
		this.atualizarBotaoFinal();
		this.camera.render();
	}

	// ---------- painéis ----------

	private iniciarPainelPartes() {
		const liga = (id: string, f: () => void) => document.getElementById(id).addEventListener("click", (e) => { e.preventDefault(); f(); });
		liga("nova-blocos", () => this.novaParteBlocos());
		liga("nova-viga", () => this.novaParteViga());
		liga("duplicar-parte", () => this.duplicarParte());
		liga("apagar-parte", () => this.apagarParte());
		liga("ver-final", () => this.alternarVistaFinal());
		liga("novo-projeto", () => {
			if (!confirm("Começar um projeto novo? O atual só fica salvo se você copiou o código dele.")) return;
			this.trocarProjeto(Editor.projetoSimples(catalog.items.filter(i => i.name == "Beam 7")[0].string, ""));
		});
		const nome = document.getElementById("nome-parte") as HTMLInputElement;
		nome.addEventListener("input", () => {
			this.projeto.ativaParte().nome = nome.value;
			this.desenharLista();
			this.guardar();
		});
	}

	public atualizarPaineis() {
		this.desenharLista();
		const a = this.projeto.ativaParte();
		(document.getElementById("nome-parte") as HTMLInputElement).value = a.nome;
		document.getElementById("blockeditor").hidden = a.tipo != "blocos";
		document.getElementById("catalog").hidden = a.tipo != "blocos";
		document.getElementById("painel-viga").hidden = a.tipo != "viga";
		if (a.tipo == "viga") this.desenharPainelViga();
		this.desenharEncaixe();
		this.atualizarCursor();
	}

	private desenharLista() {
		const el = document.getElementById("lista-partes");
		el.innerHTML = "";
		const esc = (t: string) => t.replace(/[&<>"]/g, c => "&#" + c.charCodeAt(0) + ";");
		for (const p of this.projeto.partes) {
			const b = document.createElement("button");
			b.type = "button";
			b.className = "item-parte" + (p.id == this.projeto.ativa ? " ativa" : "");
			const alvo = p.encaixe ? this.projeto.parte(p.encaixe.alvo) : null;
			b.innerHTML = "<b>" + esc(p.nome || "Parte") + "</b><span>" + (p.tipo == "viga" ? "viga curva" : "blocos") +
				(alvo ? " · presa em " + esc(alvo.nome) + (p.encaixe.ang ? " a " + (+p.encaixe.ang.toFixed(2)) + "°" : "") : " · solta") + "</span>";
			b.addEventListener("click", () => this.selecionarParte(p.id));
			el.appendChild(b);
		}
	}

	private desenharEncaixe() {
		const el = document.getElementById("painel-encaixe");
		const a = this.projeto.ativaParte();
		const esc = (t: string) => t.replace(/[&<>"]/g, c => "&#" + c.charCodeAt(0) + ";");
		const alvoParte = this.alvo ? this.projeto.parte(this.alvo.parte) : null;
		const furoTxt = a.tipo == "blocos" ? "o furo onde está o cursor" : "o furo escolhido na viga (" + (this.furoVigaEscolhido + 1) + ")";
		let h = "";
		h += '<p class="passo">Para prender uma parte em outra: <b>1.</b> na parte de base, ponha ' + (a.tipo == "blocos" ? "o cursor" : "a seleção") +
			' num furo e toque em <i>Marcar furo alvo</i>. <b>2.</b> Ative a parte que vai ser presa, escolha o furo dela e toque em <i>Encaixar aqui</i>. <b>3.</b> Escolha o ângulo.</p>';
		h += '<div class="part-buttons"><button id="marcar-alvo">Marcar furo alvo</button>';
		if (alvoParte && alvoParte.id != a.id) h += '<button id="encaixar" class="principal">Encaixar aqui</button>';
		h += '</div>';
		if (alvoParte) {
			h += '<p class="fineprint">Alvo: ' + esc(this.alvo.furo.nome) + ' de <b>' + esc(alvoParte.nome) + '</b>' +
				(alvoParte.id == a.id ? " (esta parte)" : "") + '. <a href="#" id="limpar-alvo">limpar</a></p>';
		}
		h += '<p class="fineprint">Usa ' + furoTxt + '.</p>';
		if (a.encaixe) {
			const E = a.encaixe, alvo = this.projeto.parte(E.alvo);
			h += '<div class="caixa-encaixe"><p>Presa em <b>' + esc(alvo ? alvo.nome : "?") + '</b>, girada <b>' + (+E.ang.toFixed(3)) + '°</b> no eixo do furo' +
				(E.virar ? ", virada" : "") + (E.desl ? ", deslocada " + E.desl + " mm" : "") + '.</p>';
			h += '<div class="angulos">';
			for (const g of [0, 22.62, 36.87, 45, 53.13, 67.38, 90, 180]) {
				for (const s of g == 0 || g == 180 ? [1] : [1, -1]) {
					const v = g * s;
					h += '<button class="chip' + (Math.abs(E.ang - v) < 0.01 ? " on" : "") + '" data-ang="' + v + '">' + (s < 0 ? "−" : "") + String(g).replace(".", ",") + '°</button>';
				}
			}
			h += '</div>';
			h += '<div class="group linha"><span class="measurementhint">Ângulo livre</span><input type="text" id="ang-livre" value="' + (+E.ang.toFixed(3)) + '"><span class="unit">°</span></div>';
			h += '<div class="part-buttons"><button id="virar">Virar lado</button><button id="subir">▲ 2 mm</button><button id="descer">▼ 2 mm</button><button id="soltar" class="perigo">Soltar</button></div>';
			h += '<p class="fineprint">Ângulos como 36,87° e 53,13° deixam a outra ponta na grade quando o trecho tem 5 furos de comprimento (triângulo 3-4-5).</p></div>';
		} else {
			h += '<div class="caixa-encaixe"><p>Parte solta. Mover 4 mm:</p><div class="part-buttons mover">' +
				'<button data-m="-1,0,0">X−</button><button data-m="1,0,0">X+</button><button data-m="0,-1,0">Y−</button><button data-m="0,1,0">Y+</button><button data-m="0,0,-1">Z−</button><button data-m="0,0,1">Z+</button></div>' +
				'<p>Girar 90°:</p><div class="part-buttons"><button data-g="1,0,0">em X</button><button data-g="0,1,0">em Y</button><button data-g="0,0,1">em Z</button></div></div>';
		}
		el.innerHTML = h;
		const liga = (id: string, f: () => void) => { const b = document.getElementById(id); if (b) b.addEventListener("click", (e) => { e.preventDefault(); f(); }); };
		liga("marcar-alvo", () => this.marcarAlvo());
		liga("encaixar", () => this.encaixar());
		liga("limpar-alvo", () => { this.alvo = null; this.atualizarPaineis(); });
		liga("virar", () => this.mudarEncaixe(E => { E.virar = !E.virar; }));
		liga("subir", () => this.mudarEncaixe(E => { E.desl += 2; }));
		liga("descer", () => this.mudarEncaixe(E => { E.desl -= 2; }));
		liga("soltar", () => { this.projeto.soltar(a); this.updateMesh(); this.atualizarPaineis(); });
		el.querySelectorAll("[data-ang]").forEach(b => b.addEventListener("click", () => this.mudarEncaixe(E => { E.ang = +(b as HTMLElement).dataset.ang; })));
		el.querySelectorAll("[data-m]").forEach(b => b.addEventListener("click", () => this.moverLivre(v3((b as HTMLElement).dataset.m.split(",").map(n => +n * 0.5)))));
		el.querySelectorAll("[data-g]").forEach(b => b.addEventListener("click", () => this.girarLivre(v3((b as HTMLElement).dataset.g.split(",").map(Number)))));
		const livre = document.getElementById("ang-livre") as HTMLInputElement;
		if (livre) livre.addEventListener("change", () => {
			const v = parseFloat(livre.value.replace(",", "."));
			if (isFinite(v)) this.mudarEncaixe(E => { E.ang = v; });
		});
	}

	private desenharPainelViga() {
		const a = this.projeto.ativaParte(), s = a.viga;
		const el = document.getElementById("corpo-viga");
		const furos = furosDaViga(a);
		if (this.furoVigaEscolhido >= furos.length) this.furoVigaEscolhido = furos.length - 1;
		let h = '<div class="group"><span class="editorhint">Espessura</span>' +
			'<input type="radio" id="vg-cheia" name="vg-esp" value="cheia"' + (s.espessura != "meia" ? " checked" : "") + '><label class="radiolabel" for="vg-cheia">Cheia</label>' +
			'<input type="radio" id="vg-meia" name="vg-esp" value="meia"' + (s.espessura == "meia" ? " checked" : "") + '><label class="radiolabel" for="vg-meia">Meia</label></div>';
		h += '<div class="group"><span class="editorhint">Furos</span>' +
			'<input type="radio" id="vg-pino" name="vg-furo" value="pino"' + (s.padrao != "cruz" ? " checked" : "") + '><label class="radiolabel" for="vg-pino">Pino</label>' +
			'<input type="radio" id="vg-cruz" name="vg-furo" value="cruz"' + (s.padrao == "cruz" ? " checked" : "") + '><label class="radiolabel" for="vg-cruz">Cruz</label></div>';
		h += '<p class="fineprint">Trechos, a partir do furo 1. Na reta, o ângulo é o giro antes dela; na curva, quanto ela vira.</p>';
		s.segmentos.forEach((g: any, i: number) => {
			h += '<div class="trecho" data-i="' + i + '"><select data-k="tipo"><option value="reta"' + (g.tipo == "reta" ? " selected" : "") + '>Reta</option><option value="curva"' + (g.tipo == "curva" ? " selected" : "") + '>Curva</option></select>' +
				'<label>furos <input data-k="furos" type="number" min="1" max="40" value="' + g.furos + '"></label>' +
				'<label>ângulo <input data-k="angulo" type="number" step="any" value="' + g.angulo + '"></label>' +
				'<button class="mini apagar-trecho" title="Apagar trecho">×</button></div>';
		});
		h += '<div class="part-buttons"><button id="vg-reta">+ Reta</button><button id="vg-curva">+ Curva</button></div>';
		h += '<div class="group"><span class="editorhint">Furo usado no encaixe</span><select id="vg-furo-enc">' +
			furos.map((f, i) => '<option value="' + i + '"' + (i == this.furoVigaEscolhido ? " selected" : "") + '>Furo ' + (i + 1) + '</option>').join("") + '</select></div>';
		el.innerHTML = h;
		const mudou = () => { a.versao++; a.malhaViga = null; this.updateMesh(); this.desenharPainelViga(); this.desenharEncaixe(); };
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
		document.getElementById("vg-furo-enc").addEventListener("change", (e) => {
			this.furoVigaEscolhido = +(e.target as HTMLSelectElement).value;
			this.desenharEncaixe();
		});
	}

	public carregarDoCatalogo(codigo: string, nome: string) {
		const a = this.projeto.ativaParte();
		if (a.tipo != "blocos") { avisar("Ative uma parte de blocos para usar o catálogo."); return; }
		const nova = Part.fromString(codigo);
		a.part.blocks.clear();
		for (const pos of nova.blocks.keys()) a.part.blocks.set(pos, nova.blocks.get(pos));
		a.nome = nome;
		if (this.projeto.partes.length == 1) this.setName(nome);
		this.updateMesh(this.projeto.partes.length == 1);
		this.atualizarPaineis();
	}
}
