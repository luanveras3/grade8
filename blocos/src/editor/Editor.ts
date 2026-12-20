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
		// Grade8: a peça vem do endereço (#part=...), senão da última sessão neste navegador,
		// senão do catálogo. Só o "#" do endereço é usado, para funcionar dentro do Claude.
		var doEndereco = Editor.lerEndereco();
		var salvo = lerLocal();
		if (salvo && salvo.medidas) {
			for (var chave in salvo.medidas) {
				if (chave in this.measurements && isFinite(salvo.medidas[chave])) {
					this.measurements[chave] = salvo.medidas[chave];
				}
			}
			this.measurements.enforceConstraints();
		}
		try {
			if (doEndereco != null) {
				this.part = Part.fromString(doEndereco.peca);
				if (doEndereco.nome) {
					this.setName(doEndereco.nome);
				}
			} else if (salvo && typeof salvo.peca == "string" && salvo.peca.length) {
				this.part = Part.fromString(salvo.peca);
				if (salvo.nome) {
					this.setName(salvo.nome);
				}
			}
		} catch (e) {
			this.part = null;
		}
		if (this.part == null) {
			this.part = Part.fromString(catalog.items.filter(i => i.name == "Beam 7")[0].string);
			this.setName("Beam 7");
		}

		this.displayMeasurements();
		
		this.editorState = new EditorState();

		this.canvas = document.getElementById('canvas') as HTMLCanvasElement;
		this.canvas.tabIndex = 0;
		this.camera = new Camera(this.canvas);
		
		this.partRenderer = new MeshRenderer();
		this.partRenderer.color = new Vector3(0.67, 0.7, 0.71);
		this.camera.renderers.push(this.partRenderer);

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
	}

	private onNodeEditorClick(event: MouseEvent) {
		this.handles.visible = (event.srcElement as HTMLDetailsElement).open;
		this.camera.render();
	}

	private saveSTL() {
		if (!this.part.blocks.any()) { avisar("A peça está vazia."); return; }
		salvarArquivo(nomeDeArquivo(this.getName()) + ".stl", new Uint8Array(STLExporter.createBuffer(this.part, this.measurements)));
	}

	private save3MF() {
		if (!this.part.blocks.any()) { avisar("A peça está vazia."); return; }
		let triangulos = STLExporter.closedTriangles(this.part, this.measurements);
		salvarArquivo(nomeDeArquivo(this.getName()) + ".3mf", gerar3MF(triangulos, this.measurements.technicUnit, this.getName()));
	}

	private saveStudioPart() {
		if (!this.part.blocks.any()) { avisar("A peça está vazia."); return; }
		let arquivo = nomeDeArquivo(this.getName()) + ".part";
		salvarArquivo(arquivo, StudioPartExporter.createFileContent(this.part, this.measurements, this.getName(), arquivo));
	}

	// --- Grade8: endereço, código da peça e sessão guardada ---

	private static lerEndereco(): { peca: string, nome: string } {
		let texto = (location.hash || "").replace(/^#/, "");
		if (!texto.length) {
			let busca = new URLSearchParams(location.search);
			if (busca.has("part")) {
				return { peca: busca.get("part"), nome: busca.get("name") || "" };
			}
			return null;
		}
		let p = new URLSearchParams(texto);
		if (!p.has("part")) {
			return null;
		}
		return { peca: p.get("part"), nome: p.get("name") || "" };
	}

	public codigoDaPeca(): string {
		let nome = this.getNameTextbox().value.trim();
		return "part=" + this.part.toString() + (nome.length ? "&name=" + encodeURIComponent(nome) : "");
	}

	public escreverEndereco() {
		try {
			history.replaceState(null, "", "#" + this.codigoDaPeca());
		} catch (e) { }
	}

	public loadFromAddress() {
		let e = Editor.lerEndereco();
		if (e == null || e.peca == this.part.toString()) {
			return;
		}
		try {
			this.part = Part.fromString(e.peca);
			this.setName(e.nome || "");
			this.updateMesh(true);
		} catch (err) {
			avisar("Esse código de peça não é válido.");
		}
	}

	private pasteCode() {
		let texto = (document.getElementById("part-code") as HTMLInputElement).value.trim();
		if (!texto.length) {
			avisar("Cole um código de peça no campo acima.");
			return;
		}
		texto = texto.replace(/^.*#/, "").replace(/^\?/, "");
		let p = new URLSearchParams(texto.indexOf("=") >= 0 ? texto : "part=" + texto);
		try {
			let peca = Part.fromString(p.get("part") || "");
			if (!peca.blocks.any()) throw new Error("vazia");
			this.part = peca;
			this.setName(p.get("name") || "");
			this.updateMesh(true);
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
		guardarLocal({ peca: this.part.toString(), nome: this.getNameTextbox().value.trim(), medidas: medidas });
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
		this.wireframeRenderer.enabled = style == RenderStyle.SolidWireframe || style == RenderStyle.Wireframe;
		this.updateMesh();
	}

	private updateBlock() {
		this.part.placeBlockForced(this.handles.getSelectedBlock(), new Block(this.editorState.orientation, this.editorState.type, this.editorState.rounded));
		if (this.editorState.fullSize) {
			this.part.placeBlockForced(this.handles.getSelectedBlock().plus(FORWARD[this.editorState.orientation]),
				new Block(this.editorState.orientation, this.editorState.type, this.editorState.rounded));
		}
		this.updateMesh();
	}

	public updateMesh(center = false) {
		let mesh = new PartMeshGenerator(this.part, this.measurements).getMesh();
		this.guardar();
		if (this.partRenderer.enabled) {
			this.partRenderer.setMesh(mesh);
		}
		if (this.partNormalDepthRenderer.enabled) {
			this.partNormalDepthRenderer.setMesh(mesh);
		}
		if (this.wireframeRenderer.enabled) {
			this.wireframeRenderer.setMesh(mesh);
		}

		var newCenter = this.part.getCenter().times(-0.5);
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
		if (!this.part.blocks.any()) {
			return;
		}
		let proporcao = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight);
		this.zoom = Math.max(3, (this.part.getSize() + 2) * 0.45) / Math.min(1, proporcao);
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

		if (event.key in keyActions && document.activeElement == this.canvas) {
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
		this.updateMesh();
	}

	private resetMeasurements() {
		this.measurements = new Measurements();
		this.displayMeasurements();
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
		document.title = name.length == 0 ? 'Grade8 · Blocos' : name + ' · Grade8';
		this.guardar();
	}

	public setName(name: string) {
		document.title = name.length == 0 ? 'Grade8 · Blocos' : name + ' · Grade8';
		this.getNameTextbox().value = name;
	}
}
