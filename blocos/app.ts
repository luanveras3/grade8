let gl: WebGLRenderingContext;

var editor: Editor;
var catalog: Catalog;

window.onload = () => {
	catalog = new Catalog();
	editor = new Editor();
};

// Grade8: a troca de peça pelo endereço é tratada no Editor (evento hashchange).
