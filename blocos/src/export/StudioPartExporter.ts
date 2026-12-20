class StudioPartExporter {
    private static formatPoint(vector: Vector3): string {
        return (vector.x * 20).toFixed(4) + " " + (-vector.y * 20).toFixed(4) + " " + (-vector.z * 20).toFixed(4);
    }

    private static formatVector(vector: Vector3): string {
        return (vector.x).toFixed(4) + " " + (-vector.y).toFixed(4) + " " + (-vector.z).toFixed(4);
    }

    private static formatConnector(position: Vector3, block: Block, facesForward: boolean): string {
        let result = "0 PE_CONN ";

        switch (block.type) {
            case BlockType.PinHole: result += "0 2"; break;
            case BlockType.AxleHole: result += "0 6"; break;
            case BlockType.Axle: result += "0 7"; break;
            case BlockType.Pin: result += "0 3"; break;
            case BlockType.BallJoint: result += "1 5"; break;
            default: throw new Error("Unknown block type: " + block.type);
        }

        if (facesForward) {
            result += " "
                + StudioPartExporter.formatVector(block.right) + " "
                + StudioPartExporter.formatVector(block.forward) + " "
                + StudioPartExporter.formatVector(block.up) + " "
                + StudioPartExporter.formatPoint(position.plus(new Vector3(1, 1, 1).plus(block.forward)).times(0.5));
        } else {
            result += " "
                + StudioPartExporter.formatVector(block.right.times(-1)) + " "
                + StudioPartExporter.formatVector(block.forward.times(-1)) + " "
                + StudioPartExporter.formatVector(block.up) + " "
                + StudioPartExporter.formatPoint(position.plus(new Vector3(1, 1, 1).minus(block.forward)).times(0.5));
        }

         
        result += " 0 0 0.8 0 0\n";
        return result;
    }

    public static createFileContent(part: Part, measurements: Measurements, name: string, filename: string): string {
        let smallBlocks = part.createSmallBlocks();
        let mesh = new PartMeshGenerator(part, measurements).getMesh();

        var result: string = `0 FILE ` + filename + `
0 Description: part
0 Name: ` + name + `
0 Author: 
0 BFC CERTIFY CCW
1 16 0.0000 -0.5000 0.0000 1.0000 0.0000 0.0000 0.0000 1.0000 0.0000 0.0000 0.0000 1.0000 part.obj_grouped
0 NOFILE
0 FILE part.obj_grouped
0 Description: part.obj_grouped
0 Name: 
0 Author: 
0 ModelType: Part
0 BFC CERTIFY CCW
1 16 0.0000 0.0000 0.0000 1.0000 0.0000 0.0000 0.0000 1.0000 0.0000 0.0000 0.0000 1.0000 part.obj
`;

        for (let position of part.blocks.keys()) {
            let startBlock = part.blocks.get(position);

            if (startBlock.type == BlockType.Solid) {
                continue;
            }

            let previousBlock = part.blocks.getOrNull(position.minus(startBlock.forward));
            let isFirstInRow = previousBlock == null || previousBlock.orientation != startBlock.orientation || previousBlock.type != startBlock.type;

            if (!isFirstInRow) {
                continue;
            }

            let facesForward = false;

            if (startBlock.isAttachment) {
                for (let x = 0; x <= 1; x++) {
                    for (let y = 0; y <= 1; y++) {
                        let supportBlockPosition = position.minus(startBlock.forward).plus(startBlock.right.times(x)).plus(startBlock.up.times(y));
                        let supportBlock = smallBlocks.getOrNull(supportBlockPosition);
                        if (supportBlock != null && !supportBlock.isAttachment) {
                            facesForward = true;
                            break;
                        }
                    }
                    if (facesForward) {
                        break;
                    }
                }
            }

            let block = startBlock;
            let offset = 0;
            while (true) {
                let nextBlock = part.blocks.getOrNull(position.plus(startBlock.forward));
                let isLastInRow = nextBlock == null || nextBlock.orientation != startBlock.orientation || nextBlock.type != startBlock.type;

                if (isLastInRow && offset % 2 == 0 && offset > 0) {
                    result += StudioPartExporter.formatConnector(position.minus(startBlock.forward), block, facesForward);
                } else if (offset % 2 == 0) {
                    result += StudioPartExporter.formatConnector(position, block, facesForward);
                }

                if (isLastInRow) {
                    break;
                }

                offset += 1;
                position = position.plus(startBlock.forward);
                block = nextBlock;
            }
        }

        result += `
0 NOFILE
0 FILE part.obj
0 Description: part.obj
0 Name: 
0 Author: 
0 BFC CERTIFY CCW
`;

        for (let triangle of mesh.triangles) {
            result += "3 16 " + this.formatPoint(triangle.v1) + " " + this.formatPoint(triangle.v2) + " " + this.formatPoint(triangle.v3) + "\n";
        }

        result += "0 NOFILE\n";
        return result;
    }   

    // Grade8: salvar o arquivo agora fica em Editor.saveStudioPart.

    // ===== Grade8: arquivo do Studio para o projeto inteiro (várias partes) =====
    private static conector(tipo: string, right: Vector3, forward: Vector3, up: Vector3, pos: Vector3): string {
        return "0 PE_CONN " + tipo + " " + StudioPartExporter.formatVector(right) + " " + StudioPartExporter.formatVector(forward) + " "
            + StudioPartExporter.formatVector(up) + " " + StudioPartExporter.formatPoint(pos) + " 0 0 0.8 0 0\n";
    }

    private static conectoresDaParte(part: Part, M: Tr): string {
        let result = "";
        let smallBlocks = part.createSmallBlocks();
        const codigo: { [t: number]: string } = {};
        codigo[BlockType.PinHole] = "0 2"; codigo[BlockType.AxleHole] = "0 6"; codigo[BlockType.Axle] = "0 7";
        codigo[BlockType.Pin] = "0 3"; codigo[BlockType.BallJoint] = "1 5";
        const escreve = (position: Vector3, block: Block, facesForward: boolean) => {
            const s = facesForward ? 1 : -1;
            const pos = position.plus(new Vector3(1, 1, 1).plus(block.forward.times(s))).times(0.5);
            result += StudioPartExporter.conector(codigo[block.type], M.girar(block.right.times(s)), M.girar(block.forward.times(s)), M.girar(block.up), M.aplicar(pos));
        };
        for (let position of part.blocks.keys()) {
            let startBlock = part.blocks.get(position);
            if (startBlock.type == BlockType.Solid || !(startBlock.type in codigo)) continue;
            let previousBlock = part.blocks.getOrNull(position.minus(startBlock.forward));
            if (!(previousBlock == null || previousBlock.orientation != startBlock.orientation || previousBlock.type != startBlock.type)) continue;
            let facesForward = false;
            if (startBlock.isAttachment) {
                for (let x = 0; x <= 1 && !facesForward; x++) for (let y = 0; y <= 1; y++) {
                    let sb = smallBlocks.getOrNull(position.minus(startBlock.forward).plus(startBlock.right.times(x)).plus(startBlock.up.times(y)));
                    if (sb != null && !sb.isAttachment) { facesForward = true; break; }
                }
            }
            let block = startBlock, offset = 0;
            while (true) {
                let nextBlock = part.blocks.getOrNull(position.plus(startBlock.forward));
                let isLastInRow = nextBlock == null || nextBlock.orientation != startBlock.orientation || nextBlock.type != startBlock.type;
                if (isLastInRow && offset % 2 == 0 && offset > 0) escreve(position.minus(startBlock.forward), block, facesForward);
                else if (offset % 2 == 0) escreve(position, block, facesForward);
                if (isLastInRow) break;
                offset += 1;
                position = position.plus(startBlock.forward);
                block = nextBlock;
            }
        }
        return result;
    }

    // triangulos: peça unida, em unidades Technic no referencial do mundo
    public static conteudoDoProjeto(pr: Projeto, triangulos: Triangle[], name: string, filename: string): string {
        let result = "0 FILE " + filename + "\n0 Description: part\n0 Name: " + name + "\n0 Author: Grade8\n0 BFC CERTIFY CCW\n" +
            "1 16 0.0000 -0.5000 0.0000 1.0000 0.0000 0.0000 0.0000 1.0000 0.0000 0.0000 0.0000 1.0000 part.obj_grouped\n0 NOFILE\n" +
            "0 FILE part.obj_grouped\n0 Description: part.obj_grouped\n0 Name: \n0 Author: \n0 ModelType: Part\n0 BFC CERTIFY CCW\n" +
            "1 16 0.0000 0.0000 0.0000 1.0000 0.0000 0.0000 0.0000 1.0000 0.0000 0.0000 0.0000 1.0000 part.obj\n";
        for (const p of pr.partes) {
            const M = pr.mundo(p);
            if (p.tipo == "blocos") {
                result += StudioPartExporter.conectoresDaParte(p.part, M);
            } else {
                const tipo = p.viga.padrao == "cruz" ? "0 6" : "0 2";
                for (const f of furosDaViga(p)) {
                    const e = M.girar(f.e), r = M.girar(f.r);
                    result += StudioPartExporter.conector(tipo, r, e, e.cross(r), M.aplicar(f.p.plus(f.e.times(0.5))));
                }
            }
        }
        result += "\n0 NOFILE\n0 FILE part.obj\n0 Description: part.obj\n0 Name: \n0 Author: \n0 BFC CERTIFY CCW\n";
        for (let t of triangulos) {
            result += "3 16 " + this.formatPoint(t.v1) + " " + this.formatPoint(t.v2) + " " + this.formatPoint(t.v3) + "\n";
        }
        result += "0 NOFILE\n";
        return result;
    }
}
