let gl;
var editor;
var catalog;
window.onload = () => {
    catalog = new Catalog();
    editor = new Editor();
};
// Grade8: a troca de peça pelo endereço é tratada no Editor (evento hashchange).
class MeshGenerator {
    triangles = [];
    measurements;
    constructor(measurements) {
        this.measurements = measurements;
    }
    getMesh() {
        return new Mesh(this.triangles);
    }
    createQuad(v1, v2, v3, v4, flipped = false) {
        if (!flipped) {
            this.triangles.push(new Triangle(v1, v2, v4));
            this.triangles.push(new Triangle(v2, v3, v4));
        }
        else {
            this.triangles.push(new Triangle(v4, v2, v1));
            this.triangles.push(new Triangle(v4, v3, v2));
        }
    }
    createQuadWithNormals(v1, v2, v3, v4, n1, n2, n3, n4, flipped = false) {
        if (!flipped) {
            this.triangles.push(new TriangleWithNormals(v1, v2, v4, n1, n2, n4));
            this.triangles.push(new TriangleWithNormals(v2, v3, v4, n2, n3, n4));
        }
        else {
            this.triangles.push(new TriangleWithNormals(v4, v2, v1, n4.times(-1), n2.times(-1), n1.times(-1)));
            this.triangles.push(new TriangleWithNormals(v4, v3, v2, n4.times(-1), n3.times(-1), n2.times(-1)));
        }
    }
    createCircleWithHole(block, innerRadius, outerRadius, offset, inverted = false, square = false) {
        let center = block.getCylinderOrigin(this).plus(block.forward.times(offset));
        for (var i = 0; i < this.measurements.subdivisionsPerQuarter; i++) {
            let i1 = block.getOnCircle(Math.PI / 2 * i / this.measurements.subdivisionsPerQuarter);
            let i2 = block.getOnCircle(Math.PI / 2 * (i + 1) / this.measurements.subdivisionsPerQuarter);
            var o1 = i1;
            var o2 = i2;
            if (square) {
                if (Math.abs(o1.dot(block.right)) > Math.abs(o1.dot(block.up))) {
                    o1 = o1.times(1 / Math.abs(o1.dot(block.right)));
                }
                else {
                    o1 = o1.times(1 / Math.abs(o1.dot(block.up)));
                }
                if (Math.abs(o2.dot(block.right)) > Math.abs(o2.dot(block.up))) {
                    o2 = o2.times(1 / Math.abs(o2.dot(block.right)));
                }
                else {
                    o2 = o2.times(1 / Math.abs(o2.dot(block.up)));
                }
            }
            this.createQuad(i1.times(innerRadius).plus(center), i2.times(innerRadius).plus(center), o2.times(outerRadius).plus(center), o1.times(outerRadius).plus(center), inverted);
        }
    }
    createCircle(block, radius, offset, inverted = false) {
        let center = block.getCylinderOrigin(this).plus(block.forward.times(offset));
        for (var i = 0; i < this.measurements.subdivisionsPerQuarter; i++) {
            let p1 = block.getOnCircle(Math.PI / 2 * i / this.measurements.subdivisionsPerQuarter, radius);
            let p2 = block.getOnCircle(Math.PI / 2 * (i + 1) / this.measurements.subdivisionsPerQuarter, radius);
            if (inverted) {
                this.triangles.push(new Triangle(center.plus(p1), center, center.plus(p2)));
            }
            else {
                this.triangles.push(new Triangle(center, center.plus(p1), center.plus(p2)));
            }
        }
    }
    createCylinder(block, offset, radius, distance, inverted = false) {
        let center = block.getCylinderOrigin(this).plus(block.forward.times(offset));
        for (var i = 0; i < this.measurements.subdivisionsPerQuarter; i++) {
            let v1 = block.getOnCircle(Math.PI / 2 * i / this.measurements.subdivisionsPerQuarter);
            let v2 = block.getOnCircle(Math.PI / 2 * (i + 1) / this.measurements.subdivisionsPerQuarter);
            this.createQuadWithNormals(center.plus(v1.times(radius)), center.plus(v2.times(radius)), center.plus(v2.times(radius)).plus(block.forward.times(distance)), center.plus(v1.times(radius)).plus(block.forward.times(distance)), v1, v2, v2, v1, !inverted);
        }
    }
    tinyIndexToWorld(p) {
        let i = Math.floor((p + 1) / 3);
        let j = p - i * 3;
        var f = 0.5 * i;
        if (j == 0) {
            f += this.measurements.edgeMargin;
        }
        else if (j == 1) {
            f += 0.5 - this.measurements.edgeMargin;
        }
        return f;
    }
    tinyBlockToWorld(position) {
        return new Vector3(this.tinyIndexToWorld(position.x), this.tinyIndexToWorld(position.y), this.tinyIndexToWorld(position.z));
    }
}
class PartMeshGenerator extends MeshGenerator {
    smallBlocks;
    tinyBlocks;
    constructor(part, measurements) {
        super(measurements);
        this.smallBlocks = part.createSmallBlocks();
        this.createDummyBlocks();
        this.updateRounded();
        this.createTinyBlocks();
        this.processTinyBlocks();
        this.checkInteriors();
        this.mergeSimilarBlocks();
        this.renderPerpendicularRoundedAdapters();
        this.renderRoundedExteriors();
        this.renderInteriors();
        this.renderAttachments();
        this.renderTinyBlockFaces();
    }
    updateRounded() {
        var perpendicularRoundedAdapters = [];
        for (var block of this.smallBlocks.values()) {
            if (block.isAttachment) {
                block.rounded = true;
                continue;
            }
            if (!block.rounded) {
                continue;
            }
            var next = this.smallBlocks.getOrNull(block.position.plus(block.forward));
            if (next != null && next.orientation == block.orientation && next.quadrant != block.quadrant) {
                block.rounded = false;
                continue;
            }
            var previous = this.smallBlocks.getOrNull(block.position.minus(block.forward));
            if (previous != null && previous.orientation == block.orientation && previous.quadrant != block.quadrant) {
                block.rounded = false;
                continue;
            }
            var neighbor1 = this.smallBlocks.getOrNull(block.position.plus(block.horizontal));
            var neighbor2 = this.smallBlocks.getOrNull(block.position.plus(block.vertical));
            if ((neighbor1 == null || (neighbor1.isAttachment && neighbor1.forward.dot(block.right) == 0))
                && (neighbor2 == null || (neighbor2.isAttachment && neighbor2.forward.dot(block.up) == 0))) {
                continue;
            }
            if (this.createPerpendicularRoundedAdapterIfPossible(block)) {
                perpendicularRoundedAdapters.push(block);
                continue;
            }
            block.rounded = false;
        }
        // Remove adapters where the neighbor was later changed from rounded to not rounded
        var anythingChanged;
        do {
            anythingChanged = false;
            for (var block of perpendicularRoundedAdapters) {
                if (block.perpendicularRoundedAdapter != null && !block.perpendicularRoundedAdapter.neighbor.rounded) {
                    block.perpendicularRoundedAdapter = null;
                    block.rounded = false;
                    anythingChanged = true;
                }
            }
        } while (anythingChanged);
    }
    createDummyBlocks() {
        var addedAnything = false;
        for (var block of this.smallBlocks.values()) {
            if (!block.isAttachment) {
                continue;
            }
            var affectedPositions = [
                block.position,
                block.position.minus(block.horizontal),
                block.position.minus(block.vertical),
                block.position.minus(block.horizontal).minus(block.vertical)
            ];
            for (var forwardDirection = -1; forwardDirection <= 1; forwardDirection += 2) {
                var count = countInArray(affectedPositions, (p) => this.smallBlocks.containsKey(p.plus(block.forward.times(forwardDirection))));
                if (count != 0 && count != 4) {
                    var source = new Block(block.orientation, BlockType.Solid, true);
                    for (var position of affectedPositions) {
                        var targetPosition = position.plus(block.forward.times(forwardDirection));
                        if (!this.smallBlocks.containsKey(targetPosition)) {
                            this.smallBlocks.set(targetPosition, new SmallBlock(this.smallBlocks.get(position).quadrant, targetPosition, source));
                        }
                    }
                    addedAnything = true;
                }
            }
        }
        if (addedAnything) {
            this.createDummyBlocks();
        }
    }
    createPerpendicularRoundedAdapterIfPossible(block) {
        var neighbor1 = this.smallBlocks.getOrNull(block.position.plus(block.horizontal));
        var neighbor2 = this.smallBlocks.getOrNull(block.position.plus(block.vertical));
        var hasHorizontalNeighbor = neighbor2 == null && neighbor1 != null && neighbor1.forward.dot(block.horizontal) != 0 && neighbor1.rounded;
        var hasVerticalNeighbor = neighbor1 == null && neighbor2 != null && neighbor2.forward.dot(block.vertical) != 0 && neighbor2.rounded;
        if (hasHorizontalNeighbor == hasVerticalNeighbor) {
            return false;
        }
        var adapter = new PerpendicularRoundedAdapter();
        adapter.directionToNeighbor = hasVerticalNeighbor ? block.vertical : block.horizontal;
        adapter.isVertical = hasVerticalNeighbor;
        adapter.neighbor = hasHorizontalNeighbor ? neighbor1 : neighbor2;
        adapter.facesForward = block.forward.dot(adapter.neighbor.horizontal.plus(adapter.neighbor.vertical)) < 0;
        adapter.sourceBlock = block;
        if (!this.smallBlocks.containsKey(block.position.plus(block.forward.times(adapter.facesForward ? 1 : -1)))) {
            return false;
        }
        block.perpendicularRoundedAdapter = adapter;
        return true;
    }
    createTinyBlocks() {
        this.tinyBlocks = new VectorDictionary();
        for (let block of this.smallBlocks.values()) {
            if (block.isAttachment) {
                continue;
            }
            let pos = block.position;
            for (var a = -1; a <= 1; a++) {
                for (var b = -1; b <= 1; b++) {
                    for (var c = -1; c <= 1; c++) {
                        if (this.isSmallBlock(pos.plus(new Vector3(a, 0, 0)))
                            && this.isSmallBlock(pos.plus(new Vector3(0, b, 0)))
                            && this.isSmallBlock(pos.plus(new Vector3(0, 0, c)))
                            && this.isSmallBlock(pos.plus(new Vector3(a, b, c)))
                            && this.isSmallBlock(pos.plus(new Vector3(a, b, 0)))
                            && this.isSmallBlock(pos.plus(new Vector3(a, 0, c)))
                            && this.isSmallBlock(pos.plus(new Vector3(0, b, c)))) {
                            this.createTinyBlock(pos.times(3).plus(new Vector3(a, b, c)), block);
                        }
                    }
                }
            }
        }
        for (let block of this.smallBlocks.values()) {
            if (!block.isAttachment) {
                continue;
            }
            for (var a = -2; a <= 2; a++) {
                var neighbor = block.position.plus(block.forward.times(sign(a)));
                if (!this.smallBlocks.containsKey(neighbor) || (Math.abs(a) >= 2 && this.smallBlocks.get(neighbor).isAttachment)) {
                    continue;
                }
                for (var b = -1; b <= 0; b++) {
                    for (var c = -1; c <= 0; c++) {
                        this.createTinyBlock(block.position.times(3).plus(block.forward.times(a)).plus(block.horizontal.times(b)).plus(block.vertical.times(c)), block);
                    }
                }
            }
        }
    }
    isTinyBlock(position) {
        return this.tinyBlocks.containsKey(position) && !this.tinyBlocks.get(position).isAttachment;
    }
    pushBlock(smallBlock, forwardFactor) {
        var nextBlock = this.smallBlocks.getOrNull(smallBlock.position.plus(smallBlock.forward.times(forwardFactor)));
        for (var a = -2; a <= 2; a++) {
            for (var b = -2; b <= 2; b++) {
                var from = smallBlock.position.times(3)
                    .plus(smallBlock.right.times(a))
                    .plus(smallBlock.up.times(b))
                    .plus(smallBlock.forward.times(forwardFactor));
                var to = from.plus(smallBlock.forward.times(forwardFactor));
                if (!this.tinyBlocks.containsKey(to)) {
                    continue;
                }
                if (!this.tinyBlocks.containsKey(from)) {
                    this.tinyBlocks.remove(to);
                    continue;
                }
                if (smallBlock.orientation == nextBlock.orientation) {
                    if (Math.abs(a) < 2 && Math.abs(b) < 2) {
                        this.tinyBlocks.get(to).rounded = true;
                    }
                }
                else {
                    this.createTinyBlock(to, this.tinyBlocks.get(from));
                }
            }
        }
    }
    processTinyBlocks() {
        // Disable interiors when adjacent quadrants are missing
        for (var block of this.tinyBlocks.values()) {
            if (block.isCenter
                && !block.isAttachment
                && (block.hasInterior || block.rounded)
                && (!this.isTinyBlock(block.position.minus(block.horizontal.times(3))) || !this.isTinyBlock(block.position.minus(block.vertical.times(3))))) {
                for (var a = -1; a <= 1; a++) {
                    for (var b = -1; b <= 1; b++) {
                        var position = block.position.plus(block.right.times(a)).plus(block.up.times(b));
                        if (this.tinyBlocks.containsKey(position)) {
                            this.tinyBlocks.get(position).rounded = false;
                            this.tinyBlocks.get(position).hasInterior = false;
                        }
                    }
                }
            }
        }
        for (var smallBlock of this.smallBlocks.values()) {
            var nextBlock = this.smallBlocks.getOrNull(smallBlock.position.plus(smallBlock.forward));
            // Offset rounded to non rounded transitions to make them flush
            if (smallBlock.rounded && nextBlock != null && !nextBlock.rounded && smallBlock.perpendicularRoundedAdapter == null) {
                this.pushBlock(smallBlock, 1);
            }
            var previousBlock = this.smallBlocks.getOrNull(smallBlock.position.minus(smallBlock.forward));
            // Offset rounded to non rounded transitions to make them flush
            if (smallBlock.rounded && previousBlock != null && !previousBlock.rounded && smallBlock.perpendicularRoundedAdapter == null) {
                this.pushBlock(smallBlock, -1);
            }
            if (smallBlock.rounded && nextBlock != null && nextBlock.rounded && smallBlock.orientation != nextBlock.orientation) {
                this.pushBlock(smallBlock, 1);
            }
            if (smallBlock.rounded && previousBlock != null && previousBlock.rounded && smallBlock.orientation != previousBlock.orientation) {
                this.pushBlock(smallBlock, -1);
            }
        }
    }
    // Sets HasInterior to false for all tiny blocks that do not form coherent blocks with their neighbors
    checkInteriors() {
        for (var block of this.tinyBlocks.values()) {
            if (!block.isCenter || !block.hasInterior) {
                continue;
            }
            for (var a = 0; a <= 1; a++) {
                for (var b = 1 - a; b <= 1; b++) {
                    var neighborPos = block.position.minus(block.horizontal.times(3 * a)).minus(block.vertical.times(3 * b));
                    if (!this.tinyBlocks.containsKey(neighborPos)) {
                        block.hasInterior = false;
                    }
                    else {
                        var neighbor = this.tinyBlocks.get(neighborPos);
                        if (block.orientation != neighbor.orientation
                            || block.type != neighbor.type
                            || neighbor.localX != block.localX - a * block.directionX
                            || neighbor.localY != block.localY - b * block.directionY) {
                            block.hasInterior = false;
                        }
                    }
                }
            }
        }
    }
    getPerpendicularRoundedNeighborOrNull(block) {
        var verticalNeighbor = this.smallBlocks.getOrNull(block.smallBlockPosition.plus(block.vertical));
        var horizontalNeighbor = this.smallBlocks.getOrNull(block.smallBlockPosition.plus(block.horizontal));
        var neighbor = verticalNeighbor != null ? verticalNeighbor : horizontalNeighbor;
        var verticalOrHorizontal = verticalNeighbor != null ? block.vertical : block.horizontal;
        if (neighbor != null && neighbor.rounded && neighbor.forward.dot(verticalOrHorizontal) != 0) {
            return neighbor;
        }
        else {
            return null;
        }
    }
    getPerpendicularRoundedNeighborOrNull2(block) {
        var smallBlock = this.smallBlocks.get(block.smallBlockPosition);
        if (smallBlock.perpendicularRoundedAdapter != null) {
            return smallBlock.perpendicularRoundedAdapter.neighbor;
        }
        else {
            return null;
        }
    }
    preventMergingForPerpendicularRoundedBlock(block1, block2) {
        if (!block1.rounded || !block2.rounded || !block1.isCenter) {
            return false;
        }
        var neighbor1 = this.getPerpendicularRoundedNeighborOrNull(block1);
        var neighbor2 = this.getPerpendicularRoundedNeighborOrNull(block2);
        var inside1 = neighbor1 != null && block1.position.minus(neighbor1.position.times(3)).dot(neighbor1.vertical.plus(neighbor1.horizontal)) <= 0;
        var inside2 = neighbor2 != null && block2.position.minus(neighbor2.position.times(3)).dot(neighbor2.vertical.plus(neighbor2.horizontal)) <= 0;
        return inside1 != inside2 || (inside1 && inside2 && !neighbor1.position.equals(neighbor2.position));
    }
    mergeSimilarBlocks() {
        for (var block of this.tinyBlocks.values()) {
            if (block.isExteriorMerged) {
                continue;
            }
            var amount = 0;
            while (true) {
                var pos = block.position.plus(block.forward.times(amount + 1));
                if (!this.tinyBlocks.containsKey(pos)) {
                    break;
                }
                var nextBlock = this.tinyBlocks.get(pos);
                if (nextBlock.orientation != block.orientation
                    || nextBlock.quadrant != block.quadrant
                    || nextBlock.isAttachment != block.isAttachment
                    || nextBlock.hasInterior != block.hasInterior
                    || (nextBlock.isAttachment && (nextBlock.type != block.type))
                    || nextBlock.rounded != block.rounded
                    || this.isTinyBlock(block.position.plus(block.right)) != this.isTinyBlock(nextBlock.position.plus(block.right))
                    || this.isTinyBlock(block.position.minus(block.right)) != this.isTinyBlock(nextBlock.position.minus(block.right))
                    || this.isTinyBlock(block.position.plus(block.up)) != this.isTinyBlock(nextBlock.position.plus(block.up))
                    || this.isTinyBlock(block.position.minus(block.up)) != this.isTinyBlock(nextBlock.position.minus(block.up))
                    || this.preventMergingForPerpendicularRoundedBlock(this.tinyBlocks.get(block.position.plus(block.forward.times(amount))), nextBlock)) {
                    break;
                }
                amount += nextBlock.exteriorMergedBlocks;
                nextBlock.isExteriorMerged = true;
                if (nextBlock.exteriorMergedBlocks != 1) {
                    break;
                }
            }
            block.exteriorMergedBlocks += amount;
        }
        for (var block of this.tinyBlocks.values()) {
            if (block.isInteriorMerged || !block.hasInterior) {
                continue;
            }
            var amount = 0;
            while (true) {
                var pos = block.position.plus(block.forward.times(amount + 1));
                if (!this.tinyBlocks.containsKey(pos)) {
                    break;
                }
                var nextBlock = this.tinyBlocks.get(pos);
                if (!nextBlock.hasInterior
                    || nextBlock.orientation != block.orientation
                    || nextBlock.quadrant != block.quadrant
                    || nextBlock.type != block.type) {
                    break;
                }
                amount += nextBlock.interiorMergedBlocks;
                nextBlock.isInteriorMerged = true;
                if (nextBlock.interiorMergedBlocks != 1) {
                    break;
                }
            }
            block.interiorMergedBlocks += amount;
        }
    }
    isSmallBlock(position) {
        return this.smallBlocks.containsKey(position) && !this.smallBlocks.get(position).isAttachment;
    }
    createTinyBlock(position, source) {
        this.tinyBlocks.set(position, new TinyBlock(position, source));
    }
    getNextBlock(block, interior) {
        var mergedAmount = interior ? block.interiorMergedBlocks : block.exteriorMergedBlocks;
        return this.tinyBlocks.getOrNull(block.position.plus(block.forward.times(mergedAmount)));
    }
    getPreviousBlock(block) {
        return this.tinyBlocks.getOrNull(block.position.minus(block.forward));
    }
    hasOpenEnd(block, interior) {
        var pos = block.position;
        var mergedAmount = interior ? block.interiorMergedBlocks : block.exteriorMergedBlocks;
        return !this.tinyBlocks.containsKey(pos.plus(block.forward.times(mergedAmount)))
            && !this.tinyBlocks.containsKey(pos.plus(block.forward.times(mergedAmount)).minus(block.horizontal.times(3)))
            && !this.tinyBlocks.containsKey(pos.plus(block.forward.times(mergedAmount)).minus(block.vertical.times(3)))
            && !this.tinyBlocks.containsKey(pos.plus(block.forward.times(mergedAmount)).minus(block.horizontal.times(3)).minus(block.vertical.times(3)));
    }
    hasOpenStart(block) {
        var pos = block.position;
        return !this.tinyBlocks.containsKey(pos.minus(block.forward))
            && !this.tinyBlocks.containsKey(pos.minus(block.forward).minus(block.horizontal.times(3)))
            && !this.tinyBlocks.containsKey(pos.minus(block.forward).minus(block.vertical.times(3)))
            && !this.tinyBlocks.containsKey(pos.minus(block.forward).minus(block.horizontal.times(3)).minus(block.vertical.times(3)));
    }
    hideStartEndFaces(position, block, forward) {
        var direction = forward ? block.forward : block.forward.times(-1);
        this.hideFaceIfExists(position, direction);
        this.hideFaceIfExists(position.minus(block.horizontal), direction);
        this.hideFaceIfExists(position.minus(block.vertical), direction);
        this.hideFaceIfExists(position.minus(block.vertical).minus(block.horizontal), direction);
    }
    hideFaceIfExists(position, direction) {
        if (this.tinyBlocks.containsKey(position)) {
            this.tinyBlocks.get(position).hideFace(direction);
        }
    }
    hideOutsideFaces(centerBlock) {
        var vertical = centerBlock.vertical;
        var horizontal = centerBlock.horizontal;
        centerBlock.hideFace(vertical);
        centerBlock.hideFace(horizontal);
        this.tinyBlocks.get(centerBlock.position.minus(vertical)).hideFace(horizontal);
        this.tinyBlocks.get(centerBlock.position.minus(horizontal)).hideFace(vertical);
    }
    renderPerpendicularRoundedAdapters() {
        for (var block of this.smallBlocks.values()) {
            if (block.perpendicularRoundedAdapter == null) {
                continue;
            }
            var adapter = block.perpendicularRoundedAdapter;
            var center = block.forward.times(this.tinyIndexToWorld(block.forward.dot(block.position) * 3 - (adapter.facesForward ? 0 : 1)))
                .plus(block.right.times((block.position.dot(block.right) + (1 - block.localX)) * 0.5))
                .plus(block.up.times((block.position.dot(block.up) + (1 - block.localY)) * 0.5));
            var radius = 0.5 - this.measurements.edgeMargin;
            var forward = block.forward;
            for (var i = 0; i < this.measurements.subdivisionsPerQuarter; i++) {
                var angle1 = Math.PI / 2 * i / this.measurements.subdivisionsPerQuarter;
                var angle2 = Math.PI / 2 * (i + 1) / this.measurements.subdivisionsPerQuarter;
                var sincos1 = 1 - (block.odd() == adapter.isVertical ? Math.sin(angle1) : Math.cos(angle1));
                var sincos2 = 1 - (block.odd() == adapter.isVertical ? Math.sin(angle2) : Math.cos(angle2));
                let vertex1 = center.plus(block.getOnCircle(angle1).times(radius)).plus(forward.times(adapter.facesForward ? 0 : radius));
                let vertex2 = center.plus(block.getOnCircle(angle2).times(radius)).plus(forward.times(adapter.facesForward ? 0 : radius));
                var vertex3 = vertex2.plus(forward.times(sincos2 * (adapter.facesForward ? 1 : -1) * radius));
                var vertex4 = vertex1.plus(forward.times(sincos1 * (adapter.facesForward ? 1 : -1) * radius));
                var normal1 = block.getOnCircle(angle1).times(adapter.facesForward ? 1 : -1);
                var normal2 = block.getOnCircle(angle2).times(adapter.facesForward ? 1 : -1);
                this.createQuadWithNormals(vertex1, vertex2, vertex3, vertex4, normal1, normal2, normal2, normal1, adapter.facesForward);
                var invertAngle = ((adapter.isVertical ? block.localY : block.localX) != 1) != adapter.facesForward;
                var vertex5 = vertex4.plus(adapter.directionToNeighbor.times(radius * sincos1));
                var vertex6 = vertex3.plus(adapter.directionToNeighbor.times(radius * sincos2));
                var normal3 = adapter.neighbor.getOnCircle(invertAngle ? angle1 : Math.PI / 2 - angle1).times(adapter.facesForward ? -1 : 1);
                var normal4 = adapter.neighbor.getOnCircle(invertAngle ? angle2 : Math.PI / 2 - angle2).times(adapter.facesForward ? -1 : 1);
                this.createQuadWithNormals(vertex5, vertex6, vertex3, vertex4, normal3, normal4, normal4, normal3, !adapter.facesForward);
            }
        }
    }
    isPerpendicularRoundedAdapter(block) {
        if (block.perpendicularRoundedAdapter == null) {
            return false;
        }
        var localForward = block.position.minus(block.perpendicularRoundedAdapter.sourceBlock.position.times(3)).dot(block.forward);
        return localForward == 0 || (localForward > 0) == block.perpendicularRoundedAdapter.facesForward;
    }
    renderRoundedExteriors() {
        var blockSizeWithoutMargin = 0.5 - this.measurements.edgeMargin;
        for (let block of this.tinyBlocks.values()) {
            if (block.isExteriorMerged || !block.isCenter || block.isAttachment) {
                continue;
            }
            var nextBlock = this.getNextBlock(block, false);
            var previousBlock = this.getPreviousBlock(block);
            var distance = block.getExteriorDepth(this);
            var hasOpenEnd = this.hasOpenEnd(block, false);
            var hasOpenStart = this.hasOpenStart(block);
            // Back cap
            if (nextBlock == null && (block.rounded || block.hasInterior)) {
                this.createCircleWithHole(block, block.hasInterior && hasOpenEnd ? this.measurements.interiorRadius : 0, blockSizeWithoutMargin, distance, false, !block.rounded);
                this.hideStartEndFaces(block.position.plus(block.forward.times(block.exteriorMergedBlocks - 1)), block, true);
            }
            // Front cap
            if (previousBlock == null && (block.rounded || block.hasInterior)) {
                this.createCircleWithHole(block, block.hasInterior && hasOpenStart ? this.measurements.interiorRadius : 0, blockSizeWithoutMargin, 0, true, !block.rounded);
                this.hideStartEndFaces(block.position, block, false);
            }
            if (block.rounded) {
                if (!this.isPerpendicularRoundedAdapter(block)) {
                    this.createCylinder(block, 0, blockSizeWithoutMargin, distance);
                    // Rounded to non rounded adapter
                    if (nextBlock != null && !nextBlock.rounded) {
                        this.createCircleWithHole(block, blockSizeWithoutMargin, blockSizeWithoutMargin, distance, true, true);
                    }
                    if (previousBlock != null && !previousBlock.rounded) {
                        this.createCircleWithHole(block, blockSizeWithoutMargin, blockSizeWithoutMargin, 0, false, true);
                    }
                }
                // Rounded corners
                for (var i = 0; i < block.exteriorMergedBlocks; i++) {
                    this.hideOutsideFaces(this.tinyBlocks.get(block.position.plus(block.forward.times(i))));
                }
            }
        }
    }
    renderInteriors() {
        for (let block of this.tinyBlocks.values()) {
            if (block.isInteriorMerged || !block.isCenter || !block.hasInterior) {
                continue;
            }
            if (block.type == BlockType.PinHole) {
                this.renderPinHoleInterior(block);
            }
            else if (block.type == BlockType.AxleHole) {
                this.renderAxleHoleInterior(block);
            }
        }
    }
    renderAttachments() {
        for (var block of this.tinyBlocks.values()) {
            if (block.isExteriorMerged || !block.isCenter) {
                continue;
            }
            switch (block.type) {
                case BlockType.Pin:
                    this.renderPin(block);
                    break;
                case BlockType.Axle:
                    this.renderAxle(block);
                    break;
                case BlockType.BallJoint:
                    this.renderBallJoint(block);
                    break;
            }
        }
    }
    renderLip(block, zOffset) {
        var center = block.getCylinderOrigin(this).plus(block.forward.times(zOffset));
        for (var i = 0; i < this.measurements.subdivisionsPerQuarter; i++) {
            var out1 = block.getOnCircle(i / 2 * Math.PI / this.measurements.subdivisionsPerQuarter);
            var out2 = block.getOnCircle((i + 1) / 2 * Math.PI / this.measurements.subdivisionsPerQuarter);
            for (var j = 0; j < this.measurements.lipSubdivisions; j++) {
                var angleJ = j * Math.PI / this.measurements.lipSubdivisions;
                var angleJ2 = (j + 1) * Math.PI / this.measurements.lipSubdivisions;
                this.createQuadWithNormals(center.plus(out1.times(this.measurements.pinRadius)).plus(out1.times(Math.sin(angleJ) * this.measurements.pinLipRadius).plus(block.forward.times(Math.cos(angleJ) * this.measurements.pinLipRadius))), center.plus(out2.times(this.measurements.pinRadius)).plus(out2.times(Math.sin(angleJ) * this.measurements.pinLipRadius).plus(block.forward.times(Math.cos(angleJ) * this.measurements.pinLipRadius))), center.plus(out2.times(this.measurements.pinRadius)).plus(out2.times(Math.sin(angleJ2) * this.measurements.pinLipRadius).plus(block.forward.times(Math.cos(angleJ2) * this.measurements.pinLipRadius))), center.plus(out1.times(this.measurements.pinRadius)).plus(out1.times(Math.sin(angleJ2) * this.measurements.pinLipRadius).plus(block.forward.times(Math.cos(angleJ2) * this.measurements.pinLipRadius))), out1.times(-Math.sin(angleJ)).plus(block.forward.times(-Math.cos(angleJ))), out2.times(-Math.sin(angleJ)).plus(block.forward.times(-Math.cos(angleJ))), out2.times(-Math.sin(angleJ2)).plus(block.forward.times(-Math.cos(angleJ2))), out1.times(-Math.sin(angleJ2)).plus(block.forward.times(-Math.cos(angleJ2))));
            }
        }
    }
    renderPin(block) {
        var nextBlock = this.getNextBlock(block, false);
        var previousBlock = this.getPreviousBlock(block);
        var distance = block.getExteriorDepth(this);
        var startOffset = (previousBlock != null && previousBlock.isAttachment && previousBlock.type != BlockType.Pin) ? this.measurements.attachmentAdapterSize : 0;
        if (previousBlock == null) {
            startOffset += 2 * this.measurements.pinLipRadius;
        }
        var endOffset = (nextBlock != null && nextBlock.isAttachment && nextBlock.type != BlockType.Pin) ? this.measurements.attachmentAdapterSize : 0;
        if (nextBlock == null) {
            endOffset += 2 * this.measurements.pinLipRadius;
        }
        this.createCylinder(block, startOffset, this.measurements.pinRadius, distance - startOffset - endOffset);
        if (nextBlock == null) {
            this.createCircle(block, this.measurements.pinRadius, distance, true);
            this.renderLip(block, distance - this.measurements.pinLipRadius);
        }
        if (previousBlock == null) {
            this.createCircle(block, this.measurements.pinRadius, 0);
            this.renderLip(block, this.measurements.pinLipRadius);
        }
        if (nextBlock != null && !nextBlock.isAttachment) {
            this.createCircleWithHole(block, this.measurements.pinRadius, 0.5 - this.measurements.edgeMargin, distance, true, !nextBlock.rounded);
            this.hideStartEndFaces(nextBlock.position, block, false);
        }
        if (previousBlock != null && !previousBlock.isAttachment) {
            this.createCircleWithHole(block, this.measurements.pinRadius, 0.5 - this.measurements.edgeMargin, 0, false, !previousBlock.rounded);
            this.hideStartEndFaces(previousBlock.position, block, true);
        }
        if (nextBlock != null && nextBlock.isAttachment && nextBlock.type != BlockType.Pin) {
            this.createCircleWithHole(block, this.measurements.pinRadius, this.measurements.attachmentAdapterRadius, distance - this.measurements.attachmentAdapterSize, true);
        }
        if (previousBlock != null && previousBlock.isAttachment && previousBlock.type != BlockType.Pin) {
            this.createCircleWithHole(block, this.measurements.pinRadius, this.measurements.attachmentAdapterRadius, this.measurements.attachmentAdapterSize);
            this.createCylinder(block, -this.measurements.attachmentAdapterSize, this.measurements.attachmentAdapterRadius, this.measurements.attachmentAdapterSize * 2);
        }
    }
    renderAxle(block) {
        var nextBlock = this.getNextBlock(block, false);
        var previousBlock = this.getPreviousBlock(block);
        var start = block.getCylinderOrigin(this);
        var end = start.plus(block.forward.times(block.getExteriorDepth(this)));
        if (previousBlock != null && previousBlock.isAttachment && previousBlock.type != BlockType.Axle) {
            start = start.plus(block.forward.times(this.measurements.attachmentAdapterSize));
        }
        if (nextBlock != null && nextBlock.isAttachment && nextBlock.type != BlockType.Axle) {
            end = end.minus(block.forward.times(this.measurements.attachmentAdapterSize));
        }
        var horizontalInner = block.horizontal.times(this.measurements.axleSizeInner);
        var horizontalOuter = block.horizontal.times(this.measurements.axleSizeOuter);
        var verticalInner = block.vertical.times(this.measurements.axleSizeInner);
        var verticalOuter = block.vertical.times(this.measurements.axleSizeOuter);
        var odd = block.odd();
        this.createQuad(start.plus(horizontalInner).plus(verticalInner), start.plus(horizontalInner).plus(verticalOuter), end.plus(horizontalInner).plus(verticalOuter), end.plus(horizontalInner).plus(verticalInner), odd);
        this.createQuad(start.plus(horizontalInner).plus(verticalInner), start.plus(horizontalOuter).plus(verticalInner), end.plus(horizontalOuter).plus(verticalInner), end.plus(horizontalInner).plus(verticalInner), !odd);
        this.createQuad(end.plus(horizontalOuter), start.plus(horizontalOuter), start.plus(horizontalOuter).plus(verticalInner), end.plus(horizontalOuter).plus(verticalInner), odd);
        this.createQuad(end.plus(verticalOuter), start.plus(verticalOuter), start.plus(verticalOuter).plus(horizontalInner), end.plus(verticalOuter).plus(horizontalInner), !odd);
        if (nextBlock == null) {
            this.createQuad(end.plus(horizontalInner).plus(verticalInner), end.plus(verticalInner), end, end.plus(horizontalInner), odd);
            this.createQuad(end.plus(horizontalInner), end.plus(horizontalOuter), end.plus(horizontalOuter).plus(verticalInner), end.plus(horizontalInner).plus(verticalInner), odd);
            this.createQuad(end.plus(verticalInner), end.plus(verticalOuter), end.plus(verticalOuter).plus(horizontalInner), end.plus(verticalInner).plus(horizontalInner), !odd);
        }
        if (previousBlock == null) {
            this.createQuad(start.plus(horizontalInner).plus(verticalInner), start.plus(verticalInner), start, start.plus(horizontalInner), !odd);
            this.createQuad(start.plus(horizontalInner), start.plus(horizontalOuter), start.plus(horizontalOuter).plus(verticalInner), start.plus(horizontalInner).plus(verticalInner), !odd);
            this.createQuad(start.plus(verticalInner), start.plus(verticalOuter), start.plus(verticalOuter).plus(horizontalInner), start.plus(verticalInner).plus(horizontalInner), odd);
        }
        var blockSizeWithoutMargin = 0.5 - this.measurements.edgeMargin;
        if (nextBlock != null && nextBlock.type != block.type && !nextBlock.rounded) {
            this.createQuad(end.plus(block.horizontal.times(blockSizeWithoutMargin)), end.plus(horizontalOuter), end.plus(horizontalOuter).plus(verticalInner), end.plus(block.horizontal.times(blockSizeWithoutMargin)).plus(verticalInner), odd);
            this.createQuad(end.plus(block.vertical.times(blockSizeWithoutMargin)), end.plus(verticalOuter), end.plus(verticalOuter).plus(horizontalInner), end.plus(block.vertical.times(blockSizeWithoutMargin)).plus(horizontalInner), !odd);
            this.createQuad(end.plus(horizontalInner).plus(verticalInner), end.plus(block.horizontal.times(blockSizeWithoutMargin)).plus(verticalInner), end.plus(block.horizontal.times(blockSizeWithoutMargin)).plus(block.vertical.times(blockSizeWithoutMargin)), end.plus(horizontalInner).plus(block.vertical.times(blockSizeWithoutMargin)), !odd);
        }
        if (previousBlock != null && previousBlock.type != block.type && !previousBlock.rounded) {
            this.createQuad(start.plus(block.horizontal.times(blockSizeWithoutMargin)), start.plus(horizontalOuter), start.plus(horizontalOuter).plus(verticalInner), start.plus(block.horizontal.times(blockSizeWithoutMargin)).plus(verticalInner), !odd);
            this.createQuad(start.plus(block.vertical.times(blockSizeWithoutMargin)), start.plus(verticalOuter), start.plus(verticalOuter).plus(horizontalInner), start.plus(block.vertical.times(blockSizeWithoutMargin)).plus(horizontalInner), odd);
            this.createQuad(start.plus(horizontalInner).plus(verticalInner), start.plus(block.horizontal.times(blockSizeWithoutMargin)).plus(verticalInner), start.plus(block.horizontal.times(blockSizeWithoutMargin)).plus(block.vertical.times(blockSizeWithoutMargin)), start.plus(horizontalInner).plus(block.vertical.times(blockSizeWithoutMargin)), odd);
        }
        if (nextBlock != null && nextBlock.type != block.type && nextBlock.rounded) {
            this.createAxleToCircleAdapter(end, block, nextBlock.isAttachment ? this.measurements.attachmentAdapterRadius : blockSizeWithoutMargin);
        }
        if (previousBlock != null && previousBlock.type != block.type && previousBlock.rounded) {
            this.createAxleToCircleAdapter(start, block, previousBlock.isAttachment ? this.measurements.attachmentAdapterRadius : blockSizeWithoutMargin, true);
        }
        if (nextBlock != null && !nextBlock.isAttachment) {
            this.hideStartEndFaces(nextBlock.position, block, false);
        }
        if (previousBlock != null && !previousBlock.isAttachment) {
            this.hideStartEndFaces(previousBlock.position, block, true);
        }
        if (previousBlock != null && previousBlock.isAttachment && previousBlock.type != BlockType.Axle) {
            this.createCylinder(block, -this.measurements.attachmentAdapterSize, this.measurements.attachmentAdapterRadius, this.measurements.attachmentAdapterSize * 2);
        }
    }
    renderBallJoint(block) {
        var nextBlock = this.getNextBlock(block, false);
        var previousBlock = this.getPreviousBlock(block);
        var distance = block.getExteriorDepth(this);
        var startOffset = (previousBlock != null && previousBlock.isAttachment && previousBlock.type != BlockType.BallJoint) ? this.measurements.attachmentAdapterSize : 0;
        if (previousBlock == null) {
            startOffset += 2 * this.measurements.pinLipRadius;
        }
        var endOffset = (nextBlock != null && nextBlock.isAttachment && nextBlock.type != BlockType.BallJoint) ? this.measurements.attachmentAdapterSize : 0;
        if (nextBlock == null) {
            endOffset += 2 * this.measurements.pinLipRadius;
        }
        var ballCenterDistance;
        if (nextBlock == null) {
            var offset = mod(block.position.dot(block.forward) - 1, 3) - 1;
            ballCenterDistance = 0.5 - offset * this.measurements.edgeMargin;
        }
        else {
            var offset = mod(block.position.dot(block.forward) + block.exteriorMergedBlocks - 1, 3) - 1;
            ballCenterDistance = distance - 0.5 - offset * this.measurements.edgeMargin;
        }
        var ballCenter = block.getCylinderOrigin(this).plus(block.forward.times(ballCenterDistance));
        var angle = Math.acos(this.measurements.ballBaseRadius / this.measurements.ballRadius);
        for (var i = 0; i < this.measurements.subdivisionsPerQuarter; i++) {
            var angleStart = lerp(-angle, +angle, i / this.measurements.subdivisionsPerQuarter);
            var angleEnd = lerp(-angle, +angle, (i + 1) / this.measurements.subdivisionsPerQuarter);
            var ballCenterStart = ballCenter.plus(block.forward.times(Math.sin(angleStart) * this.measurements.ballRadius));
            var ballCenterEnd = ballCenter.plus(block.forward.times(Math.sin(angleEnd) * this.measurements.ballRadius));
            var radiusStart = this.measurements.ballRadius * Math.cos(angleStart);
            var radiusEnd = this.measurements.ballRadius * Math.cos(angleEnd);
            for (var j = 0; j < this.measurements.subdivisionsPerQuarter; j++) {
                var out1 = block.getOnCircle(j / 2 * Math.PI / this.measurements.subdivisionsPerQuarter);
                var out2 = block.getOnCircle((j + 1) / 2 * Math.PI / this.measurements.subdivisionsPerQuarter);
                this.createQuadWithNormals(ballCenterStart.plus(out2.times(radiusStart)), ballCenterStart.plus(out1.times(radiusStart)), ballCenterEnd.plus(out1.times(radiusEnd)), ballCenterEnd.plus(out2.times(radiusEnd)), out2.times(-Math.cos(angleStart)).minus(block.forward.times(Math.sin(angleStart))), out1.times(-Math.cos(angleStart)).minus(block.forward.times(Math.sin(angleStart))), out1.times(-Math.cos(angleEnd)).minus(block.forward.times(Math.sin(angleEnd))), out2.times(-Math.cos(angleEnd)).minus(block.forward.times(Math.sin(angleEnd))));
            }
        }
        var ballStart = ballCenterDistance - Math.sin(angle) * this.measurements.ballRadius;
        var ballEnd = ballCenterDistance + Math.sin(angle) * this.measurements.ballRadius;
        if (nextBlock == null) {
            this.createCircle(block, this.measurements.ballBaseRadius, ballEnd, true);
        }
        else {
            this.createCylinder(block, ballEnd, this.measurements.ballBaseRadius, distance - endOffset - ballEnd);
        }
        if (previousBlock == null) {
            this.createCircle(block, this.measurements.ballBaseRadius, ballStart);
        }
        else {
            this.createCylinder(block, startOffset, this.measurements.ballBaseRadius, ballStart - startOffset);
        }
        if (nextBlock != null && !nextBlock.isAttachment) {
            this.createCircleWithHole(block, this.measurements.ballBaseRadius, 0.5 - this.measurements.edgeMargin, distance, true, !nextBlock.rounded);
            this.hideStartEndFaces(nextBlock.position, block, false);
        }
        if (previousBlock != null && !previousBlock.isAttachment) {
            this.createCircleWithHole(block, this.measurements.ballBaseRadius, 0.5 - this.measurements.edgeMargin, 0, false, !previousBlock.rounded);
            this.hideStartEndFaces(previousBlock.position, block, true);
        }
        if (nextBlock != null && nextBlock.isAttachment && nextBlock.type != BlockType.BallJoint) {
            this.createCircleWithHole(block, this.measurements.ballBaseRadius, this.measurements.attachmentAdapterRadius, distance - this.measurements.attachmentAdapterSize, true);
        }
        if (previousBlock != null && previousBlock.isAttachment && previousBlock.type != BlockType.BallJoint) {
            this.createCircleWithHole(block, this.measurements.ballBaseRadius, this.measurements.attachmentAdapterRadius, this.measurements.attachmentAdapterSize);
            this.createCylinder(block, -this.measurements.attachmentAdapterSize, this.measurements.attachmentAdapterRadius, this.measurements.attachmentAdapterSize * 2);
        }
    }
    createAxleToCircleAdapter(center, block, radius, flipped = false) {
        var horizontalInner = block.horizontal.times(this.measurements.axleSizeInner);
        var horizontalOuter = block.horizontal.times(this.measurements.axleSizeOuter);
        var verticalInner = block.vertical.times(this.measurements.axleSizeInner);
        var verticalOuter = block.vertical.times(this.measurements.axleSizeOuter);
        var odd = block.odd();
        for (var i = 0; i < this.measurements.subdivisionsPerQuarter; i++) {
            var focus = center.copy();
            if (i < this.measurements.subdivisionsPerQuarter / 2 == !odd) {
                focus = focus.plus(horizontalInner).plus(verticalOuter);
            }
            else {
                focus = focus.plus(horizontalOuter).plus(verticalInner);
            }
            this.triangles.push(new Triangle(focus, center.plus(block.getOnCircle(Math.PI / 2 * i / this.measurements.subdivisionsPerQuarter, radius)), center.plus(block.getOnCircle(Math.PI / 2 * (i + 1) / this.measurements.subdivisionsPerQuarter, radius)), flipped));
        }
        this.triangles.push(new Triangle(center.plus(horizontalInner).plus(verticalOuter), center.plus(verticalOuter), center.plus(block.vertical.times(radius)), odd != flipped));
        this.triangles.push(new Triangle(center.plus(verticalInner).plus(horizontalOuter), center.plus(horizontalOuter), center.plus(block.horizontal.times(radius)), odd == flipped));
        this.createQuad(center.plus(verticalInner).plus(horizontalInner), center.plus(verticalOuter).plus(horizontalInner), center.plus(block.getOnCircle(45 * DEG_TO_RAD, radius)), center.plus(verticalInner).plus(horizontalOuter), odd != flipped);
    }
    showInteriorCap(currentBlock, neighbor) {
        if (neighbor == null) {
            return false;
        }
        if (neighbor.orientation != currentBlock.orientation
            || neighbor.quadrant != currentBlock.quadrant
            || !neighbor.hasInterior) {
            return true;
        }
        if (currentBlock.type == BlockType.AxleHole && neighbor.type == BlockType.PinHole
            || neighbor.type == BlockType.AxleHole && currentBlock.type == BlockType.PinHole) {
            // Pin hole to axle hole adapter
            return false;
        }
        return currentBlock.type != neighbor.type;
    }
    renderPinHoleInterior(block) {
        var nextBlock = this.getNextBlock(block, true);
        var previousBlock = this.getPreviousBlock(block);
        var distance = block.getInteriorDepth(this);
        var hasOpenEnd = this.hasOpenEnd(block, true);
        var hasOpenStart = this.hasOpenStart(block);
        var showInteriorEndCap = this.showInteriorCap(block, nextBlock) || (nextBlock == null && !hasOpenEnd);
        var showInteriorStartCap = this.showInteriorCap(block, previousBlock) || (previousBlock == null && !hasOpenStart);
        var offset = this.measurements.pinHoleOffset;
        var endMargin = showInteriorEndCap ? this.measurements.interiorEndMargin : 0;
        var startMargin = showInteriorStartCap ? this.measurements.interiorEndMargin : 0;
        var offsetStart = (hasOpenStart || showInteriorStartCap ? offset : 0) + startMargin;
        var offsetEnd = (hasOpenEnd || showInteriorEndCap ? offset : 0) + endMargin;
        var interiorRadius = this.measurements.interiorRadius;
        this.createCylinder(block, offsetStart, this.measurements.pinHoleRadius, distance - offsetStart - offsetEnd, true);
        if (hasOpenStart || showInteriorStartCap) {
            this.createCylinder(block, startMargin, interiorRadius, offset, true);
            this.createCircleWithHole(block, this.measurements.pinHoleRadius, interiorRadius, offset + startMargin, true);
        }
        if (hasOpenEnd || showInteriorEndCap) {
            this.createCylinder(block, distance - offset - endMargin, interiorRadius, offset, true);
            this.createCircleWithHole(block, this.measurements.pinHoleRadius, interiorRadius, distance - offset - endMargin, false);
        }
        if (showInteriorEndCap) {
            this.createCircle(block, interiorRadius, distance - endMargin, false);
        }
        if (showInteriorStartCap) {
            this.createCircle(block, interiorRadius, startMargin, true);
        }
    }
    renderAxleHoleInterior(block) {
        var nextBlock = this.getNextBlock(block, true);
        var previousBlock = this.getPreviousBlock(block);
        var hasOpenEnd = this.hasOpenEnd(block, true);
        var hasOpenStart = this.hasOpenStart(block);
        var showInteriorEndCap = this.showInteriorCap(block, nextBlock) || (nextBlock == null && !hasOpenEnd);
        var showInteriorStartCap = this.showInteriorCap(block, previousBlock) || (previousBlock == null && !hasOpenStart);
        var distance = block.getInteriorDepth(this);
        var holeSize = this.measurements.axleHoleSize;
        var start = block.getCylinderOrigin(this).plus(showInteriorStartCap ? block.forward.times(this.measurements.interiorEndMargin) : Vector3.zero());
        var end = start.plus(block.forward.times(distance - (showInteriorStartCap ? this.measurements.interiorEndMargin : 0) - (showInteriorEndCap ? this.measurements.interiorEndMargin : 0)));
        var axleWingAngle = Math.asin(holeSize / this.measurements.pinHoleRadius);
        var axleWingAngle2 = 90 * DEG_TO_RAD - axleWingAngle;
        var subdivAngle = 90 / this.measurements.subdivisionsPerQuarter * DEG_TO_RAD;
        var adjustedRadius = this.measurements.pinHoleRadius * Math.cos(subdivAngle / 2) / Math.cos(subdivAngle / 2 - (axleWingAngle - Math.floor(axleWingAngle / subdivAngle) * subdivAngle));
        this.createQuad(start.plus(block.horizontal.times(holeSize)).plus(block.vertical.times(holeSize)), start.plus(block.getOnCircle(axleWingAngle, adjustedRadius)), end.plus(block.getOnCircle(axleWingAngle, adjustedRadius)), end.plus(block.horizontal.times(holeSize)).plus(block.vertical.times(holeSize)), true);
        this.createQuad(start.plus(block.horizontal.times(holeSize)).plus(block.vertical.times(holeSize)), start.plus(block.getOnCircle(axleWingAngle2, adjustedRadius)), end.plus(block.getOnCircle(axleWingAngle2, adjustedRadius)), end.plus(block.horizontal.times(holeSize)).plus(block.vertical.times(holeSize)), false);
        for (var i = 0; i < this.measurements.subdivisionsPerQuarter; i++) {
            var angle1 = lerp(0, 90, i / this.measurements.subdivisionsPerQuarter) * DEG_TO_RAD;
            var angle2 = lerp(0, 90, (i + 1) / this.measurements.subdivisionsPerQuarter) * DEG_TO_RAD;
            var startAngleInside = angle1;
            var endAngleInside = angle2;
            var startAngleOutside = angle1;
            var endAngleOutside = angle2;
            var radius1Inside = this.measurements.pinHoleRadius;
            var radius2Inside = this.measurements.pinHoleRadius;
            var radius1Outside = this.measurements.pinHoleRadius;
            var radius2Outside = this.measurements.pinHoleRadius;
            if (angle1 < axleWingAngle && angle2 > axleWingAngle) {
                endAngleInside = axleWingAngle;
                startAngleOutside = axleWingAngle;
                radius1Outside = adjustedRadius;
                radius2Inside = adjustedRadius;
            }
            if (angle1 < axleWingAngle2 && angle2 > axleWingAngle2) {
                startAngleInside = axleWingAngle2;
                endAngleOutside = axleWingAngle2;
                radius2Outside = adjustedRadius;
                radius1Inside = adjustedRadius;
            }
            // Walls
            if (angle1 < axleWingAngle || angle2 > axleWingAngle2) {
                var v1 = block.getOnCircle(startAngleInside);
                var v2 = block.getOnCircle(endAngleInside);
                this.createQuadWithNormals(start.plus(v1.times(radius1Inside)), start.plus(v2.times(radius2Inside)), end.plus(v2.times(radius2Inside)), end.plus(v1.times(radius1Inside)), v1, v2, v2, v1, false);
            }
            // Outside caps
            if (hasOpenStart || (previousBlock != null && previousBlock.type == BlockType.PinHole && !showInteriorStartCap)) {
                if (angle2 > axleWingAngle && angle1 < axleWingAngle2) {
                    this.triangles.push(new Triangle(start.plus(block.horizontal.times(holeSize)).plus(block.vertical.times(holeSize)), start.plus(block.getOnCircle(startAngleOutside, radius1Outside)), start.plus(block.getOnCircle(endAngleOutside, radius2Outside))));
                }
            }
            if (hasOpenEnd || (nextBlock != null && nextBlock.type == BlockType.PinHole && !showInteriorEndCap)) {
                if (angle2 > axleWingAngle && angle1 < axleWingAngle2) {
                    this.triangles.push(new Triangle(end.plus(block.horizontal.times(holeSize)).plus(block.vertical.times(holeSize)), end.plus(block.getOnCircle(endAngleOutside, radius2Outside)), end.plus(block.getOnCircle(startAngleOutside, radius1Outside))));
                }
            }
            // Inside caps
            if (showInteriorEndCap && (angle1 < axleWingAngle || angle2 > axleWingAngle2)) {
                this.triangles.push(new Triangle(end, end.plus(block.getOnCircle(startAngleInside, radius1Outside)), end.plus(block.getOnCircle(endAngleInside, radius2Outside))));
            }
            if (showInteriorStartCap && (angle1 < axleWingAngle || angle2 > axleWingAngle2)) {
                this.triangles.push(new Triangle(start, start.plus(block.getOnCircle(endAngleInside, radius2Outside)), start.plus(block.getOnCircle(startAngleInside, radius1Outside))));
            }
        }
        if (hasOpenEnd) {
            this.createCircleWithHole(block, this.measurements.pinHoleRadius, this.measurements.interiorRadius, distance, false);
        }
        if (hasOpenStart) {
            this.createCircleWithHole(block, this.measurements.pinHoleRadius, this.measurements.interiorRadius, 0, true);
        }
        if (showInteriorEndCap) {
            this.triangles.push(new Triangle(end.plus(block.horizontal.times(holeSize)).plus(block.vertical.times(holeSize)), end, end.plus(block.getOnCircle(axleWingAngle, adjustedRadius))));
            this.triangles.push(new Triangle(end, end.plus(block.horizontal.times(holeSize)).plus(block.vertical.times(holeSize)), end.plus(block.getOnCircle(axleWingAngle2, adjustedRadius))));
        }
        if (showInteriorStartCap) {
            this.triangles.push(new Triangle(start, start.plus(block.horizontal.times(holeSize)).plus(block.vertical.times(holeSize)), start.plus(block.getOnCircle(axleWingAngle, adjustedRadius))));
            this.triangles.push(new Triangle(start.plus(block.horizontal.times(holeSize)).plus(block.vertical.times(holeSize)), start, start.plus(block.getOnCircle(axleWingAngle2, adjustedRadius))));
        }
    }
    isFaceVisible(position, direction) {
        var block = this.tinyBlocks.getOrNull(position);
        return block != null
            && !this.isTinyBlock(block.position.plus(direction))
            && !block.isAttachment
            && block.isFaceVisible(direction);
    }
    createTinyFace(position, size, direction) {
        var vertices = null;
        if (direction.x > 0) {
            vertices = RIGHT_FACE_VERTICES;
        }
        else if (direction.x < 0) {
            vertices = LEFT_FACE_VERTICES;
        }
        else if (direction.y > 0) {
            vertices = UP_FACE_VERTICES;
        }
        else if (direction.y < 0) {
            vertices = DOWN_FACE_VERTICES;
        }
        else if (direction.z > 0) {
            vertices = FORWARD_FACE_VERTICES;
        }
        else if (direction.z < 0) {
            vertices = BACK_FACE_VERTICES;
        }
        else {
            throw new Error("Invalid direction: " + direction.toString());
        }
        this.createQuad(this.tinyBlockToWorld(position.plus(vertices[0].elementwiseMultiply(size))), this.tinyBlockToWorld(position.plus(vertices[1].elementwiseMultiply(size))), this.tinyBlockToWorld(position.plus(vertices[2].elementwiseMultiply(size))), this.tinyBlockToWorld(position.plus(vertices[3].elementwiseMultiply(size))));
    }
    isRowOfVisibleFaces(position, rowDirection, faceDirection, count) {
        for (var i = 0; i < count; i++) {
            if (!this.isFaceVisible(position.plus(rowDirection.times(i)), faceDirection)) {
                return false;
            }
        }
        return true;
    }
    /* Finds a connected rectangle of visible faces in the given direction by starting with
    the supplied position and a rectangle of size 1x1 and expanding it in the 4 directions
    that are tangential to the supplied face direction, until it is no longer possible to
    expand in any direction.
    Returns the lower left corner of the rectangle and its size.
    The component of the size vector of the direction supplied by the direction parameter is
    always 1. The component of the position vector in the direction supplied by the direction
    parameter remains unchanged. */
    findConnectedFaces(position, direction) {
        var tangent1 = new Vector3(direction.x == 0 ? 1 : 0, direction.x == 0 ? 0 : 1, 0);
        var tangent2 = new Vector3(0, direction.z == 0 ? 0 : 1, direction.z == 0 ? 1 : 0);
        var size = Vector3.one();
        while (true) {
            var hasChanged = false;
            if (this.isRowOfVisibleFaces(position.minus(tangent2), tangent1, direction, size.dot(tangent1))) {
                position = position.minus(tangent2);
                size = size.plus(tangent2);
                hasChanged = true;
            }
            if (this.isRowOfVisibleFaces(position.minus(tangent1), tangent2, direction, size.dot(tangent2))) {
                position = position.minus(tangent1);
                size = size.plus(tangent1);
                hasChanged = true;
            }
            if (this.isRowOfVisibleFaces(position.plus(tangent2.times(size.dot(tangent2))), tangent1, direction, size.dot(tangent1))) {
                size = size.plus(tangent2);
                hasChanged = true;
            }
            if (this.isRowOfVisibleFaces(position.plus(tangent1.times(size.dot(tangent1))), tangent2, direction, size.dot(tangent2))) {
                size = size.plus(tangent1);
                hasChanged = true;
            }
            if (!hasChanged) {
                return [position, size];
            }
        }
    }
    hideFaces(position, size, direction) {
        for (var x = 0; x < size.x; x++) {
            for (var y = 0; y < size.y; y++) {
                for (var z = 0; z < size.z; z++) {
                    this.hideFaceIfExists(new Vector3(position.x + x, position.y + y, position.z + z), direction);
                }
            }
        }
    }
    renderTinyBlockFaces() {
        for (let block of this.tinyBlocks.values()) {
            for (let direction of FACE_DIRECTIONS) {
                if (!this.isFaceVisible(block.position, direction)) {
                    continue;
                }
                var expanded = this.findConnectedFaces(block.position, direction);
                var position = expanded[0];
                var size = expanded[1];
                this.createTinyFace(position, size, direction);
                this.hideFaces(position, size, direction);
            }
        }
    }
}
function triangularNumber(n) {
    return n * (n + 1) / 2;
}
function inverseTriangularNumber(s) {
    return Math.floor((Math.floor(Math.sqrt(8 * s + 1)) - 1) / 2);
}
function tetrahedralNumber(n) {
    return n * (n + 1) * (n + 2) / 6;
}
function inverseTetrahedralNumber(s) {
    if (s == 0) {
        return 0;
    }
    let f = Math.pow(1.73205080757 * Math.sqrt(243 * Math.pow(s, 2) - 1) + 27 * s, 1 / 3);
    return Math.floor(f / 2.08008382305 + 0.69336127435 / f - 1);
}
let DEG_TO_RAD = Math.PI / 180;
function min(iterable, selector) {
    var initialized = false;
    var minValue;
    for (let item of iterable) {
        let currentValue = selector(item);
        if (!initialized || currentValue < minValue) {
            initialized = true;
            minValue = currentValue;
        }
    }
    return minValue;
}
function sign(a) {
    if (a == 0) {
        return 0;
    }
    else if (a < 0) {
        return -1;
    }
    else {
        return 1;
    }
}
function lerp(a, b, t) {
    return a + t * (b - a);
}
function clamp(lower, upper, value) {
    if (value > upper) {
        return upper;
    }
    else if (value < lower) {
        return lower;
    }
    else {
        return value;
    }
}
function countInArray(items, selector) {
    var result = 0;
    for (var item of items) {
        if (selector(item)) {
            result++;
        }
    }
    return result;
}
function ease(value) {
    return value < 0.5 ? 2 * value * value : -1 + (4 - 2 * value) * value;
}
function mod(a, b) {
    return ((a % b) + b) % b;
}
function containsPoint(list, query) {
    for (var item of list) {
        if (query.equals(item)) {
            return true;
        }
    }
    return false;
}
// Grade8: valores padrão ajustados para a Bambu Lab P1S (PLA), testados em dez/2026.
// Os originais do Part Designer estão em ORIGINAL_PART_DESIGNER, no fim do arquivo.
class Measurements {
    technicUnit = 8;
    edgeMargin = 0.2 / this.technicUnit;
    interiorRadius = 3.1 / this.technicUnit; // Ø6,2 rebaixo — testado na P1S
    pinHoleRadius = 2.45 / this.technicUnit; // Ø4,9 — testado na P1S
    pinHoleOffset = 0.9 / this.technicUnit; // profundidade do rebaixo — testado na P1S
    axleHoleSize = 0.95 / this.technicUnit; // braço da cruz 1,9 — testado na P1S
    pinRadius = 2.315 / this.technicUnit;
    ballBaseRadius = 1.6 / this.technicUnit;
    ballRadius = 3.0 / this.technicUnit;
    pinLipRadius = 0.17 / this.technicUnit;
    axleSizeInner = 0.86 / this.technicUnit;
    axleSizeOuter = 2.15 / this.technicUnit;
    attachmentAdapterSize = 0.4 / this.technicUnit;
    attachmentAdapterRadius = 3 / this.technicUnit;
    interiorEndMargin = 0.2 / this.technicUnit;
    lipSubdivisions = 6;
    subdivisionsPerQuarter = 8;
    enforceConstraints() {
        this.lipSubdivisions = Math.max(2, Math.ceil(this.lipSubdivisions));
        this.subdivisionsPerQuarter = Math.max(2, Math.ceil(this.subdivisionsPerQuarter / 2) * 2);
        this.edgeMargin = Math.min(0.49, this.edgeMargin);
        this.interiorRadius = Math.min(0.5 - this.edgeMargin, this.interiorRadius);
        this.interiorEndMargin = Math.min(0.49, this.interiorEndMargin);
        this.pinHoleRadius = Math.min(this.interiorRadius, this.pinHoleRadius);
        this.pinHoleOffset = Math.min(0.5 - this.edgeMargin, this.pinHoleOffset);
        this.axleHoleSize = Math.min(this.interiorRadius / 2, this.axleHoleSize);
        this.pinRadius = Math.min(0.5 - this.edgeMargin, this.pinRadius);
        this.axleSizeOuter = Math.min(Math.sqrt(Math.pow(Math.min(0.5 - this.edgeMargin, this.attachmentAdapterRadius), 2.0) - Math.pow(this.axleSizeInner, 2.0)), this.axleSizeOuter);
        this.axleSizeInner = Math.min(this.axleSizeOuter, this.axleSizeInner);
        this.attachmentAdapterSize = Math.min((0.5 - this.edgeMargin) / 2, this.attachmentAdapterSize);
        this.ballBaseRadius = Math.min(this.ballBaseRadius, this.interiorRadius);
        this.ballRadius = Math.max(Math.min(this.ballRadius, 0.5 - this.attachmentAdapterSize), this.ballBaseRadius);
    }
}
const DEFAULT_MEASUREMENTS = new Measurements();
// Valores originais do Part Designer (em mm), para quem quiser voltar a eles.
const ORIGINAL_PART_DESIGNER = {
    interiorRadius: 3.2, pinHoleRadius: 2.475, pinHoleOffset: 0.89, axleHoleSize: 1.01
};
class Catalog {
    container;
    initialized = false;
    items;
    constructor() {
        this.container = document.getElementById("catalog");
        this.createCatalogItems();
        document.getElementById("catalog").addEventListener("toggle", (event) => this.onToggleCatalog(event));
    }
    onToggleCatalog(event) {
        if (event.srcElement.open && !this.initialized) {
            this.createCatalogUI();
        }
    }
    createCatalogUI() {
        var oldRenderingContext = gl;
        var canvas = document.createElement("canvas");
        canvas.style.height = "64px";
        canvas.style.width = "64px";
        this.container.appendChild(canvas);
        var camera = new Camera(canvas, 2);
        camera.clearColor = new Vector3(0.859, 0.859, 0.859);
        var partRenderer = new MeshRenderer();
        partRenderer.color = new Vector3(0.67, 0.7, 0.71);
        var partNormalDepthRenderer = new NormalDepthRenderer();
        camera.renderers.push(partRenderer);
        camera.renderers.push(partNormalDepthRenderer);
        camera.renderers.push(new ContourPostEffect());
        var measurements = new Measurements();
        for (var item of this.items) {
            var catalogLink = document.createElement("a");
            catalogLink.className = "catalogItem";
            catalogLink.href = "#part=" + item.string + "&name=" + encodeURIComponent(item.name);
            catalogLink.title = item.name;
            this.container.appendChild(catalogLink);
            var itemCanvas = document.createElement("canvas");
            catalogLink.appendChild(itemCanvas);
            itemCanvas.style.height = "64px";
            itemCanvas.style.width = "64px";
            var mesh = new PartMeshGenerator(item.part, measurements).getMesh();
            partRenderer.setMesh(mesh);
            partNormalDepthRenderer.setMesh(mesh);
            camera.size = (item.part.getSize() + 2) * 0.41;
            camera.transform = Matrix4.getTranslation(item.part.getCenter().times(-0.5))
                .times(Matrix4.getRotation(new Vector3(0, 45, -30))
                .times(Matrix4.getTranslation(new Vector3(-0.1, 0, 0))));
            camera.render();
            var context = itemCanvas.getContext("2d");
            context.canvas.width = gl.canvas.width;
            context.canvas.height = gl.canvas.height;
            context.drawImage(canvas, 0, 0);
            let itemCopy = item;
            catalogLink.addEventListener("click", (event) => this.onSelectPart(itemCopy, event));
        }
        gl = oldRenderingContext;
        this.initialized = true;
        this.container.removeChild(canvas);
    }
    createCatalogItems() {
        this.items = [
            new CatalogItem(3713, "Bushing", "0z22z2"),
            new CatalogItem(32123, "Half Bushing", "0z2"),
            new CatalogItem(43093, "Axle to Pin Connector", "0z32z37z410z4"),
            new CatalogItem(6682, "Pin with Ball", "7z50z32z3"),
            new CatalogItem(2736, "Axle with Ball", "0z42z47z5"),
            new CatalogItem(6553, "Axle 1.5 with Perpendicular Axle Connector", "1ex210z07z42z40z433x2"),
            new CatalogItem(18651, "Axle 2m with Pin", "1ez432z47z410z40z32z3"),
            new CatalogItem(2853, "Crankshaft", "8z411z40z2"),
            new CatalogItem(32054, "Long Pin with Bushing Attached", "0z32z37z310z31ez232z2"),
            new CatalogItem(32138, "Double Pin With Perpendicular Axle Hole", "11y21by29z312z34fz372z30z32z31ez332z3"),
            new CatalogItem(40147, "Beam 1 x 2 with Axle Hole and Pin Hole", "7y10y2dy11y2"),
            new CatalogItem(43857, "Beam 2", "0y17y11y1dy1"),
            new CatalogItem(17141, "Beam 3", "0y17y11ey11y1dy12dy1"),
            new CatalogItem(32316, "Beam 5", "9cy14dy11ey17y10y1c9y169y12dy1dy11y1"),
            new CatalogItem(16615, "Beam 7", "1bay1113y19cy14dy11ey17y10y1215y1155y1c9y169y12dy1dy11y1"),
            new CatalogItem(41677, "Beam 2 x 0.5 with Axle Holes", "0y27y2"),
            new CatalogItem(6632, "Beam 3 x 0.5 with Axle Hole each end", "7y11ey20y2"),
            new CatalogItem(32449, "Beam 4 x 0.5 with Axle Hole each end", "7y11ey14dy20y2"),
            new CatalogItem(11478, "Beam 5 x 0.5 with Axle Holes each end", "7y11ey14dy19cy20y2"),
            new CatalogItem(32017, "Beam 5 x 0.5", "1ey14dy19cy17y10y1"),
            new CatalogItem(3704, "Axle 2", "0z42z47z410z4"),
            new CatalogItem(4519, "Axle 3", "7z410z41ez432z40z42z4"),
            new CatalogItem(2825, "Beam 1 x 4 x 0.5 with Boss", "7y11ey14dy20y21y2"),
            new CatalogItem(33299, "Half Beam 3 with Knob and Pin", "2dy342y04y217y2ay21ey3"),
            new CatalogItem(60484, "Beam 3 x 3 T-Shaped", "17x13bx11ex17x10x12ax15bx133x111x13x1"),
            new CatalogItem(6538, "Angle Connector", "7z210z20y11y1"),
            new CatalogItem(59443, "Axle Connector", "0z22z27z210z2"),
            new CatalogItem(15555, "Pin Joiner", "0z12z17z110z1"),
            new CatalogItem(36536, "Cross Block ", "9y2fy20z12z1"),
            new CatalogItem(42003, "Cross Block 1 x 3", "0z12z19z112z122y231y2"),
            new CatalogItem(32184, "Cross Block 1 x 3 with Two Axle holes", "0y21y29z112z122y231y2"),
            new CatalogItem(41678, "Cross Block 2 x 2 Split", "4z1bz10x219z12bz113x2"),
            new CatalogItem(32291, "Cross Block With Two Pinholes", "4z1bz13x219z12bz19x2"),
            new CatalogItem(32034, "Angle Connector #2", "0z22z27y11ez232z2dy1"),
            new CatalogItem(32039, "Through Axle Connector with Bushing", "0y21y29x213x2"),
            new CatalogItem(32014, "Angle Connector #6", "9y120z234z2fy10x23x2"),
            new CatalogItem(32126, "Toggle Joint Connector", "7z210z20x1"),
            new CatalogItem(44809, "Cross Block Bent 90 Degrees with Three Pinholes", "17z129z17x10y11y111x1"),
            new CatalogItem(55615, "Cross Block beam Bent 90 Degrees with 4 Pins", "17y142x18dz3c1z34x126y182z1b4z1e6x1181z31e3z31ey30y32dy31y364x1cx112ex1"),
            new CatalogItem(48989, "Cross Block Beam 3 with Four Pins", "0y31ey31y32dy34x117y142x126y114y382y323y3afy3cx164x1"),
            new CatalogItem(63869, "Cross Block 3 x 2", "1ex17x10x117z229z233x111x13x1"),
            new CatalogItem(92907, "Cross Block 2 x 2 x 2 Bent 90 Split", "2az143z166x035x213x217x07x20x2"),
            new CatalogItem(32557, "Cross Block 2 x 3 with Four Pinholes", "9z112z119x13dx10z12z1cx125x1"),
            new CatalogItem(10197, "Beam 1m with 2 Axles 90°", "7x10z42z417y426y411x1"),
            new CatalogItem(22961, "Beam 1 with Axle", "0z42z47x111x1"),
            new CatalogItem(15100, "Hole With pin", "0z32z37x111x1"),
            new CatalogItem(98989, "Cross Block 2 x 4", "7x10x117z1bz13bz124z17bz255z211x13x1"),
            new CatalogItem(27940, "Beam 1 Hole with 2 Axles 180", "7x11ez432z40z42z411x1"),
            new CatalogItem(87082, "Long Pin with Center Hole", "0z32z37x11ez332z311x1"),
            new CatalogItem(11272, "Cross Block 2 x 3", "7x211x233x23x220x24fx29x235x2"),
            new CatalogItem(32140, "Beam 2 x 4 Bent 90 Degrees, 2 and 4 holes", "a2y153y1cfy16fy151y16dy120y12fy17y2dy2"),
            new CatalogItem(32526, "Beam Bent 90 Degrees, 3 and 5 Holes", "1ey12dy14fy16by1a0y1cdy1119y115by11c2y111by1a4y121dy115dy1d1y1"),
            new CatalogItem(32056, "Beam 3 x 3 x 0.5 Bent 90", "0y27y11ey24fy1a0y2"),
            new CatalogItem(64179, "Beam Frame 5 x 7", "3bcz1466z122z136z1525z15f6z153z176z16dey1527x13c0y12a1x11c2y111bx1a4y17c5y1459y121dy1d1y15f9x1329x1169x129bz1322z19z112z11bay10y17x11ey14dx19cy1113x1215y11y12dy1c9y111x171x1161x1"),
            new CatalogItem(14720, "Beam I Frame", "115y19ex14fx120x19y1157y1fy1d5x173x135x11bey122y1219y131y19cy10y1c9y11y1"),
            new CatalogItem(53533, "Half Beam 3 with Fork", "11y13z38z31by135x073x1d5x17x01ex14dx1"),
            new CatalogItem(4261, "Steering Arm with Two Half Pins", "31z14bz162y322y319y04y2"),
            new CatalogItem(6572, "Half Beam Fork with Ball Joint", "7z010x232x170x23z58z320z050x29fx1116x2"),
            new CatalogItem(15460, "Hole with 3 Ball Joints", "0z52z57x11ez532z517y526y511x1")
        ];
    }
    onSelectPart(item, event) {
        event.preventDefault();
        editor.carregarDoCatalogo(item.string, item.name);
    }
}
class CatalogItem {
    part = null;
    id;
    string;
    name;
    constructor(id, name, string) {
        this.id = id;
        this.name = name;
        this.string = string;
        this.part = Part.fromString(string);
    }
}
var MouseMode;
(function (MouseMode) {
    MouseMode[MouseMode["None"] = 0] = "None";
    MouseMode[MouseMode["Manipulate"] = 1] = "Manipulate";
    MouseMode[MouseMode["Translate"] = 2] = "Translate";
    MouseMode[MouseMode["Rotate"] = 3] = "Rotate";
})(MouseMode || (MouseMode = {}));
class Editor {
    camera;
    partRenderer;
    partNormalDepthRenderer;
    contourEffect;
    wireframeRenderer;
    part;
    canvas;
    // Grade8: projeto com várias partes
    projeto;
    motor = new Motor();
    othersRenderer;
    alvo = null;
    vendoFinal = false;
    uniao = null;
    uniaoChave = "";
    caixaMundo = null;
    furoVigaEscolhido = 0;
    translation = new Vector3(0, 0, 0);
    center;
    rotationX = 45;
    rotationY = -20;
    zoom = 5;
    zoomStep = 0.9;
    mouseMode = MouseMode.None;
    lastMousePosition;
    handles;
    editorState;
    style = RenderStyle.Contour;
    measurements = new Measurements();
    previousMousePostion;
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
                if (salvo.projeto)
                    this.projeto = Projeto.deJSON(salvo.projeto);
                else if (typeof salvo.peca == "string" && salvo.peca.length)
                    this.projeto = Editor.projetoSimples(salvo.peca, salvo.nome || "");
            }
            catch (e) {
                this.projeto = null;
            }
        }
        if (this.projeto == null) {
            this.projeto = Editor.projetoSimples(catalog.items.filter(i => i.name == "Beam 7")[0].string, "Beam 7");
        }
        this.setName(this.projeto.nome);
        this.sincronizarParte();
        this.displayMeasurements();
        this.editorState = new EditorState();
        this.canvas = document.getElementById('canvas');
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
        this.canvas.addEventListener("pointerdown", (event) => this.onPointerDown(event));
        this.canvas.addEventListener("pointerup", (event) => this.onPointerUp(event));
        this.canvas.addEventListener("pointercancel", (event) => this.onPointerUp(event));
        this.canvas.addEventListener("pointermove", (event) => this.onPointerMove(event));
        this.canvas.addEventListener("contextmenu", (event) => event.preventDefault());
        this.canvas.addEventListener("wheel", (event) => this.onScroll(event));
        window.addEventListener("keydown", (event) => this.onKeydown(event));
        document.getElementById("clear").addEventListener("click", (event) => this.clear());
        document.getElementById("share").addEventListener("click", (event) => this.share());
        document.getElementById("save-stl").addEventListener("click", (event) => this.saveSTL());
        document.getElementById("save-studio").addEventListener("click", (event) => this.saveStudioPart());
        document.getElementById("save-3mf").addEventListener("click", (event) => this.save3MF());
        document.getElementById("paste-code").addEventListener("click", (event) => this.pasteCode());
        window.addEventListener("hashchange", () => this.loadFromAddress());
        document.getElementById("remove").addEventListener("click", (event) => this.remove());
        document.getElementById("style").addEventListener("change", (event) => this.setRenderStyle(parseInt(event.srcElement.value)));
        window.addEventListener("resize", (e) => this.camera.onResize());
        document.getElementById("applymeasurements").addEventListener("click", (event) => this.applyMeasurements());
        document.getElementById("resetmeasurements").addEventListener("click", (event) => this.resetMeasurements());
        this.initializeEditor("type", (typeName) => this.setType(typeName));
        this.initializeEditor("orientation", (orientationName) => this.setOrientation(orientationName));
        this.initializeEditor("size", (sizeName) => this.setSize(sizeName));
        this.initializeEditor("rounded", (roundedName) => this.setRounded(roundedName));
        document.getElementById("blockeditor").addEventListener("toggle", (event) => this.onNodeEditorClick(event));
        this.getNameTextbox().addEventListener("change", (event) => this.onPartNameChange(event));
        this.getNameTextbox().addEventListener("keyup", (event) => this.onPartNameChange(event));
        this.iniciarPainelPartes();
        this.atualizarPaineis();
    }
    onNodeEditorClick(event) {
        this.atualizarCursor();
        this.camera.render();
    }
    async saveSTL() {
        const r = await this.pecaUnida();
        if (r)
            salvarArquivo(nomeDeArquivo(this.getName()) + ".stl", stlDaUniao(r, this.getName()));
    }
    async save3MF() {
        const r = await this.pecaUnida();
        if (r)
            salvarArquivo(nomeDeArquivo(this.getName()) + ".3mf", tdmfDaUniao(r, this.getName()));
    }
    async saveStudioPart() {
        const r = await this.pecaUnida();
        if (!r)
            return;
        let arquivo = nomeDeArquivo(this.getName()) + ".part";
        salvarArquivo(arquivo, StudioPartExporter.conteudoDoProjeto(this.projeto, trianglesDaUniao(r, this.measurements.technicUnit), this.getName(), arquivo));
    }
    // Une todas as partes e recorta os furos (no motor JSCAD). Guarda o resultado até a próxima mudança.
    async pecaUnida() {
        const chave = this.projeto.codigo() + "|" + JSON.stringify(perfilDoEditor(this.measurements)) + "|" + this.measurements.edgeMargin;
        if (this.uniao && this.uniaoChave == chave)
            return this.uniao;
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
        }
        catch (e) {
            this.status("");
            avisar("Não consegui unir as partes: " + (e && e.message || e), 6000);
            return null;
        }
    }
    status(texto) {
        const el = document.getElementById("status-peca");
        if (el)
            el.textContent = texto;
    }
    static projetoSimples(codigo, nome) {
        const pr = new Projeto();
        pr.nome = nome;
        const p = pr.novaBlocos("Parte 1", codigo);
        pr.ativa = p.id;
        return pr;
    }
    static projetoDoTexto(texto) {
        texto = texto.trim().replace(/^.*#/, "").replace(/^\?/, "");
        if (!texto.length)
            return null;
        const g = texto.match(/(?:^|&)g8=([^&]+)/);
        if (g)
            return Projeto.deCodigo(g[1]);
        const p = new URLSearchParams(texto.indexOf("=") >= 0 ? texto : "part=" + texto);
        if (!p.has("part"))
            return null;
        const pr = Editor.projetoSimples(p.get("part"), p.get("name") || "");
        if (!pr.partes[0].part.blocks.any())
            throw new Error("vazia");
        return pr;
    }
    static projetoDoEndereco() {
        try {
            const h = location.hash || "";
            if (h.length > 1)
                return Editor.projetoDoTexto(h);
            const q = new URLSearchParams(location.search);
            if (q.has("part"))
                return Editor.projetoSimples(q.get("part"), q.get("name") || "");
        }
        catch (e) { }
        return null;
    }
    codigoDaPeca() {
        this.projeto.nome = this.getNameTextbox().value.trim();
        return this.projeto.codigo();
    }
    escreverEndereco() {
        try {
            history.replaceState(null, "", "#" + this.codigoDaPeca());
        }
        catch (e) { }
    }
    loadFromAddress() {
        const h = (location.hash || "").replace(/^#/, "");
        if (!h.length || h == this.codigoDaPeca())
            return;
        try {
            const pr = Editor.projetoDoTexto(h);
            if (pr)
                this.trocarProjeto(pr);
        }
        catch (err) {
            avisar("Esse código de peça não é válido.");
        }
    }
    trocarProjeto(pr) {
        this.projeto = pr;
        this.alvo = null;
        this.vendoFinal = false;
        this.setName(pr.nome);
        this.sincronizarParte();
        this.updateMesh(true);
        this.atualizarPaineis();
    }
    pasteCode() {
        let texto = document.getElementById("part-code").value.trim();
        if (!texto.length) {
            avisar("Cole um código de peça no campo acima.");
            return;
        }
        try {
            const pr = Editor.projetoDoTexto(texto);
            if (!pr)
                throw new Error("inválido");
            this.trocarProjeto(pr);
            avisar("Peça carregada.");
        }
        catch (err) {
            avisar("Esse código de peça não é válido.");
        }
    }
    guardar() {
        let medidas = {};
        let padrao = DEFAULT_MEASUREMENTS;
        for (let m of NAMED_MEASUREMENTS) {
            let k = m.name;
            if (this.measurements[k] != padrao[k])
                medidas[k] = this.measurements[k];
        }
        this.projeto.nome = this.getNameTextbox().value.trim();
        guardarLocal({ projeto: this.projeto.paraJSON(), medidas: medidas });
        let campo = document.getElementById("part-code");
        if (campo && document.activeElement != campo)
            campo.value = this.codigoDaPeca();
        this.escreverEndereco();
    }
    initializeEditor(elementId, onchange) {
        var element = document.getElementById(elementId);
        for (var i = 0; i < element.children.length; i++) {
            var child = element.children[i];
            if (child.tagName.toLowerCase() == "label") {
                child.addEventListener("click", (event) => onchange(event.target.previousElementSibling.value));
            }
        }
    }
    clear() {
        if (this.projeto.ativaParte().tipo != "blocos") {
            avisar("Para tirar uma viga, apague a parte.");
            return;
        }
        this.part.blocks.clear();
        this.updateMesh();
    }
    share() {
        let codigo = this.codigoDaPeca();
        this.escreverEndereco();
        let ok = () => avisar("Código copiado. Cole no campo \"Código da peça\" para abrir de novo.");
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(codigo).then(ok, () => this.mostrarCodigo());
        }
        else {
            this.mostrarCodigo();
        }
    }
    mostrarCodigo() {
        let campo = document.getElementById("part-code");
        campo.value = this.codigoDaPeca();
        campo.focus();
        campo.select();
        avisar("Copie o código selecionado no campo.");
    }
    remove() {
        if (this.projeto.ativaParte().tipo != "blocos")
            return;
        this.part.clearBlock(this.handles.getSelectedBlock(), this.editorState.orientation);
        if (this.editorState.fullSize) {
            this.part.clearBlock(this.handles.getSelectedBlock().plus(FORWARD[this.editorState.orientation]), this.editorState.orientation);
        }
        this.updateMesh();
    }
    setType(typeName) {
        this.editorState.type = BLOCK_TYPE[typeName];
        this.updateBlock();
    }
    setOrientation(orientatioName) {
        this.editorState.orientation = ORIENTATION[orientatioName];
        this.handles.setMode(this.editorState.fullSize, this.editorState.orientation);
        this.updateBlock();
    }
    setSize(sizeName) {
        this.editorState.fullSize = sizeName == "full";
        this.handles.setMode(this.editorState.fullSize, this.editorState.orientation);
        this.camera.render();
    }
    setRounded(roundedName) {
        this.editorState.rounded = roundedName == "true";
        this.updateBlock();
    }
    setRenderStyle(style) {
        this.style = style;
        this.partNormalDepthRenderer.enabled = style == RenderStyle.Contour;
        this.contourEffect.enabled = style == RenderStyle.Contour;
        this.partRenderer.enabled = style != RenderStyle.Wireframe;
        this.othersRenderer.enabled = style != RenderStyle.Wireframe;
        this.wireframeRenderer.enabled = style == RenderStyle.SolidWireframe || style == RenderStyle.Wireframe;
        this.updateMesh();
    }
    updateBlock() {
        if (this.projeto.ativaParte().tipo != "blocos")
            return;
        this.part.placeBlockForced(this.handles.getSelectedBlock(), new Block(this.editorState.orientation, this.editorState.type, this.editorState.rounded));
        if (this.editorState.fullSize) {
            this.part.placeBlockForced(this.handles.getSelectedBlock().plus(FORWARD[this.editorState.orientation]), new Block(this.editorState.orientation, this.editorState.type, this.editorState.rounded));
        }
        this.updateMesh();
    }
    updateMesh(center = false) {
        const pr = this.projeto, ativa = pr.ativaParte();
        const M = pr.mundo(ativa);
        this.vendoFinal = false;
        let local;
        if (ativa.tipo == "blocos") {
            local = new PartMeshGenerator(ativa.part, this.measurements).getMesh();
            ativa.malhaLocal = local;
        }
        else {
            local = this.malhaDe(ativa);
        }
        this.guardar();
        this.uniao = null;
        this.status("");
        const M4 = M.matrix4();
        this.partRenderer.transform = M4;
        this.wireframeRenderer.transform = M4;
        this.partRenderer.setMesh(local);
        if (this.wireframeRenderer.enabled)
            this.wireframeRenderer.setMesh(local);
        const outros = [];
        const todos = transformarMalha(local, M);
        for (const p of pr.partes) {
            if (p === ativa)
                continue;
            for (const t of transformarMalha(this.malhaDe(p), pr.mundo(p))) {
                outros.push(t);
                todos.push(t);
            }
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
        }
        else {
            this.translation = this.translation.plus(this.getRotation().transformDirection(this.center.minus(newCenter)));
        }
        this.center = newCenter;
        this.updateTransform();
        this.handles.updateTransforms();
        this.camera.render();
    }
    // Grade8: enquadra a peça inteira, também em tela estreita (celular em pé).
    ajustarZoom() {
        if (!this.caixaMundo) {
            return;
        }
        const [a, b] = this.caixaMundo;
        const tamanho = Math.max(b.x - a.x, b.y - a.y, b.z - a.z);
        let proporcao = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight);
        this.zoom = Math.max(3, tamanho * 1.15 + 1) / Math.min(1, proporcao);
        this.camera.size = this.zoom;
    }
    getRotation() {
        return Matrix4.getRotation(new Vector3(0, this.rotationX, this.rotationY));
    }
    updateTransform() {
        this.camera.transform =
            Matrix4.getTranslation(this.center)
                .times(this.getRotation())
                .times(Matrix4.getTranslation(this.translation.plus(new Vector3(0, 0, -15))));
    }
    // Grade8: ponteiro (mouse, caneta e toque). Um dedo: puxa as setas ou gira; dois dedos: zoom e arrastar.
    toques = new Map();
    distanciaPinca = 0;
    centroPinca = [0, 0];
    onPointerDown(event) {
        if (event.pointerType == "mouse") {
            this.onMouseDown(event);
            return;
        }
        this.canvas.focus();
        try {
            this.canvas.setPointerCapture(event.pointerId);
        }
        catch (e) { }
        this.toques.set(event.pointerId, [event.clientX, event.clientY]);
        if (this.toques.size == 1) {
            if (this.handles.onMouseDown(event)) {
                this.mouseMode = MouseMode.Manipulate;
            }
            else {
                this.mouseMode = MouseMode.Rotate;
            }
            this.previousMousePostion = [event.clientX, event.clientY];
        }
        else if (this.toques.size == 2) {
            this.handles.onMouseUp();
            this.mouseMode = MouseMode.Translate;
            let [a, b] = Array.from(this.toques.values());
            this.distanciaPinca = Math.hypot(a[0] - b[0], a[1] - b[1]);
            this.centroPinca = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        }
        event.preventDefault();
    }
    onPointerUp(event) {
        if (event.pointerType == "mouse") {
            this.onMouseUp(event);
            return;
        }
        this.toques.delete(event.pointerId);
        if (this.toques.size == 0) {
            this.onMouseUp(event);
        }
        else {
            this.mouseMode = MouseMode.None;
        }
    }
    onPointerMove(event) {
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
            let c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
            if (this.distanciaPinca > 0 && d > 0) {
                this.zoom = clamp(0.5, 60, this.zoom * this.distanciaPinca / d);
                this.camera.size = this.zoom;
            }
            this.translation = this.translation.plus(new Vector3(c[0] - this.centroPinca[0], -(c[1] - this.centroPinca[1]), 0).times(this.camera.size / this.canvas.clientHeight));
            this.distanciaPinca = d;
            this.centroPinca = c;
            this.updateTransform();
            this.camera.render();
        }
        else if (this.mouseMode == MouseMode.Rotate) {
            let dx = event.clientX - this.previousMousePostion[0];
            let dy = event.clientY - this.previousMousePostion[1];
            this.previousMousePostion = [event.clientX, event.clientY];
            this.rotationX -= dx * 0.6;
            this.rotationY = clamp(-90, 90, this.rotationY - dy * 0.6);
            this.updateTransform();
            this.camera.render();
        }
        else if (this.mouseMode == MouseMode.Manipulate) {
            this.handles.onMouseMove(event);
        }
        event.preventDefault();
    }
    onMouseDown(event) {
        this.canvas.focus();
        const { ctrlKey, shiftKey } = event;
        if (event.button === 0 && !ctrlKey && !shiftKey) {
            if (this.handles.onMouseDown(event)) {
                this.mouseMode = MouseMode.Manipulate;
            }
        }
        else if (event.button === 1 || shiftKey) {
            this.mouseMode = MouseMode.Translate;
            this.previousMousePostion = [event.clientX, event.clientY];
        }
        else if (event.button === 2 || ctrlKey) {
            this.mouseMode = MouseMode.Rotate;
        }
        event.preventDefault();
    }
    onMouseUp(event) {
        this.mouseMode = MouseMode.None;
        this.handles.onMouseUp();
        event.preventDefault();
    }
    onMouseMove(event) {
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
    onScroll(event) {
        this.zoom *= event.deltaY < 0 ? this.zoomStep : 1 / this.zoomStep;
        this.camera.size = this.zoom;
        this.camera.render();
    }
    onKeydown(event) {
        const keyActions = {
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
    displayMeasurements() {
        for (var namedMeasurement of NAMED_MEASUREMENTS) {
            namedMeasurement.applyToDom(this.measurements);
        }
    }
    applyMeasurements() {
        for (var namedMeasurement of NAMED_MEASUREMENTS) {
            namedMeasurement.readFromDOM(this.measurements);
        }
        this.measurements.enforceConstraints();
        this.displayMeasurements();
        this.limparCaches();
        this.updateMesh();
    }
    resetMeasurements() {
        this.measurements = new Measurements();
        this.displayMeasurements();
        this.limparCaches();
        this.updateMesh();
    }
    getNameTextbox() {
        return document.getElementById('partName');
    }
    getName() {
        var name = this.getNameTextbox().value.trim();
        if (name.length == 0) {
            name = 'peca';
        }
        return name;
    }
    onPartNameChange(event) {
        var name = this.getNameTextbox().value.trim();
        this.projeto.nome = name;
        document.title = name.length == 0 ? 'Grade8 · Blocos' : name + ' · Grade8';
        this.guardar();
    }
    setName(name) {
        document.title = name.length == 0 ? 'Grade8 · Blocos' : name + ' · Grade8';
        this.getNameTextbox().value = name;
        if (this.projeto)
            this.projeto.nome = name;
    }
    // ===================== Grade8: partes =====================
    sincronizarParte() {
        const a = this.projeto.ativaParte();
        this.projeto.ativa = a.id;
        this.part = a.tipo == "blocos" ? a.part : new Part();
    }
    limparCaches() {
        for (const p of this.projeto.partes) {
            p.malhaLocal = null;
            p.malhaViga = null;
        }
    }
    malhaDe(p) {
        if (p.tipo == "blocos") {
            if (!p.malhaLocal)
                p.malhaLocal = new PartMeshGenerator(p.part, this.measurements).getMesh();
            return p.malhaLocal;
        }
        if (!p.malhaViga)
            this.pedirViga(p);
        return p.malhaViga || new Mesh([]);
    }
    pedirViga(p) {
        if (p.pedindoViga)
            return;
        p.pedindoViga = true;
        const versao = p.versao;
        const t = espessuraViga(p.viga, this.measurements);
        const spec = JSON.parse(JSON.stringify(p.viga));
        spec.espessura = t;
        this.motor.chamar({ tipo: "viga", spec, pf: perfilDoEditor(this.measurements) }).then((r) => {
            p.pedindoViga = false;
            p.malhaViga = malhaDaViga(r.vert, r.tri, t);
            if (versao != p.versao) {
                p.malhaViga = null;
                this.pedirViga(p);
            }
            if (this.projeto.partes.indexOf(p) >= 0)
                this.updateMesh();
        }, (e) => {
            p.pedindoViga = false;
            avisar("Não consegui desenhar a viga: " + (e && e.message || e), 6000);
        });
    }
    static caixa(tris) {
        if (!tris.length)
            return null;
        let a = [Infinity, Infinity, Infinity], b = [-Infinity, -Infinity, -Infinity];
        for (const t of tris)
            for (const v of [t.v1, t.v2, t.v3]) {
                a = [Math.min(a[0], v.x), Math.min(a[1], v.y), Math.min(a[2], v.z)];
                b = [Math.max(b[0], v.x), Math.max(b[1], v.y), Math.max(b[2], v.z)];
            }
        return [v3(a), v3(b)];
    }
    centroDaAtiva() {
        const a = this.projeto.ativaParte(), M = this.projeto.mundo(a);
        if (a.tipo == "blocos") {
            if (!a.part.blocks.any())
                return M.aplicar(Vector3.zero());
            return M.aplicar(a.part.getCenter().times(0.5));
        }
        const f = furosDaViga(a);
        return M.aplicar(f[Math.floor(f.length / 2)].p);
    }
    atualizarCursor() {
        const a = this.projeto.ativaParte();
        const aberto = document.getElementById("blockeditor").open;
        this.handles.visible = a.tipo == "blocos" && aberto && !this.vendoFinal;
    }
    furoAtual() {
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
    selecionarParte(id) {
        if (this.projeto.ativa == id)
            return;
        this.projeto.ativa = id;
        this.sincronizarParte();
        this.furoVigaEscolhido = 0;
        const a = this.projeto.ativaParte();
        if (a.tipo == "blocos" && a.part.blocks.any()) {
            const primeiro = a.part.blocks.keys().next().value;
            const b = a.part.blocks.get(primeiro);
            this.editorState.orientation = b.orientation;
            document.getElementById(["x", "y", "z"][b.orientation]).checked = true;
            this.handles.setMode(this.editorState.fullSize, b.orientation, false);
            this.handles.setSelectedBlock(primeiro);
        }
        this.updateMesh();
        this.atualizarPaineis();
    }
    posicaoLivre() {
        const c = this.caixaMundo;
        const x = c ? Math.ceil(c[1].x * 2) / 2 + 1.5 : 0;
        return new Tr(undefined, [x, 0, 0]);
    }
    novaParteBlocos() {
        const n = this.projeto.partes.length + 1;
        const p = this.projeto.novaBlocos("Parte " + n, "0y17y11ey11y1dy12dy1"); // Beam 3
        p.livre = this.posicaoLivre();
        this.handles.setSelectedBlock(Vector3.zero());
        this.selecionarParte(p.id);
        avisar("Parte nova criada ao lado. Edite os blocos dela ou encaixe num furo.");
    }
    novaParteViga() {
        const n = this.projeto.partes.length + 1;
        const p = this.projeto.novaViga("Viga curva " + n, {
            tipo: "viga", espessura: "cheia", padrao: "pino", furos: {},
            segmentos: [{ tipo: "reta", furos: 2, angulo: 0 }, { tipo: "curva", furos: 3, angulo: 90 }, { tipo: "reta", furos: 2, angulo: 0 }]
        });
        p.livre = this.posicaoLivre();
        this.selecionarParte(p.id);
    }
    duplicarParte() {
        const a = this.projeto.ativaParte();
        const n = this.projeto.partes.length + 1;
        const p = a.tipo == "blocos" ? this.projeto.novaBlocos(a.nome + " (cópia)", a.part.toString())
            : this.projeto.novaViga(a.nome + " (cópia)", JSON.parse(JSON.stringify(a.viga)));
        const M = this.projeto.mundo(a);
        p.livre = new Tr(M.R.slice(), [M.t[0], M.t[1], M.t[2] + 1.5]);
        this.selecionarParte(p.id);
    }
    apagarParte() {
        if (this.projeto.partes.length <= 1) {
            avisar("A peça precisa de pelo menos uma parte.");
            return;
        }
        const a = this.projeto.ativaParte();
        for (const q of this.projeto.partes)
            if (q.encaixe && q.encaixe.alvo == a.id)
                this.projeto.soltar(q);
        if (this.alvo && this.alvo.parte == a.id)
            this.alvo = null;
        this.projeto.partes.splice(this.projeto.partes.indexOf(a), 1);
        this.projeto.ativa = this.projeto.partes[0].id;
        this.sincronizarParte();
        this.updateMesh();
        this.atualizarPaineis();
    }
    // ---------- encaixe ----------
    marcarAlvo() {
        const a = this.projeto.ativaParte();
        this.alvo = { parte: a.id, furo: this.furoAtual() };
        avisar("Furo marcado em \"" + a.nome + "\". Agora ative a outra parte e escolha o furo dela.");
        this.atualizarPaineis();
    }
    encaixar() {
        const a = this.projeto.ativaParte();
        if (!this.alvo)
            return;
        if (this.alvo.parte == a.id) {
            avisar("O furo alvo é desta mesma parte. Ative a outra parte.");
            return;
        }
        const alvoParte = this.projeto.parte(this.alvo.parte);
        if (!alvoParte) {
            this.alvo = null;
            this.atualizarPaineis();
            return;
        }
        if (this.projeto.dependentes(a).indexOf(alvoParte) >= 0) {
            avisar("Não dá: aquela parte já está presa nesta.");
            return;
        }
        const fA = this.alvo.furo, fB = this.furoAtual();
        a.encaixe = { alvo: alvoParte.id, pA: arr(fA.p), eA: arr(fA.e), rA: arr(fA.r), pB: arr(fB.p), eB: arr(fB.e), rB: arr(fB.r), ang: 0, virar: false, desl: 0 };
        this.updateMesh();
        this.atualizarPaineis();
    }
    mudarEncaixe(f) {
        const a = this.projeto.ativaParte();
        if (!a.encaixe)
            return;
        f(a.encaixe);
        this.updateMesh();
        this.atualizarPaineis();
    }
    moverLivre(d) {
        const a = this.projeto.ativaParte();
        if (a.encaixe)
            return;
        a.livre = new Tr(a.livre.R, [a.livre.t[0] + d.x, a.livre.t[1] + d.y, a.livre.t[2] + d.z]);
        this.updateMesh();
    }
    girarLivre(eixo) {
        const a = this.projeto.ativaParte();
        if (a.encaixe)
            return;
        const c = this.centroDaAtiva();
        const R = Tr.rotacao(eixo, 90);
        const ida = new Tr(undefined, [c.x, c.y, c.z]), volta = new Tr(undefined, [-c.x, -c.y, -c.z]);
        a.livre = ida.vezes(R).vezes(volta).vezes(a.livre).limpo();
        this.updateMesh();
    }
    // ---------- vista final ----------
    atualizarBotaoFinal() {
        const b = document.getElementById("ver-final");
        if (b)
            b.textContent = this.vendoFinal ? "Voltar a editar" : "Ver peça final";
    }
    async alternarVistaFinal() {
        if (this.vendoFinal) {
            this.updateMesh();
            return;
        }
        const r = await this.pecaUnida();
        if (!r)
            return;
        const tris = trianglesDaUniao(r, this.measurements.technicUnit);
        const malha = new Mesh(tris);
        this.partRenderer.setMesh(new Mesh([]));
        this.othersRenderer.transform = Matrix4.getIdentity();
        this.othersRenderer.setMesh(malha);
        this.partNormalDepthRenderer.setMesh(malha);
        if (this.wireframeRenderer.enabled) {
            this.wireframeRenderer.transform = Matrix4.getIdentity();
            this.wireframeRenderer.setMesh(malha);
        }
        this.vendoFinal = true;
        this.atualizarCursor();
        this.atualizarBotaoFinal();
        this.camera.render();
    }
    // ---------- painéis ----------
    iniciarPainelPartes() {
        const liga = (id, f) => document.getElementById(id).addEventListener("click", (e) => { e.preventDefault(); f(); });
        liga("nova-blocos", () => this.novaParteBlocos());
        liga("nova-viga", () => this.novaParteViga());
        liga("duplicar-parte", () => this.duplicarParte());
        liga("apagar-parte", () => this.apagarParte());
        liga("ver-final", () => this.alternarVistaFinal());
        liga("novo-projeto", () => {
            if (!confirm("Começar um projeto novo? O atual só fica salvo se você copiou o código dele."))
                return;
            this.trocarProjeto(Editor.projetoSimples(catalog.items.filter(i => i.name == "Beam 7")[0].string, ""));
        });
        const nome = document.getElementById("nome-parte");
        nome.addEventListener("input", () => {
            this.projeto.ativaParte().nome = nome.value;
            this.desenharLista();
            this.guardar();
        });
    }
    atualizarPaineis() {
        this.desenharLista();
        const a = this.projeto.ativaParte();
        document.getElementById("nome-parte").value = a.nome;
        document.getElementById("blockeditor").hidden = a.tipo != "blocos";
        document.getElementById("catalog").hidden = a.tipo != "blocos";
        document.getElementById("painel-viga").hidden = a.tipo != "viga";
        if (a.tipo == "viga")
            this.desenharPainelViga();
        this.desenharEncaixe();
        this.atualizarCursor();
    }
    desenharLista() {
        const el = document.getElementById("lista-partes");
        el.innerHTML = "";
        const esc = (t) => t.replace(/[&<>"]/g, c => "&#" + c.charCodeAt(0) + ";");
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
    desenharEncaixe() {
        const el = document.getElementById("painel-encaixe");
        const a = this.projeto.ativaParte();
        const esc = (t) => t.replace(/[&<>"]/g, c => "&#" + c.charCodeAt(0) + ";");
        const alvoParte = this.alvo ? this.projeto.parte(this.alvo.parte) : null;
        const furoTxt = a.tipo == "blocos" ? "o furo onde está o cursor" : "o furo escolhido na viga (" + (this.furoVigaEscolhido + 1) + ")";
        let h = "";
        h += '<p class="passo">Para prender uma parte em outra: <b>1.</b> na parte de base, ponha ' + (a.tipo == "blocos" ? "o cursor" : "a seleção") +
            ' num furo e toque em <i>Marcar furo alvo</i>. <b>2.</b> Ative a parte que vai ser presa, escolha o furo dela e toque em <i>Encaixar aqui</i>. <b>3.</b> Escolha o ângulo.</p>';
        h += '<div class="part-buttons"><button id="marcar-alvo">Marcar furo alvo</button>';
        if (alvoParte && alvoParte.id != a.id)
            h += '<button id="encaixar" class="principal">Encaixar aqui</button>';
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
        }
        else {
            h += '<div class="caixa-encaixe"><p>Parte solta. Mover 4 mm:</p><div class="part-buttons mover">' +
                '<button data-m="-1,0,0">X−</button><button data-m="1,0,0">X+</button><button data-m="0,-1,0">Y−</button><button data-m="0,1,0">Y+</button><button data-m="0,0,-1">Z−</button><button data-m="0,0,1">Z+</button></div>' +
                '<p>Girar 90°:</p><div class="part-buttons"><button data-g="1,0,0">em X</button><button data-g="0,1,0">em Y</button><button data-g="0,0,1">em Z</button></div></div>';
        }
        el.innerHTML = h;
        const liga = (id, f) => { const b = document.getElementById(id); if (b)
            b.addEventListener("click", (e) => { e.preventDefault(); f(); }); };
        liga("marcar-alvo", () => this.marcarAlvo());
        liga("encaixar", () => this.encaixar());
        liga("limpar-alvo", () => { this.alvo = null; this.atualizarPaineis(); });
        liga("virar", () => this.mudarEncaixe(E => { E.virar = !E.virar; }));
        liga("subir", () => this.mudarEncaixe(E => { E.desl += 2; }));
        liga("descer", () => this.mudarEncaixe(E => { E.desl -= 2; }));
        liga("soltar", () => { this.projeto.soltar(a); this.updateMesh(); this.atualizarPaineis(); });
        el.querySelectorAll("[data-ang]").forEach(b => b.addEventListener("click", () => this.mudarEncaixe(E => { E.ang = +b.dataset.ang; })));
        el.querySelectorAll("[data-m]").forEach(b => b.addEventListener("click", () => this.moverLivre(v3(b.dataset.m.split(",").map(n => +n * 0.5)))));
        el.querySelectorAll("[data-g]").forEach(b => b.addEventListener("click", () => this.girarLivre(v3(b.dataset.g.split(",").map(Number)))));
        const livre = document.getElementById("ang-livre");
        if (livre)
            livre.addEventListener("change", () => {
                const v = parseFloat(livre.value.replace(",", "."));
                if (isFinite(v))
                    this.mudarEncaixe(E => { E.ang = v; });
            });
    }
    desenharPainelViga() {
        const a = this.projeto.ativaParte(), s = a.viga;
        const el = document.getElementById("corpo-viga");
        const furos = furosDaViga(a);
        if (this.furoVigaEscolhido >= furos.length)
            this.furoVigaEscolhido = furos.length - 1;
        let h = '<div class="group"><span class="editorhint">Espessura</span>' +
            '<input type="radio" id="vg-cheia" name="vg-esp" value="cheia"' + (s.espessura != "meia" ? " checked" : "") + '><label class="radiolabel" for="vg-cheia">Cheia</label>' +
            '<input type="radio" id="vg-meia" name="vg-esp" value="meia"' + (s.espessura == "meia" ? " checked" : "") + '><label class="radiolabel" for="vg-meia">Meia</label></div>';
        h += '<div class="group"><span class="editorhint">Furos</span>' +
            '<input type="radio" id="vg-pino" name="vg-furo" value="pino"' + (s.padrao != "cruz" ? " checked" : "") + '><label class="radiolabel" for="vg-pino">Pino</label>' +
            '<input type="radio" id="vg-cruz" name="vg-furo" value="cruz"' + (s.padrao == "cruz" ? " checked" : "") + '><label class="radiolabel" for="vg-cruz">Cruz</label></div>';
        h += '<p class="fineprint">Trechos, a partir do furo 1. Na reta, o ângulo é o giro antes dela; na curva, quanto ela vira.</p>';
        s.segmentos.forEach((g, i) => {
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
        el.querySelectorAll('input[name="vg-esp"]').forEach(r => r.addEventListener("change", () => { s.espessura = r.value; mudou(); }));
        el.querySelectorAll('input[name="vg-furo"]').forEach(r => r.addEventListener("change", () => { s.padrao = r.value; mudou(); }));
        el.querySelectorAll(".trecho").forEach(row => {
            const i = +row.dataset.i;
            row.querySelectorAll("[data-k]").forEach(c => c.addEventListener("change", () => {
                const k = c.dataset.k, v = c.value;
                s.segmentos[i][k] = k == "tipo" ? v : (k == "furos" ? Math.max(1, Math.min(40, Math.round(+v) || 1)) : (+v || 0));
                mudou();
            }));
            row.querySelector(".apagar-trecho").addEventListener("click", () => {
                if (s.segmentos.length <= 1) {
                    avisar("A viga precisa de pelo menos um trecho.");
                    return;
                }
                s.segmentos.splice(i, 1);
                mudou();
            });
        });
        document.getElementById("vg-reta").addEventListener("click", () => { s.segmentos.push({ tipo: "reta", furos: 2, angulo: 0 }); mudou(); });
        document.getElementById("vg-curva").addEventListener("click", () => { s.segmentos.push({ tipo: "curva", furos: 3, angulo: 90 }); mudou(); });
        document.getElementById("vg-furo-enc").addEventListener("change", (e) => {
            this.furoVigaEscolhido = +e.target.value;
            this.desenharEncaixe();
        });
    }
    carregarDoCatalogo(codigo, nome) {
        const a = this.projeto.ativaParte();
        if (a.tipo != "blocos") {
            avisar("Ative uma parte de blocos para usar o catálogo.");
            return;
        }
        const nova = Part.fromString(codigo);
        a.part.blocks.clear();
        for (const pos of nova.blocks.keys())
            a.part.blocks.set(pos, nova.blocks.get(pos));
        a.nome = nome;
        if (this.projeto.partes.length == 1)
            this.setName(nome);
        this.updateMesh(this.projeto.partes.length == 1);
        this.atualizarPaineis();
    }
}
class EditorState {
    orientation = Orientation.X;
    type = BlockType.PinHole;
    fullSize = true;
    rounded = true;
}
const ARROW_RADIUS_INNER = 0.05;
const ARROW_RADIUS_OUTER = 0.15;
const ARROW_LENGTH = 0.35;
const ARROW_TIP = 0.15;
const HANDLE_DISTANCE = 0.5;
const GRAB_RADIUS = 0.1;
const GRAB_START = 0.4;
const GRAB_END = 1.1;
const UNSELECTED_ALPHA = 0.5;
var Axis;
(function (Axis) {
    Axis[Axis["None"] = 0] = "None";
    Axis[Axis["X"] = 1] = "X";
    Axis[Axis["Y"] = 2] = "Y";
    Axis[Axis["Z"] = 3] = "Z";
})(Axis || (Axis = {}));
class Handles {
    xNegative;
    xPositive;
    yNegative;
    yPositive;
    zNegative;
    zPositive;
    meshRenderers = [];
    position;
    block;
    camera;
    handleAlpha = Vector3.one().times(UNSELECTED_ALPHA);
    grabbedAxis = Axis.None;
    grabbedPosition;
    visible = true;
    box;
    fullSize = true;
    // Grade8: referencial da parte ativa (local -> mundo). O cursor trabalha na grade dela.
    frame = Matrix4.getIdentity();
    frameInv = Matrix4.getIdentity();
    setFrame(frame) {
        this.frame = frame;
        this.frameInv = frame.invert();
        this.updateTransforms();
    }
    toLocal(ray) {
        return new Ray(this.frameInv.transformPoint(ray.point), this.frameInv.transformDirection(ray.direction).normalized());
    }
    orientation = Orientation.X;
    size;
    createRenderer(mesh, color) {
        let renderer = new MeshRenderer();
        renderer.setMesh(mesh);
        renderer.color = color;
        this.meshRenderers.push(renderer);
        return renderer;
    }
    getBlockCenter(block) {
        if (this.fullSize) {
            return this.block.plus(Vector3.one()).times(0.5);
        }
        else {
            return this.block.plus(Vector3.one()).times(0.5).minus(FORWARD[this.orientation].times(0.25));
        }
    }
    getBlock(worldPosition) {
        if (this.fullSize) {
            return worldPosition.times(2).minus(Vector3.one().times(0.5)).floor();
        }
        else {
            return worldPosition.times(2).minus(Vector3.one().minus(FORWARD[this.orientation]).times(0.5)).floor();
        }
    }
    constructor(camera) {
        this.box = new WireframeBox();
        let mesh = Handles.getArrowMesh(20);
        this.xNegative = this.createRenderer(mesh, new Vector3(1, 0, 0));
        this.xPositive = this.createRenderer(mesh, new Vector3(1, 0, 0));
        this.yNegative = this.createRenderer(mesh, new Vector3(0, 1, 0));
        this.yPositive = this.createRenderer(mesh, new Vector3(0, 1, 0));
        this.zNegative = this.createRenderer(mesh, new Vector3(0, 0, 1));
        this.zPositive = this.createRenderer(mesh, new Vector3(0, 0, 1));
        this.block = Vector3.zero();
        this.setMode(true, Orientation.X, false);
        this.camera = camera;
    }
    render(camera) {
        if (!this.visible) {
            return;
        }
        this.box.render(camera);
        this.xPositive.alpha = this.handleAlpha.x;
        this.xNegative.alpha = this.handleAlpha.x;
        this.yPositive.alpha = this.handleAlpha.y;
        this.yNegative.alpha = this.handleAlpha.y;
        this.zPositive.alpha = this.handleAlpha.z;
        this.zNegative.alpha = this.handleAlpha.z;
        gl.colorMask(false, false, false, false);
        gl.depthFunc(gl.ALWAYS);
        for (let renderer of this.meshRenderers) {
            renderer.render(camera);
        }
        gl.depthFunc(gl.LEQUAL);
        for (let renderer of this.meshRenderers) {
            renderer.render(camera);
        }
        gl.colorMask(true, true, true, true);
        for (let renderer of this.meshRenderers) {
            renderer.render(camera);
        }
    }
    updateTransforms() {
        if (!this.position || !this.size) {
            return;
        }
        this.xPositive.transform = Quaternion.euler(new Vector3(0, -90, 0)).toMatrix()
            .times(Matrix4.getTranslation(this.position.plus(new Vector3(this.size.x * HANDLE_DISTANCE, 0, 0)))).times(this.frame);
        this.xNegative.transform = Quaternion.euler(new Vector3(0, 90, 0)).toMatrix()
            .times(Matrix4.getTranslation(this.position.plus(new Vector3(this.size.x * -HANDLE_DISTANCE, 0, 0)))).times(this.frame);
        this.yPositive.transform = Quaternion.euler(new Vector3(90, 0, 0)).toMatrix()
            .times(Matrix4.getTranslation(this.position.plus(new Vector3(0, this.size.y * HANDLE_DISTANCE, 0)))).times(this.frame);
        this.yNegative.transform = Quaternion.euler(new Vector3(-90, 0, 0)).toMatrix()
            .times(Matrix4.getTranslation(this.position.plus(new Vector3(0, this.size.y * -HANDLE_DISTANCE, 0)))).times(this.frame);
        this.zPositive.transform = Matrix4.getTranslation(this.position.plus(new Vector3(0, 0, this.size.z * HANDLE_DISTANCE))).times(this.frame);
        this.zNegative.transform = Quaternion.euler(new Vector3(180, 0, 0)).toMatrix()
            .times(Matrix4.getTranslation(this.position.plus(new Vector3(0, 0, this.size.z * -HANDLE_DISTANCE)))).times(this.frame);
        this.box.transform = Matrix4.getTranslation(this.getBlockCenter(this.block)).times(this.frame);
        this.box.scale = this.size.times(0.5);
    }
    static getVector(angle, radius, z) {
        return new Vector3(radius * Math.cos(angle), radius * Math.sin(angle), z);
    }
    static getArrowMesh(subdivisions) {
        let triangles = [];
        for (let i = 0; i < subdivisions; i++) {
            let angle1 = i / subdivisions * 2 * Math.PI;
            let angle2 = (i + 1) / subdivisions * 2 * Math.PI;
            // Base
            triangles.push(new Triangle(Handles.getVector(angle1, ARROW_RADIUS_INNER, 0), Vector3.zero(), Handles.getVector(angle2, ARROW_RADIUS_INNER, 0)));
            // Side
            triangles.push(new TriangleWithNormals(Handles.getVector(angle1, ARROW_RADIUS_INNER, 0), Handles.getVector(angle2, ARROW_RADIUS_INNER, 0), Handles.getVector(angle2, ARROW_RADIUS_INNER, ARROW_LENGTH), Handles.getVector(angle1, 1, 0).times(-1), Handles.getVector(angle2, 1, 0).times(-1), Handles.getVector(angle2, 1, 0).times(-1)));
            triangles.push(new TriangleWithNormals(Handles.getVector(angle1, ARROW_RADIUS_INNER, ARROW_LENGTH), Handles.getVector(angle1, ARROW_RADIUS_INNER, 0), Handles.getVector(angle2, ARROW_RADIUS_INNER, ARROW_LENGTH), Handles.getVector(angle1, 1, 0).times(-1), Handles.getVector(angle1, 1, 0).times(-1), Handles.getVector(angle2, 1, 0).times(-1)));
            // Tip base
            triangles.push(new Triangle(Handles.getVector(angle1, ARROW_RADIUS_INNER, ARROW_LENGTH), Handles.getVector(angle2, ARROW_RADIUS_INNER, ARROW_LENGTH), Handles.getVector(angle2, ARROW_RADIUS_OUTER, ARROW_LENGTH)));
            triangles.push(new Triangle(Handles.getVector(angle1, ARROW_RADIUS_OUTER, ARROW_LENGTH), Handles.getVector(angle1, ARROW_RADIUS_INNER, ARROW_LENGTH), Handles.getVector(angle2, ARROW_RADIUS_OUTER, ARROW_LENGTH)));
            // Tip
            let alpha = Math.tan(ARROW_TIP / ARROW_RADIUS_OUTER);
            triangles.push(new TriangleWithNormals(new Vector3(0, 0, ARROW_LENGTH + ARROW_TIP), Handles.getVector(angle1, ARROW_RADIUS_OUTER, ARROW_LENGTH), Handles.getVector(angle2, ARROW_RADIUS_OUTER, ARROW_LENGTH), Handles.getVector(angle1, -Math.sin(alpha), -Math.cos(alpha)), Handles.getVector(angle1, -Math.sin(alpha), -Math.cos(alpha)), Handles.getVector(angle2, -Math.sin(alpha), -Math.cos(alpha))));
        }
        return new Mesh(triangles);
    }
    getRay(axis) {
        switch (axis) {
            case Axis.X:
                return new Ray(this.position, new Vector3(1, 0, 0));
            case Axis.Y:
                return new Ray(this.position, new Vector3(0, 1, 0));
            case Axis.Z:
                return new Ray(this.position, new Vector3(0, 0, 1));
        }
        throw new Error("Unknown axis: " + axis);
    }
    getMouseHandle(event) {
        var mouseRay = this.toLocal(this.camera.getScreenToWorldRay(event));
        for (let axis of [Axis.X, Axis.Y, Axis.Z]) {
            var axisRay = this.getRay(axis);
            if (mouseRay.getDistanceToRay(axisRay) < GRAB_RADIUS) {
                var position = axisRay.getClosestToRay(mouseRay);
                if (Math.abs(position) > GRAB_START && Math.abs(position) < GRAB_END) {
                    return [axis, position];
                }
            }
        }
        return [Axis.None, 0];
    }
    onMouseDown(event) {
        var handleData = this.getMouseHandle(event);
        this.grabbedAxis = handleData[0];
        this.grabbedPosition = handleData[1];
        return this.grabbedAxis != Axis.None;
    }
    onMouseMove(event) {
        if (this.grabbedAxis != Axis.None) {
            var mouseRay = this.toLocal(this.camera.getScreenToWorldRay(event));
            var axisRay = this.getRay(this.grabbedAxis);
            var mousePosition = axisRay.getClosestToRay(mouseRay);
            this.position = this.position.plus(axisRay.direction.times(mousePosition - this.grabbedPosition));
            this.block = this.getBlock(this.position);
            this.updateTransforms();
            this.camera.render();
        }
        else {
            var axis = this.getMouseHandle(event)[0];
            var newAlpha = new Vector3(axis == Axis.X ? 1 : UNSELECTED_ALPHA, axis == Axis.Y ? 1 : UNSELECTED_ALPHA, axis == Axis.Z ? 1 : UNSELECTED_ALPHA);
            if (!newAlpha.equals(this.handleAlpha)) {
                this.handleAlpha = newAlpha;
                this.camera.render();
            }
        }
    }
    onMouseUp() {
        if (this.grabbedAxis != Axis.None) {
            this.grabbedAxis = Axis.None;
            this.animatePositionAndSize(this.getBlockCenter(this.block), this.size, false, 100);
        }
    }
    move(direction) {
        this.position = this.position.plus(direction);
        this.block = this.getBlock(this.position);
        this.updateTransforms();
        this.camera.render();
    }
    getSelectedBlock() {
        return this.block;
    }
    setSelectedBlock(block) {
        this.block = block;
        this.position = this.getBlockCenter(block);
        this.updateTransforms();
    }
    setMode(fullSize, orientation, animate = true) {
        if (this.fullSize == fullSize && this.orientation == orientation && animate) {
            return;
        }
        switch (orientation) {
            case Orientation.X:
                this.box.color = new Vector3(1.0, 0.0, 0.0);
                break;
            case Orientation.Y:
                this.box.color = new Vector3(0.0, 0.8, 0.0);
                break;
            case Orientation.Z:
                this.box.color = new Vector3(0.0, 0.0, 1.0);
                break;
        }
        this.fullSize = fullSize;
        this.orientation = orientation;
        var targetPosition = this.getBlockCenter(this.block);
        var targetSize = Vector3.one();
        if (!this.fullSize) {
            targetSize = targetSize.minus(FORWARD[this.orientation].times(0.5));
        }
        if (!animate) {
            this.position = targetPosition;
            this.size = Vector3.one();
            this.updateTransforms();
            return;
        }
        this.animatePositionAndSize(targetPosition, targetSize);
    }
    animatePositionAndSize(targetPosition, targetSize, animateBox = true, time = 300) {
        var startPosition = this.position;
        var startSize = this.size;
        var start = new Date().getTime();
        var end = start + time;
        var handles = this;
        function callback() {
            var progress = ease(Math.min(1.0, (new Date().getTime() - start) / (end - start)));
            handles.position = Vector3.lerp(startPosition, targetPosition, progress);
            handles.size = Vector3.lerp(startSize, targetSize, progress);
            handles.updateTransforms();
            if (animateBox) {
                handles.box.transform = Matrix4.getTranslation(handles.position).times(handles.frame);
            }
            handles.camera.render();
            if (progress < 1.0) {
                window.requestAnimationFrame(callback);
            }
        }
        window.requestAnimationFrame(callback);
    }
}
class NamedMeasurement {
    name;
    relative;
    displayDouble;
    domElement;
    resetElement;
    constructor(name, relative, displayDouble) {
        this.name = name;
        this.relative = relative;
        this.displayDouble = displayDouble;
        this.domElement = document.getElementById(name);
        this.resetElement = this.domElement.previousElementSibling;
        if (this.domElement == null) {
            throw new Error("DOM Element " + this.name + " not found.");
        }
        this.resetElement.addEventListener("click", (event) => this.reset(event));
    }
    readFromDOM(measurements) {
        var value = parseFloat(this.domElement.value);
        if (!isFinite(value) || value < 0) {
            return;
        }
        if (this.relative) {
            value /= measurements.technicUnit;
        }
        if (this.displayDouble) {
            value /= 2;
        }
        measurements[this.name] = value;
    }
    applyToDom(measurements) {
        var value = measurements[this.name];
        if (this.relative) {
            value *= measurements.technicUnit;
        }
        if (this.displayDouble) {
            value *= 2;
        }
        value = Math.round(value * 1000) / 1000;
        this.domElement.value = value.toString();
        this.resetElement.style.visibility = measurements[this.name] == DEFAULT_MEASUREMENTS[this.name] ? "hidden" : "visible";
    }
    reset(event) {
        editor.measurements[this.name] = DEFAULT_MEASUREMENTS[this.name];
        this.applyToDom(DEFAULT_MEASUREMENTS);
        editor.updateMesh();
        event.preventDefault();
    }
}
const NAMED_MEASUREMENTS = [
    new NamedMeasurement("technicUnit", false, false),
    new NamedMeasurement("edgeMargin", true, false),
    new NamedMeasurement("interiorRadius", true, true),
    new NamedMeasurement("pinHoleRadius", true, true),
    new NamedMeasurement("pinHoleOffset", true, false),
    new NamedMeasurement("axleHoleSize", true, true),
    new NamedMeasurement("pinRadius", true, true),
    new NamedMeasurement("pinLipRadius", true, true),
    new NamedMeasurement("axleSizeInner", true, false),
    new NamedMeasurement("axleSizeOuter", true, false),
    new NamedMeasurement("attachmentAdapterSize", true, true),
    new NamedMeasurement("attachmentAdapterRadius", true, true),
    new NamedMeasurement("interiorEndMargin", true, false),
    new NamedMeasurement("lipSubdivisions", false, false),
    new NamedMeasurement("subdivisionsPerQuarter", false, false),
    new NamedMeasurement("ballRadius", true, true),
    new NamedMeasurement("ballBaseRadius", true, true)
];
var RenderStyle;
(function (RenderStyle) {
    RenderStyle[RenderStyle["Contour"] = 0] = "Contour";
    RenderStyle[RenderStyle["Solid"] = 1] = "Solid";
    RenderStyle[RenderStyle["Wireframe"] = 2] = "Wireframe";
    RenderStyle[RenderStyle["SolidWireframe"] = 3] = "SolidWireframe";
})(RenderStyle || (RenderStyle = {}));
class STLExporter {
    buffer;
    view;
    constructor(size) {
        this.buffer = new ArrayBuffer(size);
        this.view = new DataView(this.buffer, 0, size);
    }
    writeVector(offset, vector) {
        this.view.setFloat32(offset, vector.z, true);
        this.view.setFloat32(offset + 4, vector.x, true);
        this.view.setFloat32(offset + 8, vector.y, true);
    }
    writeTriangle(offset, triangle, scalingFactor) {
        this.writeVector(offset, triangle.normal().times(-1));
        this.writeVector(offset + 12, triangle.v1.times(scalingFactor));
        this.writeVector(offset + 24, triangle.v2.times(scalingFactor));
        this.writeVector(offset + 36, triangle.v3.times(scalingFactor));
        this.view.setInt16(offset + 48, 0, true);
    }
    static fixOpenEdges(triangles) {
        var points = [];
        for (var triangle of triangles) {
            if (!containsPoint(points, triangle.v1)) {
                points.push(triangle.v1);
            }
            if (!containsPoint(points, triangle.v2)) {
                points.push(triangle.v2);
            }
            if (!containsPoint(points, triangle.v3)) {
                points.push(triangle.v3);
            }
        }
        var result = [];
        for (var triangle of triangles) {
            var edge1Hits = [0];
            var edge2Hits = [0];
            var edge3Hits = [0];
            var edge1Direction = triangle.v2.minus(triangle.v1);
            var edge2Direction = triangle.v3.minus(triangle.v2);
            var edge3Direction = triangle.v1.minus(triangle.v3);
            let edge1LengthSquared = Math.pow(edge1Direction.magnitude(), 2);
            let edge2LengthSquared = Math.pow(edge2Direction.magnitude(), 2);
            let edge3LengthSquared = Math.pow(edge3Direction.magnitude(), 2);
            for (var point of points) {
                var vertex1Relative = point.minus(triangle.v1);
                var vertex2Relative = point.minus(triangle.v2);
                var vertex3Relative = point.minus(triangle.v3);
                if (Vector3.isCollinear(edge1Direction, vertex1Relative)) {
                    let progress = vertex1Relative.dot(edge1Direction) / edge1LengthSquared;
                    if (progress > 0.0001 && progress < 0.999) {
                        edge1Hits.push(progress);
                        continue;
                    }
                    continue;
                }
                if (Vector3.isCollinear(edge2Direction, vertex2Relative)) {
                    let progress = vertex2Relative.dot(edge2Direction) / edge2LengthSquared;
                    if (progress > 0.0001 && progress < 0.999) {
                        edge2Hits.push(progress);
                        continue;
                    }
                    continue;
                }
                if (Vector3.isCollinear(edge3Direction, vertex3Relative)) {
                    let progress = vertex3Relative.dot(edge3Direction) / edge3LengthSquared;
                    if (progress > 0.0001 && progress < 0.999) {
                        edge3Hits.push(progress);
                        continue;
                    }
                    continue;
                }
            }
            if (edge1Hits.length == 1 && edge2Hits.length == 1 && edge3Hits.length == 1) {
                result.push(triangle);
                continue;
            }
            edge1Hits.sort();
            edge2Hits.sort();
            edge3Hits.sort();
            for (var i = 0; i < edge1Hits.length - 1; i++) {
                result.push(new Triangle(triangle.getOnEdge1(edge1Hits[i]), triangle.getOnEdge1(edge1Hits[i + 1]), triangle.getOnEdge3(edge3Hits[edge3Hits.length - 1])));
            }
            for (var i = 0; i < edge2Hits.length - 1; i++) {
                result.push(new Triangle(triangle.getOnEdge2(edge2Hits[i]), triangle.getOnEdge2(edge2Hits[i + 1]), triangle.getOnEdge1(edge1Hits[edge1Hits.length - 1])));
            }
            for (var i = 0; i < edge3Hits.length - 1; i++) {
                result.push(new Triangle(triangle.getOnEdge3(edge3Hits[i]), triangle.getOnEdge3(edge3Hits[i + 1]), triangle.getOnEdge2(edge2Hits[edge2Hits.length - 1])));
            }
            if (edge1Hits.length > 1 && edge2Hits.length == 1) {
                result.push(new Triangle(triangle.getOnEdge1(edge1Hits[edge1Hits.length - 1]), triangle.getOnEdge2(edge2Hits[0]), triangle.getOnEdge3(edge3Hits[edge3Hits.length - 1])));
            }
            else if (edge2Hits.length > 1 && edge3Hits.length == 1) {
                result.push(new Triangle(triangle.getOnEdge2(edge2Hits[edge2Hits.length - 1]), triangle.getOnEdge3(edge3Hits[0]), triangle.getOnEdge1(edge1Hits[edge1Hits.length - 1])));
            }
            else if (edge3Hits.length > 1 && edge1Hits.length == 1) {
                result.push(new Triangle(triangle.getOnEdge3(edge3Hits[edge3Hits.length - 1]), triangle.getOnEdge1(edge1Hits[0]), triangle.getOnEdge2(edge2Hits[edge2Hits.length - 1])));
            }
        }
        return result;
    }
    // Grade8: triângulos já costurados (sem bordas abertas), usados no STL e no 3MF.
    static closedTriangles(part, measurements) {
        let mesh = new PartMeshGenerator(part, measurements).getMesh();
        return STLExporter.fixOpenEdges(mesh.triangles);
    }
    static createBuffer(part, measurements) {
        let triangles = STLExporter.closedTriangles(part, measurements);
        let exporter = new STLExporter(84 + 50 * triangles.length);
        for (var i = 0; i < 80; i++) {
            exporter.view.setInt8(i, 0);
        }
        var p = 80;
        exporter.view.setInt32(p, triangles.length, true);
        p += 4;
        for (let triangle of triangles) {
            exporter.writeTriangle(p, triangle, measurements.technicUnit);
            p += 50;
        }
        return exporter.buffer;
    }
}
class StudioPartExporter {
    static formatPoint(vector) {
        return (vector.x * 20).toFixed(4) + " " + (-vector.y * 20).toFixed(4) + " " + (-vector.z * 20).toFixed(4);
    }
    static formatVector(vector) {
        return (vector.x).toFixed(4) + " " + (-vector.y).toFixed(4) + " " + (-vector.z).toFixed(4);
    }
    static formatConnector(position, block, facesForward) {
        let result = "0 PE_CONN ";
        switch (block.type) {
            case BlockType.PinHole:
                result += "0 2";
                break;
            case BlockType.AxleHole:
                result += "0 6";
                break;
            case BlockType.Axle:
                result += "0 7";
                break;
            case BlockType.Pin:
                result += "0 3";
                break;
            case BlockType.BallJoint:
                result += "1 5";
                break;
            default: throw new Error("Unknown block type: " + block.type);
        }
        if (facesForward) {
            result += " "
                + StudioPartExporter.formatVector(block.right) + " "
                + StudioPartExporter.formatVector(block.forward) + " "
                + StudioPartExporter.formatVector(block.up) + " "
                + StudioPartExporter.formatPoint(position.plus(new Vector3(1, 1, 1).plus(block.forward)).times(0.5));
        }
        else {
            result += " "
                + StudioPartExporter.formatVector(block.right.times(-1)) + " "
                + StudioPartExporter.formatVector(block.forward.times(-1)) + " "
                + StudioPartExporter.formatVector(block.up) + " "
                + StudioPartExporter.formatPoint(position.plus(new Vector3(1, 1, 1).minus(block.forward)).times(0.5));
        }
        result += " 0 0 0.8 0 0\n";
        return result;
    }
    static createFileContent(part, measurements, name, filename) {
        let smallBlocks = part.createSmallBlocks();
        let mesh = new PartMeshGenerator(part, measurements).getMesh();
        var result = `0 FILE ` + filename + `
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
                }
                else if (offset % 2 == 0) {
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
    static conector(tipo, right, forward, up, pos) {
        return "0 PE_CONN " + tipo + " " + StudioPartExporter.formatVector(right) + " " + StudioPartExporter.formatVector(forward) + " "
            + StudioPartExporter.formatVector(up) + " " + StudioPartExporter.formatPoint(pos) + " 0 0 0.8 0 0\n";
    }
    static conectoresDaParte(part, M) {
        let result = "";
        let smallBlocks = part.createSmallBlocks();
        const codigo = {};
        codigo[BlockType.PinHole] = "0 2";
        codigo[BlockType.AxleHole] = "0 6";
        codigo[BlockType.Axle] = "0 7";
        codigo[BlockType.Pin] = "0 3";
        codigo[BlockType.BallJoint] = "1 5";
        const escreve = (position, block, facesForward) => {
            const s = facesForward ? 1 : -1;
            const pos = position.plus(new Vector3(1, 1, 1).plus(block.forward.times(s))).times(0.5);
            result += StudioPartExporter.conector(codigo[block.type], M.girar(block.right.times(s)), M.girar(block.forward.times(s)), M.girar(block.up), M.aplicar(pos));
        };
        for (let position of part.blocks.keys()) {
            let startBlock = part.blocks.get(position);
            if (startBlock.type == BlockType.Solid || !(startBlock.type in codigo))
                continue;
            let previousBlock = part.blocks.getOrNull(position.minus(startBlock.forward));
            if (!(previousBlock == null || previousBlock.orientation != startBlock.orientation || previousBlock.type != startBlock.type))
                continue;
            let facesForward = false;
            if (startBlock.isAttachment) {
                for (let x = 0; x <= 1 && !facesForward; x++)
                    for (let y = 0; y <= 1; y++) {
                        let sb = smallBlocks.getOrNull(position.minus(startBlock.forward).plus(startBlock.right.times(x)).plus(startBlock.up.times(y)));
                        if (sb != null && !sb.isAttachment) {
                            facesForward = true;
                            break;
                        }
                    }
            }
            let block = startBlock, offset = 0;
            while (true) {
                let nextBlock = part.blocks.getOrNull(position.plus(startBlock.forward));
                let isLastInRow = nextBlock == null || nextBlock.orientation != startBlock.orientation || nextBlock.type != startBlock.type;
                if (isLastInRow && offset % 2 == 0 && offset > 0)
                    escreve(position.minus(startBlock.forward), block, facesForward);
                else if (offset % 2 == 0)
                    escreve(position, block, facesForward);
                if (isLastInRow)
                    break;
                offset += 1;
                position = position.plus(startBlock.forward);
                block = nextBlock;
            }
        }
        return result;
    }
    // triangulos: peça unida, em unidades Technic no referencial do mundo
    static conteudoDoProjeto(pr, triangulos, name, filename) {
        let result = "0 FILE " + filename + "\n0 Description: part\n0 Name: " + name + "\n0 Author: Grade8\n0 BFC CERTIFY CCW\n" +
            "1 16 0.0000 -0.5000 0.0000 1.0000 0.0000 0.0000 0.0000 1.0000 0.0000 0.0000 0.0000 1.0000 part.obj_grouped\n0 NOFILE\n" +
            "0 FILE part.obj_grouped\n0 Description: part.obj_grouped\n0 Name: \n0 Author: \n0 ModelType: Part\n0 BFC CERTIFY CCW\n" +
            "1 16 0.0000 0.0000 0.0000 1.0000 0.0000 0.0000 0.0000 1.0000 0.0000 0.0000 0.0000 1.0000 part.obj\n";
        for (const p of pr.partes) {
            const M = pr.mundo(p);
            if (p.tipo == "blocos") {
                result += StudioPartExporter.conectoresDaParte(p.part, M);
            }
            else {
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
class Matrix4 {
    elements;
    constructor(elements) {
        this.elements = elements;
    }
    get(i, j) {
        return this.elements[4 * i + j];
    }
    times(other) {
        let result = [];
        for (var i = 0; i < 4; i++) {
            for (var j = 0; j < 4; j++) {
                let element = 0;
                for (var k = 0; k < 4; k++) {
                    element += this.get(i, k) * other.get(k, j);
                }
                result.push(element);
            }
        }
        return new Matrix4(result);
    }
    transpose() {
        return new Matrix4([
            this.elements[0], this.elements[4], this.elements[8], this.elements[12],
            this.elements[1], this.elements[5], this.elements[9], this.elements[13],
            this.elements[2], this.elements[6], this.elements[10], this.elements[14],
            this.elements[3], this.elements[7], this.elements[10], this.elements[15]
        ]);
    }
    invert() {
        // based on http://www.euclideanspace.com/maths/algebra/matrix/functions/inverse/fourD/index.htm
        // via https://github.com/mrdoob/three.js/blob/dev/src/math/Matrix4.js
        var el = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], n11 = this.elements[0], n21 = this.elements[1], n31 = this.elements[2], n41 = this.elements[3], n12 = this.elements[4], n22 = this.elements[5], n32 = this.elements[6], n42 = this.elements[7], n13 = this.elements[8], n23 = this.elements[9], n33 = this.elements[10], n43 = this.elements[11], n14 = this.elements[12], n24 = this.elements[13], n34 = this.elements[14], n44 = this.elements[15], t11 = n23 * n34 * n42 - n24 * n33 * n42 + n24 * n32 * n43 - n22 * n34 * n43 - n23 * n32 * n44 + n22 * n33 * n44, t12 = n14 * n33 * n42 - n13 * n34 * n42 - n14 * n32 * n43 + n12 * n34 * n43 + n13 * n32 * n44 - n12 * n33 * n44, t13 = n13 * n24 * n42 - n14 * n23 * n42 + n14 * n22 * n43 - n12 * n24 * n43 - n13 * n22 * n44 + n12 * n23 * n44, t14 = n14 * n23 * n32 - n13 * n24 * n32 - n14 * n22 * n33 + n12 * n24 * n33 + n13 * n22 * n34 - n12 * n23 * n34;
        var det = n11 * t11 + n21 * t12 + n31 * t13 + n41 * t14;
        if (det == 0) {
            throw new Error("Warning: Trying to invert matrix with determinant zero.");
        }
        var detInv = 1 / det;
        el[0] = t11 * detInv;
        el[1] = (n24 * n33 * n41 - n23 * n34 * n41 - n24 * n31 * n43 + n21 * n34 * n43 + n23 * n31 * n44 - n21 * n33 * n44) * detInv;
        el[2] = (n22 * n34 * n41 - n24 * n32 * n41 + n24 * n31 * n42 - n21 * n34 * n42 - n22 * n31 * n44 + n21 * n32 * n44) * detInv;
        el[3] = (n23 * n32 * n41 - n22 * n33 * n41 - n23 * n31 * n42 + n21 * n33 * n42 + n22 * n31 * n43 - n21 * n32 * n43) * detInv;
        el[4] = t12 * detInv;
        el[5] = (n13 * n34 * n41 - n14 * n33 * n41 + n14 * n31 * n43 - n11 * n34 * n43 - n13 * n31 * n44 + n11 * n33 * n44) * detInv;
        el[6] = (n14 * n32 * n41 - n12 * n34 * n41 - n14 * n31 * n42 + n11 * n34 * n42 + n12 * n31 * n44 - n11 * n32 * n44) * detInv;
        el[7] = (n12 * n33 * n41 - n13 * n32 * n41 + n13 * n31 * n42 - n11 * n33 * n42 - n12 * n31 * n43 + n11 * n32 * n43) * detInv;
        el[8] = t13 * detInv;
        el[9] = (n14 * n23 * n41 - n13 * n24 * n41 - n14 * n21 * n43 + n11 * n24 * n43 + n13 * n21 * n44 - n11 * n23 * n44) * detInv;
        el[10] = (n12 * n24 * n41 - n14 * n22 * n41 + n14 * n21 * n42 - n11 * n24 * n42 - n12 * n21 * n44 + n11 * n22 * n44) * detInv;
        el[11] = (n13 * n22 * n41 - n12 * n23 * n41 - n13 * n21 * n42 + n11 * n23 * n42 + n12 * n21 * n43 - n11 * n22 * n43) * detInv;
        el[12] = t14 * detInv;
        el[13] = (n13 * n24 * n31 - n14 * n23 * n31 + n14 * n21 * n33 - n11 * n24 * n33 - n13 * n21 * n34 + n11 * n23 * n34) * detInv;
        el[14] = (n14 * n22 * n31 - n12 * n24 * n31 - n14 * n21 * n32 + n11 * n24 * n32 + n12 * n21 * n34 - n11 * n22 * n34) * detInv;
        el[15] = (n12 * n23 * n31 - n13 * n22 * n31 + n13 * n21 * n32 - n11 * n23 * n32 - n12 * n21 * n33 + n11 * n22 * n33) * detInv;
        return new Matrix4(el);
    }
    transformPoint(point) {
        return new Vector3(point.x * this.elements[0] + point.y * this.elements[4] + point.z * this.elements[8] + this.elements[12], point.x * this.elements[1] + point.y * this.elements[5] + point.z * this.elements[9] + this.elements[13], point.x * this.elements[2] + point.y * this.elements[6] + point.z * this.elements[10] + this.elements[14]);
    }
    transformDirection(point) {
        return new Vector3(point.x * this.elements[0] + point.y * this.elements[4] + point.z * this.elements[8], point.x * this.elements[1] + point.y * this.elements[5] + point.z * this.elements[9], point.x * this.elements[2] + point.y * this.elements[6] + point.z * this.elements[10]);
    }
    static getProjection(near = 0.1, far = 1000, fov = 25) {
        let aspectRatio = gl.drawingBufferWidth / gl.drawingBufferHeight;
        return new Matrix4([
            1 / (Math.tan(fov * DEG_TO_RAD / 2) * aspectRatio), 0, 0, 0,
            0, 1 / Math.tan(fov * DEG_TO_RAD / 2), 0, 0,
            0, 0, -(far + near) / (far - near), -1,
            0, 0, -0.2, 0
        ]);
    }
    static getOrthographicProjection(far = 1000, size = 5) {
        let aspectRatio = gl.canvas.width / gl.canvas.height;
        return new Matrix4([
            2 / size / aspectRatio, 0, 0, 0,
            0, 2 / size, 0, 0,
            0, 0, -1 / far, 0,
            0, 0, 0, 1
        ]);
    }
    static getIdentity() {
        return new Matrix4([
            1, 0, 0, 0,
            0, 1, 0, 0,
            0, 0, 1, 0,
            0, 0, 0, 1
        ]);
    }
    static getTranslation(vector) {
        return new Matrix4([
            1, 0, 0, 0,
            0, 1, 0, 0,
            0, 0, 1, 0,
            vector.x, vector.y, vector.z, 1
        ]);
    }
    static getRotation(euler) {
        let phi = euler.x * DEG_TO_RAD;
        let theta = euler.y * DEG_TO_RAD;
        let psi = euler.z * DEG_TO_RAD;
        let sin = Math.sin;
        let cos = Math.cos;
        return new Matrix4([
            cos(theta) * cos(phi), -cos(psi) * sin(phi) + sin(psi) * sin(theta) * cos(phi), sin(psi) * sin(phi) + cos(psi) * sin(theta) * cos(phi), 0,
            cos(theta) * sin(phi), cos(psi) * cos(phi) + sin(psi) * sin(theta) * sin(phi), -sin(psi) * cos(phi) + cos(psi) * sin(theta) * sin(phi), 0,
            -sin(theta), sin(psi) * cos(theta), cos(psi) * cos(theta), 0,
            0, 0, 0, 1
        ]);
    }
}
class Mesh {
    triangles;
    vertexBuffer = null;
    normalBuffer = null;
    constructor(triangles) {
        this.triangles = triangles;
    }
    createVertexBuffer() {
        if (this.vertexBuffer != null) {
            return this.vertexBuffer;
        }
        let vertexBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
        var positions = [];
        for (let triangle of this.triangles) {
            this.pushVector(positions, triangle.v1);
            this.pushVector(positions, triangle.v2);
            this.pushVector(positions, triangle.v3);
        }
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(positions), gl.STATIC_DRAW);
        this.vertexBuffer = vertexBuffer;
        return vertexBuffer;
    }
    createNormalBuffer() {
        if (this.normalBuffer != null) {
            return this.normalBuffer;
        }
        let normalBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, normalBuffer);
        var normals = [];
        for (let triangle of this.triangles) {
            if (triangle instanceof TriangleWithNormals) {
                this.pushVector(normals, triangle.n1);
                this.pushVector(normals, triangle.n2);
                this.pushVector(normals, triangle.n3);
            }
            else {
                for (var i = 0; i < 3; i++) {
                    this.pushVector(normals, triangle.normal());
                }
            }
        }
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(normals), gl.STATIC_DRAW);
        this.normalBuffer = normalBuffer;
        return normalBuffer;
    }
    createWireframeVertexBuffer() {
        let vertexBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
        var positions = [];
        for (let triangle of this.triangles) {
            this.pushVector(positions, triangle.v1);
            this.pushVector(positions, triangle.v2);
            this.pushVector(positions, triangle.v2);
            this.pushVector(positions, triangle.v3);
            this.pushVector(positions, triangle.v3);
            this.pushVector(positions, triangle.v1);
        }
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(positions), gl.STATIC_DRAW);
        return vertexBuffer;
    }
    pushVector(array, vector) {
        array.push(vector.x);
        array.push(vector.y);
        array.push(vector.z);
    }
    getVertexCount() {
        return this.triangles.length * 3;
    }
}
class Quaternion {
    x;
    y;
    z;
    w;
    constructor(x, y, z, w) {
        this.x = x;
        this.y = y;
        this.z = z;
        this.w = w;
    }
    times(other) {
        return new Quaternion(this.x * other.x - this.y * other.y - this.z * other.z - this.w * other.w, this.x * other.y + other.x * this.y + this.z * other.w - other.z * this.w, this.x * other.z + other.x * this.z + this.w * other.y - other.w * this.y, this.x * other.w + other.x * this.w + this.y * other.z - other.y * this.z);
    }
    toMatrix() {
        return new Matrix4([
            1 - 2 * Math.pow(this.z, 2) - 2 * Math.pow(this.w, 2), 2 * this.y * this.z - 2 * this.w * this.x, 2 * this.y * this.w + 2 * this.z * this.x, 0,
            2 * this.y * this.z + 2 * this.w * this.x, 1 - 2 * Math.pow(this.y, 2) - 2 * Math.pow(this.w, 2), 2 * this.z * this.w - 2 * this.y * this.x, 0,
            2 * this.y * this.w - 2 * this.z * this.x, 2 * this.z * this.w + 2 * this.y * this.x, 1 - 2 * Math.pow(this.y, 2) - 2 * Math.pow(this.z, 2), 0,
            0, 0, 0, 1
        ]);
    }
    static euler(angles) {
        return Quaternion.angleAxis(angles.z, new Vector3(0, 0, 1))
            .times(Quaternion.angleAxis(angles.y, new Vector3(0, 1, 0)))
            .times(Quaternion.angleAxis(angles.x, new Vector3(1, 0, 0)));
    }
    static angleAxis(angle, axis) {
        let theta_half = angle * DEG_TO_RAD * 0.5;
        return new Quaternion(Math.cos(theta_half), axis.x * Math.sin(theta_half), axis.y * Math.sin(theta_half), axis.z * Math.sin(theta_half));
    }
    static identity() {
        return new Quaternion(1, 0, 0, 0);
    }
}
class Ray {
    point;
    direction;
    constructor(point, direction) {
        this.point = point;
        this.direction = direction;
    }
    get(t) {
        return this.point.plus(this.direction.times(t));
    }
    getDistanceToRay(other) {
        var normal = this.direction.cross(other.direction).normalized();
        var d1 = normal.dot(this.point);
        var d2 = normal.dot(other.point);
        return Math.abs(d1 - d2);
    }
    getClosestToPoint(point) {
        return this.direction.dot(this.point.minus(point));
    }
    getClosestToRay(other) {
        var connection = this.direction.cross(other.direction).normalized();
        var planeNormal = connection.cross(other.direction).normalized();
        var planeToOrigin = other.point.dot(planeNormal);
        var result = (-this.point.dot(planeNormal) + planeToOrigin) / this.direction.dot(planeNormal);
        return result;
    }
}
class Triangle {
    v1;
    v2;
    v3;
    constructor(v1, v2, v3, flipped = false) {
        if (flipped) {
            this.v1 = v2;
            this.v2 = v1;
            this.v3 = v3;
        }
        else {
            this.v1 = v1;
            this.v2 = v2;
            this.v3 = v3;
        }
    }
    normal() {
        return this.v3.minus(this.v1).cross(this.v2.minus(this.v1)).normalized();
    }
    getOnEdge1(progress) {
        return Vector3.interpolate(this.v1, this.v2, progress);
    }
    getOnEdge2(progress) {
        return Vector3.interpolate(this.v2, this.v3, progress);
    }
    getOnEdge3(progress) {
        return Vector3.interpolate(this.v3, this.v1, progress);
    }
}
class TriangleWithNormals extends Triangle {
    n1;
    n2;
    n3;
    constructor(v1, v2, v3, n1, n2, n3) {
        super(v1, v2, v3);
        this.n1 = n1;
        this.n2 = n2;
        this.n3 = n3;
    }
}
class Vector3 {
    x;
    y;
    z;
    constructor(x, y, z) {
        this.x = x;
        this.y = y;
        this.z = z;
    }
    times(factor) {
        return new Vector3(this.x * factor, this.y * factor, this.z * factor);
    }
    plus(other) {
        return new Vector3(this.x + other.x, this.y + other.y, this.z + other.z);
    }
    minus(other) {
        return new Vector3(this.x - other.x, this.y - other.y, this.z - other.z);
    }
    dot(other) {
        return this.x * other.x + this.y * other.y + this.z * other.z;
    }
    cross(other) {
        return new Vector3(this.y * other.z - this.z * other.y, this.z * other.x - this.x * other.z, this.x * other.y - this.y * other.x);
    }
    elementwiseMultiply(other) {
        return new Vector3(this.x * other.x, this.y * other.y, this.z * other.z);
    }
    magnitude() {
        return Math.sqrt(Math.pow(this.x, 2) + Math.pow(this.y, 2) + Math.pow(this.z, 2));
    }
    normalized() {
        return this.times(1 / this.magnitude());
    }
    toString() {
        return "(" + this.x + ", " + this.y + ", " + this.z + ")";
    }
    copy() {
        return new Vector3(this.x, this.y, this.z);
    }
    equals(other) {
        return this.x == other.x && this.y == other.y && this.z == other.z;
    }
    floor() {
        return new Vector3(Math.floor(this.x), Math.floor(this.y), Math.floor(this.z));
    }
    toNumber() {
        let layer3D = this.x + this.y + this.z;
        let layer2D = layer3D - this.y;
        return tetrahedralNumber(layer3D) + triangularNumber(layer2D) + this.x;
    }
    static fromNumber(value) {
        let layer3D = inverseTetrahedralNumber(value);
        value -= tetrahedralNumber(layer3D);
        let layer2D = inverseTriangularNumber(value);
        let x = value - triangularNumber(layer2D);
        let y = layer3D - layer2D;
        let z = layer3D - x - y;
        return new Vector3(x, y, z);
    }
    static zero() {
        return new Vector3(0, 0, 0);
    }
    static one() {
        return new Vector3(1, 1, 1);
    }
    static lerp(a, b, progress) {
        return a.plus(b.minus(a).times(progress));
    }
    static isCollinear(a, b) {
        var factor = null;
        if (a.x == 0 || b.x == 0) {
            if (Math.abs(a.x + b.x) > 0.001) {
                return false;
            }
        }
        else {
            factor = a.x / b.x;
        }
        if (a.y == 0 || b.y == 0) {
            if (Math.abs(a.y + b.y) > 0.001) {
                return false;
            }
        }
        else {
            if (factor == null) {
                factor = a.y / b.y;
            }
            else if (Math.abs(factor - a.y / b.y) > 0.001) {
                return false;
            }
        }
        if (a.z == 0 || b.z == 0) {
            if (Math.abs(a.z + b.z) > 0.001) {
                return false;
            }
        }
        else if (factor != null && Math.abs(factor - a.z / b.z) > 0.001) {
            return false;
        }
        return true;
    }
    static interpolate(a, b, t) {
        return a.times(1.0 - t).plus(b.times(t));
    }
}
const RIGHT_FACE_VERTICES = [
    new Vector3(1, 1, 0),
    new Vector3(1, 1, 1),
    new Vector3(1, 0, 1),
    new Vector3(1, 0, 0)
];
const LEFT_FACE_VERTICES = [
    new Vector3(0, 0, 0),
    new Vector3(0, 0, 1),
    new Vector3(0, 1, 1),
    new Vector3(0, 1, 0)
];
const UP_FACE_VERTICES = [
    new Vector3(0, 1, 0),
    new Vector3(0, 1, 1),
    new Vector3(1, 1, 1),
    new Vector3(1, 1, 0)
];
const DOWN_FACE_VERTICES = [
    new Vector3(1, 0, 0),
    new Vector3(1, 0, 1),
    new Vector3(0, 0, 1),
    new Vector3(0, 0, 0)
];
const FORWARD_FACE_VERTICES = [
    new Vector3(1, 0, 1),
    new Vector3(1, 1, 1),
    new Vector3(0, 1, 1),
    new Vector3(0, 0, 1)
];
const BACK_FACE_VERTICES = [
    new Vector3(0, 0, 0),
    new Vector3(0, 1, 0),
    new Vector3(1, 1, 0),
    new Vector3(1, 0, 0)
];
const FACE_DIRECTIONS = [
    new Vector3(1, 0, 0),
    new Vector3(-1, 0, 0),
    new Vector3(0, 1, 0),
    new Vector3(0, -1, 0),
    new Vector3(0, 0, 1),
    new Vector3(0, 0, -1)
];
class VectorDictionary {
    data = {};
    containsKey(key) {
        return key.x in this.data && key.y in this.data[key.x] && key.z in this.data[key.x][key.y];
    }
    get(key) {
        if (!this.containsKey(key)) {
            throw new Error("Dictionary does not contain key: " + key.toString());
        }
        return this.data[key.x][key.y][key.z];
    }
    getOrNull(key) {
        if (!this.containsKey(key)) {
            return null;
        }
        return this.data[key.x][key.y][key.z];
    }
    set(key, value) {
        if (!(key.x in this.data)) {
            this.data[key.x] = {};
        }
        if (!(key.y in this.data[key.x])) {
            this.data[key.x][key.y] = {};
        }
        this.data[key.x][key.y][key.z] = value;
    }
    remove(key) {
        if (key.x in this.data && key.y in this.data[key.x] && key.z in this.data[key.x][key.y]) {
            delete this.data[key.x][key.y][key.z];
        }
    }
    clear() {
        this.data = {};
    }
    *keys() {
        for (let x in this.data) {
            for (let y in this.data[x]) {
                for (let z in this.data[x][y]) {
                    yield new Vector3(parseInt(x), parseInt(y), parseInt(z));
                }
            }
        }
    }
    *values() {
        for (let x in this.data) {
            for (let y in this.data[x]) {
                for (let z in this.data[x][y]) {
                    yield this.data[x][y][z];
                }
            }
        }
    }
    any() {
        for (let x in this.data) {
            for (let y in this.data[x]) {
                for (let z in this.data[x][y]) {
                    return true;
                }
            }
        }
        return false;
    }
}
// Grade8 — salvar arquivos, zip e 3MF.
// Dentro do Claude, o download passa pela capacidade "downloads" (a página não pode
// baixar sozinha). Fora dele (GitHub Pages, arquivo local), usa um link comum.
let downloadsClaude = undefined; // undefined = ainda não perguntou; null = não existe
async function obterDownloads() {
    if (downloadsClaude !== undefined) {
        return downloadsClaude;
    }
    try {
        downloadsClaude = (typeof claude !== "undefined" && claude && claude.use) ? await claude.use("downloads") : null;
    }
    catch (e) {
        downloadsClaude = null;
    }
    return downloadsClaude;
}
function avisar(texto, ms = 3500) {
    let el = document.getElementById("toast");
    if (el == null) {
        return;
    }
    el.textContent = texto;
    el.classList.add("on");
    clearTimeout(avisar.t);
    avisar.t = setTimeout(() => el.classList.remove("on"), ms);
}
async function salvarArquivo(nome, dados) {
    let d = await obterDownloads();
    if (d) {
        try {
            await d.save({ filename: nome, data: dados });
            avisar("Arquivo salvo: " + nome);
        }
        catch (e) {
            let c = e && e.code;
            if (c == "declined")
                avisar("Download cancelado.");
            else if (c == "rate_limited")
                avisar("Já há um download aberto. Tente de novo em instantes.");
            else if (c == "host_unavailable")
                avisar("Este app não salva arquivos. Abra no navegador ou no computador.");
            else
                avisar("Não deu para salvar: " + ((e && e.message) || c || e));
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
function nomeDeArquivo(nome) {
    let n = nome.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
    return n.length ? n : "peca";
}
// ZIP mínimo (método "store", sem compressão).
function zipSemCompressao(arquivos) {
    let enc = new TextEncoder();
    let tab = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++)
            c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
        tab[n] = c >>> 0;
    }
    let crc = (b) => {
        let c = 0xFFFFFFFF;
        for (let i = 0; i < b.length; i++)
            c = tab[(c ^ b[i]) & 255] ^ (c >>> 8);
        return (c ^ 0xFFFFFFFF) >>> 0;
    };
    let partes = [], central = [];
    let off = 0;
    for (let [nome, conteudo] of arquivos) {
        let n = enc.encode(nome);
        let d = typeof conteudo == "string" ? enc.encode(conteudo) : conteudo;
        let c = crc(d);
        let h = new DataView(new ArrayBuffer(30));
        h.setUint32(0, 0x04034b50, true);
        h.setUint16(4, 20, true);
        h.setUint32(14, c, true);
        h.setUint32(18, d.length, true);
        h.setUint32(22, d.length, true);
        h.setUint16(26, n.length, true);
        partes.push(new Uint8Array(h.buffer), n, d);
        let ce = new DataView(new ArrayBuffer(46));
        ce.setUint32(0, 0x02014b50, true);
        ce.setUint16(4, 20, true);
        ce.setUint16(6, 20, true);
        ce.setUint32(16, c, true);
        ce.setUint32(20, d.length, true);
        ce.setUint32(24, d.length, true);
        ce.setUint16(28, n.length, true);
        ce.setUint32(42, off, true);
        central.push(new Uint8Array(ce.buffer), n);
        off += 30 + n.length + d.length;
    }
    let tamC = central.reduce((s, b) => s + b.length, 0);
    let fim = new DataView(new ArrayBuffer(22));
    fim.setUint32(0, 0x06054b50, true);
    fim.setUint16(8, arquivos.length, true);
    fim.setUint16(10, arquivos.length, true);
    fim.setUint32(12, tamC, true);
    fim.setUint32(16, off, true);
    let tudo = [...partes, ...central, new Uint8Array(fim.buffer)];
    let out = new Uint8Array(tudo.reduce((s, b) => s + b.length, 0));
    let p = 0;
    for (let b of tudo) {
        out.set(b, p);
        p += b.length;
    }
    return out;
}
// 3MF a partir dos mesmos triângulos do STL (mm, mesmo sistema de eixos).
function gerar3MF(triangulos, escala, nome) {
    let indice = new Map();
    let vertices = [];
    let tris = [];
    let id = (v) => {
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
    let esc = (s) => s.replace(/[&<>"']/g, ch => "&#" + ch.charCodeAt(0) + ";");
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
function guardarLocal(dados) {
    try {
        localStorage.setItem(CHAVE_LOCAL, JSON.stringify(dados));
    }
    catch (e) { }
}
function lerLocal() {
    try {
        return JSON.parse(localStorage.getItem(CHAVE_LOCAL) || "null");
    }
    catch (e) {
        return null;
    }
}
// Grade8 — conversa com o motor de união (motor.js), em segundo plano quando dá.
class Motor {
    worker = null;
    seq = 0;
    pendentes = new Map();
    pronto;
    naPagina = false;
    constructor() {
        this.pronto = new Promise((ok) => {
            try {
                // mesmo endereço do <script> do motor (com a versão), para não pegar cópia velha do cache
                const tag = document.querySelector('script[src^="motor.js"]');
                this.worker = new Worker(tag ? tag.src : "motor.js");
                const t = setTimeout(() => { this.usarPagina(); ok(); }, 20000);
                this.worker.onmessage = (e) => {
                    const d = e.data;
                    if ("pronto" in d) {
                        clearTimeout(t);
                        if (!d.pronto)
                            this.usarPagina();
                        ok();
                        return;
                    }
                    const p = this.pendentes.get(d.id);
                    if (!p)
                        return;
                    this.pendentes.delete(d.id);
                    if (d.erro)
                        p[1](new Error(d.erro));
                    else
                        p[0](d.r);
                };
                this.worker.onerror = () => { clearTimeout(t); this.usarPagina(); ok(); };
            }
            catch (e) {
                this.usarPagina();
                ok();
            }
        });
    }
    usarPagina() {
        if (this.worker) {
            try {
                this.worker.terminate();
            }
            catch (e) { }
        }
        this.worker = null;
        this.naPagina = true;
    }
    carregarJSCAD() {
        if (window.jscadModeling)
            return Promise.resolve();
        return new Promise((ok, falha) => {
            const s = document.createElement("script");
            s.src = "https://cdn.jsdelivr.net/npm/@jscad/modeling@2.12.5/dist/jscad-modeling.min.js";
            s.onload = () => ok();
            s.onerror = () => falha(new Error("não consegui carregar o motor 3D (JSCAD)"));
            document.head.appendChild(s);
        });
    }
    async chamar(pedido, transferir = []) {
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
function perfilDoEditor(m) {
    const u = m.technicUnit;
    return {
        pino: 2 * m.pinHoleRadius * u,
        rebaixoD: 2 * m.interiorRadius * u,
        rebaixoP: m.pinHoleOffset * u,
        cruz: 4.8, // testado na P1S
        braco: 2 * m.axleHoleSize * u,
        chanfro: 0.5, // testado na P1S
        cheia: (1 - 2 * m.edgeMargin) * u,
        meia: (0.5 - 2 * m.edgeMargin) * u,
        largura: (1 - 2 * m.edgeMargin) * u,
        segs: Math.max(16, m.subdivisionsPerQuarter * 4)
    };
}
// Monta o pedido de união de todas as partes, em mm no referencial do mundo.
function pedidoDeUniao(pr, m) {
    const u = m.technicUnit;
    const solidos = [], vigas = [], cortes = [];
    for (const p of pr.partes) {
        const M = pr.mundo(p);
        if (p.tipo == "blocos") {
            if (!p.part.blocks.any())
                continue;
            const malha = new PartMeshGenerator(parteSemFuros(p.part), m).getMesh();
            const a = new Float32Array(malha.triangles.length * 9);
            let i = 0;
            for (const t of malha.triangles)
                for (const v of [t.v1, t.v2, t.v3]) {
                    const w = M.aplicar(v);
                    a[i++] = w.x * u;
                    a[i++] = w.y * u;
                    a[i++] = w.z * u;
                }
            solidos.push(a);
            for (const c of cortesDaParte(p.part, M, m))
                cortes.push(c);
        }
        else {
            const t = espessuraViga(p.viga, m);
            const spec = JSON.parse(JSON.stringify(p.viga));
            spec.espessura = t;
            vigas.push({ spec, mat: emMM(M, u).vezes(nucleoParaLocalMM(t)).mat4() });
            for (const c of cortesDaViga(p, M, m))
                cortes.push(c);
        }
    }
    return { pedido: { tipo: "unir", solidos, vigas, cortes, pf: perfilDoEditor(m) }, transferir: solidos.map(s => s.buffer) };
}
// Resultado da união (mm, mundo com Y para cima) -> triângulos em unidades Technic
function trianglesDaUniao(r, u) {
    const V = r.vert, T = r.tri, out = [];
    const p = (i) => new Vector3(V[i * 3] / u, V[i * 3 + 1] / u, V[i * 3 + 2] / u);
    for (let i = 0; i < T.length; i += 3)
        out.push(new Triangle(p(T[i]), p(T[i + 1]), p(T[i + 2])));
    return out;
}
// STL binário, com a mesma troca de eixos do Part Designer: (z, x, y) — Z para cima na impressora
function stlDaUniao(r, nome) {
    const V = r.vert, T = r.tri, n = T.length / 3;
    const buf = new ArrayBuffer(84 + 50 * n), dv = new DataView(buf);
    const cab = ("Grade8 " + nome).slice(0, 79);
    for (let i = 0; i < cab.length; i++)
        dv.setUint8(i, cab.charCodeAt(i) & 127);
    dv.setUint32(80, n, true);
    let o = 84;
    const pt = (i) => [V[i * 3 + 2], V[i * 3], V[i * 3 + 1]];
    for (let k = 0; k < T.length; k += 3) {
        const a = pt(T[k]), b = pt(T[k + 1]), c = pt(T[k + 2]);
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const L = Math.hypot(nx, ny, nz) || 1;
        dv.setFloat32(o, nx / L, true);
        dv.setFloat32(o + 4, ny / L, true);
        dv.setFloat32(o + 8, nz / L, true);
        o += 12;
        for (const p of [a, b, c]) {
            dv.setFloat32(o, p[0], true);
            dv.setFloat32(o + 4, p[1], true);
            dv.setFloat32(o + 8, p[2], true);
            o += 12;
        }
        dv.setUint16(o, 0, true);
        o += 2;
    }
    return new Uint8Array(buf);
}
function tdmfDaUniao(r, nome) {
    const V = r.vert, T = r.tri;
    const tris = [];
    // gerar3MF espera unidades Technic no referencial do Part Designer (ele aplica (z, x, y) e a escala)
    const p = (i) => new Vector3(V[i * 3], V[i * 3 + 1], V[i * 3 + 2]);
    for (let i = 0; i < T.length; i += 3)
        tris.push(new Triangle(p(T[i]), p(T[i + 1]), p(T[i + 2])));
    return gerar3MF(tris, 1, nome);
}
// Grade8 — projeto com várias partes.
// Cada parte tem a sua grade (blocos, igual ao Part Designer) ou é uma viga com curvas.
// Uma parte fica solta (posição própria) ou encaixada num furo de outra parte, girada no
// eixo desse furo. Unidades do mundo: 1 = um passo Technic (8 mm), Y para cima.
// ---------- transformações rígidas: p' = R p + t ----------
class Tr {
    R;
    t;
    constructor(R = [1, 0, 0, 0, 1, 0, 0, 0, 1], t = [0, 0, 0]) {
        this.R = R;
        this.t = t;
    }
    static id() { return new Tr(); }
    aplicar(v) {
        const R = this.R;
        return new Vector3(R[0] * v.x + R[1] * v.y + R[2] * v.z + this.t[0], R[3] * v.x + R[4] * v.y + R[5] * v.z + this.t[1], R[6] * v.x + R[7] * v.y + R[8] * v.z + this.t[2]);
    }
    girar(v) {
        const R = this.R;
        return new Vector3(R[0] * v.x + R[1] * v.y + R[2] * v.z, R[3] * v.x + R[4] * v.y + R[5] * v.z, R[6] * v.x + R[7] * v.y + R[8] * v.z);
    }
    // this ∘ b  (aplica b, depois this)
    vezes(b) {
        const a = this.R, c = b.R, R = [];
        for (let i = 0; i < 3; i++)
            for (let j = 0; j < 3; j++)
                R.push(a[i * 3] * c[j] + a[i * 3 + 1] * c[3 + j] + a[i * 3 + 2] * c[6 + j]);
        const t = this.girar(new Vector3(b.t[0], b.t[1], b.t[2]));
        return new Tr(R, [t.x + this.t[0], t.y + this.t[1], t.z + this.t[2]]);
    }
    inversa() {
        const R = this.R;
        const Rt = [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]];
        const inv = new Tr(Rt, [0, 0, 0]);
        const t = inv.girar(new Vector3(this.t[0], this.t[1], this.t[2]));
        inv.t = [-t.x, -t.y, -t.z];
        return inv;
    }
    // matriz 4x4 coluna por coluna (serve para o Matrix4 do Part Designer e para o JSCAD)
    mat4(escala = 1) {
        const R = this.R, t = this.t;
        return [R[0], R[3], R[6], 0, R[1], R[4], R[7], 0, R[2], R[5], R[8], 0, t[0] * escala, t[1] * escala, t[2] * escala, 1];
    }
    matrix4() {
        return new Matrix4(this.mat4());
    }
    static rotacao(eixo, graus) {
        const e = eixo.normalized(), a = graus * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), k = 1 - c;
        const { x, y, z } = e;
        return new Tr([c + x * x * k, x * y * k - z * s, x * z * k + y * s,
            y * x * k + z * s, c + y * y * k, y * z * k - x * s,
            z * x * k - y * s, z * y * k + x * s, c + z * z * k]);
    }
    // base cujas colunas são (e, r, e×r)
    static base(e, r) {
        e = e.normalized();
        r = r.minus(e.times(r.dot(e))).normalized();
        const u = e.cross(r);
        return new Tr([e.x, r.x, u.x, e.y, r.y, u.y, e.z, r.z, u.z]);
    }
    limpo() {
        const q = (v) => Math.abs(v - Math.round(v)) < 1e-9 ? Math.round(v) : v;
        return new Tr(this.R.map(q), this.t.map(q));
    }
}
const v3 = (a) => new Vector3(a[0], a[1], a[2]);
const arr = (v) => [v.x, v.y, v.z];
class Parte {
    id;
    nome;
    tipo;
    part = null; // blocos
    viga = null; // spec da viga (núcleo Grade8)
    livre = Tr.id();
    encaixe = null;
    // caches (não salvos)
    malhaLocal = null;
    malhaViga = null; // já em unidades da parte
    pedindoViga = false;
    versao = 0;
}
// Viga: núcleo em mm (XY deitado, furos em Z) -> unidades da parte (Y para cima, furo 1 na origem)
function vigaParaLocal(x, y, z, t) {
    return new Vector3(x / 8, (z - t / 2) / 8, -y / 8);
}
function espessuraViga(spec, m) {
    const u = m.technicUnit;
    return spec.espessura === "meia" ? (0.5 - 2 * m.edgeMargin) * u : (1 - 2 * m.edgeMargin) * u;
}
function furosDaViga(parte) {
    const c = Grade8.caminhoViga(parte.viga);
    return c.furos.map((f, i) => ({
        p: new Vector3(f.x / 8, 0, -f.y / 8),
        e: new Vector3(0, 1, 0),
        r: new Vector3(Math.cos(f.h), 0, -Math.sin(f.h)),
        nome: "furo " + (i + 1)
    }));
}
class Projeto {
    nome = "";
    partes = [];
    ativa = 0;
    proximo = 1;
    parte(id) {
        for (const p of this.partes)
            if (p.id == id)
                return p;
        return null;
    }
    ativaParte() {
        return this.parte(this.ativa) || this.partes[0];
    }
    novaBlocos(nome, codigo) {
        const p = new Parte();
        p.id = this.proximo++;
        p.nome = nome;
        p.tipo = "blocos";
        p.part = Part.fromString(codigo);
        this.partes.push(p);
        return p;
    }
    novaViga(nome, spec) {
        const p = new Parte();
        p.id = this.proximo++;
        p.nome = nome;
        p.tipo = "viga";
        p.viga = spec;
        this.partes.push(p);
        return p;
    }
    // posição no mundo (sobe pela cadeia de encaixes)
    mundo(p, visitados = []) {
        if (!p.encaixe)
            return p.livre;
        const alvo = this.parte(p.encaixe.alvo);
        if (!alvo || visitados.indexOf(p.id) >= 0)
            return p.livre;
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
    dependentes(p) {
        const out = [];
        const busca = (id) => {
            for (const q of this.partes)
                if (q.encaixe && q.encaixe.alvo == id && out.indexOf(q) < 0) {
                    out.push(q);
                    busca(q.id);
                }
        };
        busca(p.id);
        return out;
    }
    soltar(p) {
        p.livre = this.mundo(p).limpo();
        p.encaixe = null;
    }
    paraJSON() {
        return {
            v: 1, nome: this.nome, ativa: this.ativa,
            partes: this.partes.map(p => ({
                id: p.id, nome: p.nome, tipo: p.tipo,
                blocos: p.tipo == "blocos" ? p.part.toString() : undefined,
                viga: p.tipo == "viga" ? p.viga : undefined,
                livre: { R: p.livre.R, t: p.livre.t },
                encaixe: p.encaixe
            }))
        };
    }
    static deJSON(d) {
        const pr = new Projeto();
        if (!d || !Array.isArray(d.partes) || !d.partes.length)
            throw new Error("projeto vazio");
        for (const q of d.partes) {
            const p = new Parte();
            p.id = +q.id;
            p.nome = String(q.nome || "Parte");
            p.tipo = q.tipo == "viga" ? "viga" : "blocos";
            if (p.tipo == "blocos")
                p.part = Part.fromString(String(q.blocos || ""));
            else
                p.viga = q.viga;
            if (q.livre && Array.isArray(q.livre.R) && q.livre.R.length == 9)
                p.livre = new Tr(q.livre.R.map(Number), q.livre.t.map(Number));
            p.encaixe = q.encaixe || null;
            pr.partes.push(p);
            pr.proximo = Math.max(pr.proximo, p.id + 1);
        }
        pr.ativa = pr.parte(+d.ativa) ? +d.ativa : pr.partes[0].id;
        pr.nome = String(d.nome || "");
        return pr;
    }
    codigo() {
        const json = JSON.stringify(this.paraJSON());
        const b = btoa(unescape(encodeURIComponent(json)));
        return "g8=" + b.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    }
    static deCodigo(c) {
        let b = c.replace(/^g8=/, "").replace(/-/g, "+").replace(/_/g, "/");
        while (b.length % 4)
            b += "=";
        return Projeto.deJSON(JSON.parse(decodeURIComponent(escape(atob(b)))));
    }
}
// ---------- malhas ----------
function transformarMalha(m, M) {
    const out = [];
    for (const t of m.triangles) {
        if (t instanceof TriangleWithNormals) {
            out.push(new TriangleWithNormals(M.aplicar(t.v1), M.aplicar(t.v2), M.aplicar(t.v3), M.girar(t.n1), M.girar(t.n2), M.girar(t.n3)));
        }
        else {
            out.push(new Triangle(M.aplicar(t.v1), M.aplicar(t.v2), M.aplicar(t.v3)));
        }
    }
    return out;
}
// malha indexada em mm (núcleo da viga) -> triângulos nas unidades da parte
function malhaDaViga(vert, tri, t) {
    const tris = [];
    const p = (i) => vigaParaLocal(vert[i * 3], vert[i * 3 + 1], vert[i * 3 + 2], t);
    for (let i = 0; i < tri.length; i += 3)
        tris.push(new Triangle(p(tri[i]), p(tri[i + 1]), p(tri[i + 2])));
    return new Mesh(tris);
}
// furo do cursor de uma parte de blocos (centro do bloco sob o cursor)
function furoDoCursor(bloco, cheio, o) {
    let c = bloco.plus(Vector3.one()).times(0.5);
    if (!cheio)
        c = c.minus(FORWARD[o].times(0.25));
    return { p: c, e: FORWARD[o], r: RIGHT[o], nome: "cursor" };
}
// ---------- para a união (mm no mundo) ----------
function parteSemFuros(part) {
    const nova = new Part();
    for (const pos of part.blocks.keys()) {
        const b = part.blocks.get(pos);
        const tipo = (b.type == BlockType.PinHole || b.type == BlockType.AxleHole) ? BlockType.Solid : b.type;
        nova.blocks.set(pos, new Block(b.orientation, tipo, b.rounded));
    }
    return nova;
}
// mesma posição, com a translação em mm
function emMM(M, u) {
    return new Tr(M.R.slice(), M.t.map(x => x * u));
}
function cortesDaParte(part, M, m) {
    const u = m.technicUnit, out = [];
    const livre = (q, b) => {
        for (let a = 0; a <= 1; a++)
            for (let c = 0; c <= 1; c++)
                if (!part.isSmallBlockFree(q.plus(b.right.times(a)).plus(b.up.times(c))))
                    return false;
        return true;
    };
    for (const pos of part.blocks.keys()) {
        const b = part.blocks.get(pos);
        if (b.type != BlockType.PinHole && b.type != BlockType.AxleHole)
            continue;
        const antes = part.blocks.getOrNull(pos.minus(b.forward));
        if (antes && antes.orientation == b.orientation && antes.type == b.type)
            continue; // não é o início da fila
        let n = 1, fim = pos;
        while (true) {
            const prox = part.blocks.getOrNull(fim.plus(b.forward));
            if (!prox || prox.orientation != b.orientation || prox.type != b.type)
                break;
            fim = fim.plus(b.forward);
            n++;
        }
        const origem = pos.times(0.5).plus(b.right.plus(b.up).times(0.5));
        const local = new Tr([b.right.x, b.up.x, b.forward.x, b.right.y, b.up.y, b.forward.y, b.right.z, b.up.z, b.forward.z], [origem.x, origem.y, origem.z]);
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
function cortesDaViga(parte, M, m) {
    const u = m.technicUnit, t = espessuraViga(parte.viga, m);
    const c = Grade8.caminhoViga(parte.viga);
    const n = c.furos.length, out = [];
    const mapa = parte.viga.furos || {};
    const reb = t >= 6;
    c.furos.forEach((f, i) => {
        let tipo = mapa[i] != null ? mapa[i] : (mapa[i - n] != null ? mapa[i - n] : (parte.viga.padrao || "pino"));
        if (tipo == "nenhum")
            return;
        // referencial do corte no núcleo: X = direção da viga, Z = eixo do furo
        const ch = Math.cos(f.h), sh = Math.sin(f.h);
        const nucleo = new Tr([ch, -sh, 0, sh, ch, 0, 0, 0, 1], [f.x, f.y, 0]);
        const W = emMM(M, u).vezes(nucleoParaLocalMM(t)).vezes(nucleo);
        out.push({ tipo: tipo == "cruz" ? "cruz" : "pino", mat: W.mat4(), L: t, abreIni: true, abreFim: true, face: 0, rebaixo: reb });
    });
    return out;
}
// núcleo da viga (mm) -> parte (mm): (x, y, z) -> (x, z - t/2, -y)
function nucleoParaLocalMM(t) {
    return new Tr([1, 0, 0, 0, 0, 1, 0, -1, 0], [0, -t / 2, 0]);
}
class Block {
    orientation;
    type;
    rounded;
    right;
    up;
    forward;
    isAttachment;
    constructor(orientation, type, rounded) {
        this.orientation = orientation;
        this.type = type;
        this.rounded = rounded;
        this.right = RIGHT[this.orientation];
        this.up = UP[this.orientation];
        this.forward = FORWARD[this.orientation];
        this.isAttachment = this.type == BlockType.Pin || this.type == BlockType.Axle || this.type == BlockType.BallJoint;
    }
}
///<reference path="../geometry/Vector3.ts" />
let CUBE = [
    new Vector3(0, 0, 0),
    new Vector3(0, 0, 1),
    new Vector3(0, 1, 0),
    new Vector3(0, 1, 1),
    new Vector3(1, 0, 0),
    new Vector3(1, 0, 1),
    new Vector3(1, 1, 0),
    new Vector3(1, 1, 1)
];
class Part {
    blocks = new VectorDictionary();
    createSmallBlocks() {
        var result = new VectorDictionary();
        for (let position of this.blocks.keys()) {
            let block = this.blocks.get(position);
            for (let local of CUBE) {
                if (block.forward.dot(local) == 1) {
                    continue;
                }
                result.set(position.plus(local), SmallBlock.createFromLocalCoordinates(block.right.dot(local), block.up.dot(local), position.plus(local), block));
            }
        }
        return result;
    }
    isSmallBlockFree(position) {
        for (let local of CUBE) {
            if (!this.blocks.containsKey(position.minus(local))) {
                continue;
            }
            var block = this.blocks.get(position.minus(local));
            if (block.forward.dot(local) == 1) {
                return false;
            }
        }
        return true;
    }
    clearSingle(position) {
        for (let local of CUBE) {
            if (!this.blocks.containsKey(position.minus(local))) {
                continue;
            }
            var block = this.blocks.get(position.minus(local));
            if (block.forward.dot(local) != 1) {
                this.blocks.remove(position.minus(local));
            }
        }
    }
    clearBlock(position, orientation) {
        for (let local of CUBE) {
            if (FORWARD[orientation].dot(local) != 1) {
                this.clearSingle(position.plus(local));
            }
        }
    }
    isBlockPlaceable(position, orientation, doubleSize) {
        for (let local of CUBE) {
            if (!doubleSize && FORWARD[orientation].dot(local) == 1) {
                continue;
            }
            if (!this.isSmallBlockFree(position.plus(local))) {
                return false;
            }
        }
        return true;
    }
    placeBlockForced(position, block) {
        this.clearBlock(position, block.orientation);
        this.blocks.set(position, block);
    }
    toString() {
        var result = "";
        if (!this.blocks.any()) {
            return result;
        }
        var origin = new Vector3(min(this.blocks.keys(), p => p.x), min(this.blocks.keys(), p => p.y), min(this.blocks.keys(), p => p.z));
        for (let position of this.blocks.keys()) {
            result += position.minus(origin).toNumber().toString(16).toLowerCase();
            let block = this.blocks.get(position);
            let orientationAndRounded = block.orientation == Orientation.X ? "x" : (block.orientation == Orientation.Y ? "y" : "z");
            if (!block.rounded) {
                orientationAndRounded = orientationAndRounded.toUpperCase();
            }
            result += orientationAndRounded;
            result += block.type.toString();
        }
        return result;
    }
    static fromString(s) {
        let XYZ = "xyz";
        let part = new Part();
        var p = 0;
        while (p < s.length) {
            var chars = 1;
            while (XYZ.indexOf(s[p + chars].toLowerCase()) == -1) {
                chars++;
            }
            let position = Vector3.fromNumber(parseInt(s.substr(p, chars), 16));
            p += chars;
            let orientationString = s[p].toString().toLowerCase();
            let orientation = orientationString == "x" ? Orientation.X : (orientationString == "y" ? Orientation.Y : Orientation.Z);
            let rounded = s[p].toLowerCase() == s[p];
            let type = parseInt(s[p + 1]);
            part.blocks.set(position, new Block(orientation, type, rounded));
            p += 2;
        }
        return part;
    }
    getBoundingBox() {
        let defaultPosition = this.blocks.keys().next().value;
        var minX = defaultPosition.x;
        var minY = defaultPosition.y;
        var minZ = defaultPosition.z;
        var maxX = defaultPosition.x;
        var maxY = defaultPosition.y;
        var maxZ = defaultPosition.z;
        for (var position of this.blocks.keys()) {
            var forward = this.blocks.get(position).forward;
            if (position.x < minX) {
                minX = position.x;
            }
            if (position.y < minY) {
                minY = position.y;
            }
            if (position.z < minZ) {
                minZ = position.z;
            }
            if (position.x + (1.0 - forward.x) > maxX) {
                maxX = position.x + (1.0 - forward.x);
            }
            if (position.y + (1.0 - forward.y) > maxY) {
                maxY = position.y + (1.0 - forward.y);
            }
            if (position.z + (1.0 - forward.z) > maxZ) {
                maxZ = position.z + (1.0 - forward.z);
            }
        }
        return [new Vector3(minX, minY, minZ), new Vector3(maxX, maxY, maxZ)];
    }
    getCenter() {
        if (!this.blocks.any()) {
            return Vector3.zero();
        }
        var boundingBox = this.getBoundingBox();
        var min = boundingBox[0];
        var max = boundingBox[1];
        return min.plus(max).plus(Vector3.one()).times(0.5);
    }
    getSize() {
        var boundingBox = this.getBoundingBox();
        var min = boundingBox[0];
        var max = boundingBox[1];
        return Math.max(max.x - min.x, Math.max(max.y - min.y, max.z - min.z)) + 1;
    }
}
class PerpendicularRoundedAdapter {
    isVertical;
    neighbor;
    directionToNeighbor;
    facesForward;
    sourceBlock;
}
class SmallBlock extends Block {
    quadrant;
    position;
    hasInterior;
    perpendicularRoundedAdapter = null;
    localX;
    localY;
    directionX;
    directionY;
    horizontal;
    vertical;
    constructor(quadrant, positon, source) {
        super(source.orientation, source.type, source.rounded);
        this.quadrant = quadrant;
        this.position = positon;
        this.hasInterior = source.type != BlockType.Solid;
        this.localX = localX(this.quadrant);
        this.localY = localY(this.quadrant);
        this.directionX = this.localX == 1 ? 1 : -1;
        this.directionY = this.localY == 1 ? 1 : -1;
        this.horizontal = this.localX == 1 ? RIGHT[this.orientation] : LEFT[this.orientation];
        this.vertical = this.localY == 1 ? UP[this.orientation] : DOWN[this.orientation];
    }
    static createFromLocalCoordinates(localX, localY, position, source) {
        return new SmallBlock(SmallBlock.getQuadrantFromLocal(localX, localY), position, source);
    }
    odd() {
        return this.quadrant == Quadrant.BottomRight || this.quadrant == Quadrant.TopLeft;
    }
    static getQuadrantFromLocal(x, y) {
        if (x == 0) {
            if (y == 0) {
                return Quadrant.BottomLeft;
            }
            else {
                return Quadrant.TopLeft;
            }
        }
        else {
            if (y == 0) {
                return Quadrant.BottomRight;
            }
            else {
                return Quadrant.TopRight;
            }
        }
    }
    getOnCircle(angle, radius = 1) {
        return this.right.times(Math.sin(angle + getAngle(this.quadrant)) * radius).plus(this.up.times(Math.cos(angle + getAngle(this.quadrant)) * radius));
    }
}
class TinyBlock extends SmallBlock {
    exteriorMergedBlocks = 1;
    isExteriorMerged = false;
    interiorMergedBlocks = 1;
    isInteriorMerged = false;
    visibleFaces = null;
    angle;
    isCenter;
    smallBlockPosition;
    constructor(position, source) {
        super(source.quadrant, position, source);
        this.visibleFaces = [true, true, true, true, true, true];
        this.perpendicularRoundedAdapter = source.perpendicularRoundedAdapter;
        this.angle = getAngle(this.quadrant);
        this.smallBlockPosition = new Vector3(Math.floor((position.x + 1) / 3), Math.floor((position.y + 1) / 3), Math.floor((position.z + 1) / 3));
        var localPosition = position.minus(this.smallBlockPosition.times(3));
        this.isCenter = localPosition.dot(this.up) == 0 && localPosition.dot(this.right) == 0;
    }
    getCylinderOrigin(meshGenerator) {
        return this.forward.times(meshGenerator.tinyIndexToWorld(this.forward.dot(this.position)))
            .plus(this.right.times((this.smallBlockPosition.dot(this.right) + (1 - this.localX)) * 0.5))
            .plus(this.up.times((this.smallBlockPosition.dot(this.up) + (1 - this.localY)) * 0.5));
    }
    getExteriorDepth(meshGenerator) {
        return meshGenerator.tinyIndexToWorld(this.forward.dot(this.position) + this.exteriorMergedBlocks) - meshGenerator.tinyIndexToWorld(this.forward.dot(this.position));
    }
    getInteriorDepth(meshGenerator) {
        return meshGenerator.tinyIndexToWorld(this.forward.dot(this.position) + this.interiorMergedBlocks) - meshGenerator.tinyIndexToWorld(this.forward.dot(this.position));
    }
    isFaceVisible(direction) {
        if (direction.x > 0 && direction.y == 0 && direction.z == 0) {
            return this.visibleFaces[0];
        }
        else if (direction.x < 0 && direction.y == 0 && direction.z == 0) {
            return this.visibleFaces[1];
        }
        else if (direction.x == 0 && direction.y > 0 && direction.z == 0) {
            return this.visibleFaces[2];
        }
        else if (direction.x == 0 && direction.y < 0 && direction.z == 0) {
            return this.visibleFaces[3];
        }
        else if (direction.x == 0 && direction.y == 0 && direction.z > 0) {
            return this.visibleFaces[4];
        }
        else if (direction.x == 0 && direction.y == 0 && direction.z < 0) {
            return this.visibleFaces[5];
        }
        else {
            throw new Error("Invalid direction vector.");
        }
    }
    hideFace(direction) {
        if (direction.x > 0 && direction.y == 0 && direction.z == 0) {
            this.visibleFaces[0] = false;
        }
        else if (direction.x < 0 && direction.y == 0 && direction.z == 0) {
            this.visibleFaces[1] = false;
        }
        else if (direction.x == 0 && direction.y > 0 && direction.z == 0) {
            this.visibleFaces[2] = false;
        }
        else if (direction.x == 0 && direction.y < 0 && direction.z == 0) {
            this.visibleFaces[3] = false;
        }
        else if (direction.x == 0 && direction.y == 0 && direction.z > 0) {
            this.visibleFaces[4] = false;
        }
        else if (direction.x == 0 && direction.y == 0 && direction.z < 0) {
            this.visibleFaces[5] = false;
        }
        else {
            throw new Error("Invalid direction vector.");
        }
    }
}
var BlockType;
(function (BlockType) {
    BlockType[BlockType["Solid"] = 0] = "Solid";
    BlockType[BlockType["PinHole"] = 1] = "PinHole";
    BlockType[BlockType["AxleHole"] = 2] = "AxleHole";
    BlockType[BlockType["Pin"] = 3] = "Pin";
    BlockType[BlockType["Axle"] = 4] = "Axle";
    BlockType[BlockType["BallJoint"] = 5] = "BallJoint";
    BlockType[BlockType["BallSocket"] = 6] = "BallSocket";
})(BlockType || (BlockType = {}));
const BLOCK_TYPE = {
    "solid": BlockType.Solid,
    "pinhole": BlockType.PinHole,
    "axlehole": BlockType.AxleHole,
    "pin": BlockType.Pin,
    "axle": BlockType.Axle,
    "balljoint": BlockType.BallJoint,
    "ballsocket": BlockType.BallSocket
};
var Orientation;
(function (Orientation) {
    Orientation[Orientation["X"] = 0] = "X";
    Orientation[Orientation["Y"] = 1] = "Y";
    Orientation[Orientation["Z"] = 2] = "Z";
})(Orientation || (Orientation = {}));
const ORIENTATION = {
    "x": Orientation.X,
    "y": Orientation.Y,
    "z": Orientation.Z
};
const FORWARD = {
    0: new Vector3(1, 0, 0),
    1: new Vector3(0, 1, 0),
    2: new Vector3(0, 0, 1)
};
const RIGHT = {
    0: new Vector3(0, 1, 0),
    1: new Vector3(0, 0, 1),
    2: new Vector3(1, 0, 0)
};
const UP = {
    0: new Vector3(0, 0, 1),
    1: new Vector3(1, 0, 0),
    2: new Vector3(0, 1, 0)
};
const LEFT = {
    0: new Vector3(0, -1, 0),
    1: new Vector3(0, 0, -1),
    2: new Vector3(-1, 0, 0)
};
const DOWN = {
    0: new Vector3(0, 0, -1),
    1: new Vector3(-1, 0, 0),
    2: new Vector3(0, -1, 0)
};
var Quadrant;
(function (Quadrant) {
    Quadrant[Quadrant["TopLeft"] = 0] = "TopLeft";
    Quadrant[Quadrant["TopRight"] = 1] = "TopRight";
    Quadrant[Quadrant["BottomLeft"] = 2] = "BottomLeft";
    Quadrant[Quadrant["BottomRight"] = 3] = "BottomRight";
})(Quadrant || (Quadrant = {}));
function localX(quadrant) {
    return (quadrant == Quadrant.TopRight || quadrant == Quadrant.BottomRight) ? 1 : 0;
}
function localY(quadrant) {
    return (quadrant == Quadrant.TopRight || quadrant == Quadrant.TopLeft) ? 1 : 0;
}
function getAngle(quadrant) {
    switch (quadrant) {
        case Quadrant.TopRight:
            return 0;
        case Quadrant.BottomRight:
            return 90 * DEG_TO_RAD;
        case Quadrant.BottomLeft:
            return 180 * DEG_TO_RAD;
        case Quadrant.TopLeft:
            return 270 * DEG_TO_RAD;
    }
    throw new Error("Unknown quadrant: " + quadrant);
}
class Camera {
    renderers = [];
    transform = Matrix4.getIdentity();
    size = 5;
    frameBuffer;
    normalTexture;
    depthTexture;
    clearColor = new Vector3(0.95, 0.95, 0.95);
    supersample = 1;
    constructor(canvas, supersample = 1) {
        gl = canvas.getContext("webgl");
        if (gl == null) {
            throw new Error("WebGL is not supported.");
        }
        gl.getExtension('WEBGL_depth_texture');
        this.supersample = supersample;
        canvas.width = Math.round(canvas.clientWidth * window.devicePixelRatio) * this.supersample;
        canvas.height = Math.round(canvas.clientHeight * window.devicePixelRatio) * this.supersample;
        this.createBuffers();
    }
    createBuffers() {
        this.normalTexture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, this.normalTexture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.drawingBufferWidth, gl.drawingBufferHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        this.depthTexture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, this.depthTexture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT, gl.canvas.width, gl.canvas.height, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_SHORT, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        this.frameBuffer = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.frameBuffer);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.normalTexture, 0);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.depthTexture, 0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    getProjectionMatrix() {
        return Matrix4.getOrthographicProjection(30, this.size);
    }
    render() {
        gl.clearColor(this.clearColor.x, this.clearColor.y, this.clearColor.z, 1.0);
        gl.colorMask(true, true, true, true);
        gl.clearDepth(1.0);
        gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        gl.enable(gl.CULL_FACE);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        for (var renderer of this.renderers) {
            renderer.render(this);
        }
        gl.colorMask(false, false, false, true);
        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
    }
    onResize() {
        gl.canvas.width = Math.round(gl.canvas.clientWidth * window.devicePixelRatio) * this.supersample;
        gl.canvas.height = Math.round(gl.canvas.clientHeight * window.devicePixelRatio) * this.supersample;
        this.createBuffers();
        this.render();
    }
    getScreenToWorldRay(event) {
        var rect = gl.canvas.getBoundingClientRect();
        var x = event.clientX - rect.left;
        var y = event.clientY - rect.top;
        x = x / gl.canvas.clientWidth * 2 - 1;
        y = y / gl.canvas.clientHeight * -2 + 1;
        let viewSpacePoint = new Vector3(x * this.size / 2 * gl.drawingBufferWidth / gl.drawingBufferHeight, y * this.size / 2, 0);
        let viewSpaceDirection = new Vector3(0, 0, -1);
        let inverseCameraTransform = this.transform.invert();
        return new Ray(inverseCameraTransform.transformPoint(viewSpacePoint), inverseCameraTransform.transformDirection(viewSpaceDirection));
    }
}
class ContourPostEffect {
    shader;
    vertices;
    enabled = true;
    constructor() {
        this.shader = new Shader(COUNTOUR_VERTEX, CONTOUR_FRAGMENT);
        this.shader.setAttribute("vertexPosition");
        this.shader.setUniform("normalTexture");
        this.shader.setUniform("depthTexture");
        this.shader.setUniform("resolution");
        this.vertices = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.vertices);
        var positions = [-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1];
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(positions), gl.STATIC_DRAW);
    }
    render(camera) {
        if (!this.enabled) {
            return;
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, this.vertices);
        gl.vertexAttribPointer(this.shader.attributes["vertexPosition"], 2, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(this.shader.attributes["vertexPosition"]);
        gl.useProgram(this.shader.program);
        gl.depthFunc(gl.ALWAYS);
        gl.depthMask(false);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, camera.normalTexture);
        gl.uniform1i(this.shader.attributes["normalTexture"], 0);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, camera.depthTexture);
        gl.uniform1i(this.shader.attributes["depthTexture"], 1);
        gl.uniform2f(this.shader.attributes["resolution"], gl.drawingBufferWidth, gl.drawingBufferHeight);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.depthFunc(gl.LEQUAL);
        gl.depthMask(true);
    }
}
class MeshRenderer {
    shader;
    vertices;
    normals;
    vertexCount;
    transform;
    color = new Vector3(1, 0, 0);
    alpha = 1;
    enabled = true;
    constructor() {
        this.shader = new Shader(VERTEX_SHADER, FRAGMENT_SHADER);
        this.shader.setAttribute("vertexPosition");
        this.shader.setAttribute("normal");
        this.shader.setUniform("projectionMatrix");
        this.shader.setUniform("modelViewMatrix");
        this.shader.setUniform("albedo");
        this.shader.setUniform("alpha");
        this.transform = Matrix4.getIdentity();
    }
    setMesh(mesh) {
        this.vertexCount = mesh.getVertexCount();
        this.vertices = mesh.createVertexBuffer();
        this.normals = mesh.createNormalBuffer();
    }
    render(camera) {
        if (!this.enabled) {
            return;
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, this.vertices);
        gl.vertexAttribPointer(this.shader.attributes["vertexPosition"], 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(this.shader.attributes["vertexPosition"]);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.normals);
        gl.vertexAttribPointer(this.shader.attributes["normal"], 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(this.shader.attributes["normal"]);
        gl.useProgram(this.shader.program);
        gl.uniformMatrix4fv(this.shader.attributes["projectionMatrix"], false, camera.getProjectionMatrix().elements);
        gl.uniformMatrix4fv(this.shader.attributes["modelViewMatrix"], false, this.transform.times(camera.transform).elements);
        gl.uniform3f(this.shader.attributes["albedo"], this.color.x, this.color.y, this.color.z);
        gl.uniform1f(this.shader.attributes["alpha"], this.alpha);
        gl.drawArrays(gl.TRIANGLES, 0, this.vertexCount);
    }
}
class NormalDepthRenderer {
    shader;
    vertices;
    normals;
    transform;
    vertexCount;
    enabled = true;
    constructor() {
        this.prepareShaders();
        this.transform = Matrix4.getIdentity();
    }
    prepareShaders() {
        this.shader = new Shader(VERTEX_SHADER, NORMAL_FRAGMENT_SHADER);
        this.shader.setAttribute("vertexPosition");
        this.shader.setAttribute("normal");
        this.shader.setUniform("projectionMatrix");
        this.shader.setUniform("modelViewMatrix");
    }
    setMesh(mesh) {
        this.vertexCount = mesh.getVertexCount();
        this.vertices = mesh.createVertexBuffer();
        this.normals = mesh.createNormalBuffer();
    }
    render(camera) {
        if (!this.enabled) {
            return;
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, camera.frameBuffer);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.clearColor(0.5, 0.5, -1.0, 1.0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.vertices);
        gl.vertexAttribPointer(this.shader.attributes["vertexPosition"], 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(this.shader.attributes["vertexPosition"]);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.normals);
        gl.vertexAttribPointer(this.shader.attributes["normal"], 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(this.shader.attributes["normal"]);
        gl.useProgram(this.shader.program);
        gl.uniformMatrix4fv(this.shader.attributes["projectionMatrix"], false, camera.getProjectionMatrix().elements);
        gl.uniformMatrix4fv(this.shader.attributes["modelViewMatrix"], false, this.transform.times(camera.transform).elements);
        gl.drawArrays(gl.TRIANGLES, 0, this.vertexCount);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
}
class Shader {
    program;
    attributes = {};
    loadShader(type, source) {
        let shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            var lines = source.split("\n");
            for (var index = 0; index < lines.length; index++) {
                console.log((index + 1) + ": " + lines[index]);
            }
            throw new Error('An error occurred compiling the shaders: ' + gl.getShaderInfoLog(shader));
        }
        return shader;
    }
    constructor(vertexSource, fragmentSource) {
        const vertexShader = this.loadShader(gl.VERTEX_SHADER, vertexSource);
        const fragmentShader = this.loadShader(gl.FRAGMENT_SHADER, fragmentSource);
        this.program = gl.createProgram();
        gl.attachShader(this.program, vertexShader);
        gl.attachShader(this.program, fragmentShader);
        gl.linkProgram(this.program);
        if (!gl.getProgramParameter(this.program, gl.LINK_STATUS)) {
            throw new Error('Unable to initialize the shader program: ' + gl.getProgramInfoLog(this.program));
        }
    }
    setAttribute(name) {
        this.attributes[name] = gl.getAttribLocation(this.program, name);
    }
    setUniform(name) {
        this.attributes[name] = gl.getUniformLocation(this.program, name);
    }
}
class WireframeBox {
    shader;
    positions;
    transform;
    visible = true;
    color = new Vector3(0.0, 0.0, 1.0);
    alpha = 0.8;
    colorOccluded = new Vector3(0.0, 0.0, 0.0);
    alphaOccluded = 0.15;
    scale = Vector3.one();
    constructor() {
        this.shader = new Shader(SIMPLE_VERTEX_SHADER, COLOR_FRAGMENT_SHADER);
        this.shader.setAttribute("vertexPosition");
        this.shader.setUniform("projectionMatrix");
        this.shader.setUniform("modelViewMatrix");
        this.shader.setUniform("color");
        this.shader.setUniform("scale");
        this.positions = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.positions);
        var positions = [
            -1, -1, -1, -1, -1, +1,
            +1, -1, -1, +1, -1, +1,
            -1, +1, -1, -1, +1, +1,
            +1, +1, -1, +1, +1, +1,
            -1, -1, -1, -1, +1, -1,
            -1, -1, +1, -1, +1, +1,
            +1, -1, -1, +1, +1, -1,
            +1, -1, +1, +1, +1, +1,
            -1, -1, -1, +1, -1, -1,
            -1, +1, -1, +1, +1, -1,
            -1, -1, +1, +1, -1, +1,
            -1, +1, +1, +1, +1, +1
        ];
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(positions), gl.STATIC_DRAW);
    }
    render(camera) {
        if (!this.visible) {
            return;
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, this.positions);
        gl.vertexAttribPointer(this.shader.attributes["vertexPosition"], 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(this.shader.attributes["vertexPosition"]);
        gl.useProgram(this.shader.program);
        gl.uniformMatrix4fv(this.shader.attributes["projectionMatrix"], false, camera.getProjectionMatrix().elements);
        gl.uniformMatrix4fv(this.shader.attributes["modelViewMatrix"], false, this.transform.times(camera.transform).elements);
        gl.uniform3f(this.shader.attributes["scale"], this.scale.x, this.scale.y, this.scale.z);
        gl.depthFunc(gl.GREATER);
        gl.depthMask(false);
        gl.uniform4f(this.shader.attributes["color"], this.colorOccluded.x, this.colorOccluded.y, this.colorOccluded.z, this.alphaOccluded);
        gl.drawArrays(gl.LINES, 0, 24);
        gl.depthFunc(gl.LEQUAL);
        gl.depthMask(true);
        gl.uniform4f(this.shader.attributes["color"], this.color.x, this.color.y, this.color.z, this.alpha);
        gl.drawArrays(gl.LINES, 0, 24);
    }
}
class WireframeRenderer {
    shader;
    vertices;
    vertexCount;
    transform;
    enabled = true;
    color = new Vector3(0.0, 0.0, 0.0);
    alpha = 0.5;
    constructor() {
        this.shader = new Shader(SIMPLE_VERTEX_SHADER, COLOR_FRAGMENT_SHADER);
        this.shader.setAttribute("vertexPosition");
        this.shader.setUniform("projectionMatrix");
        this.shader.setUniform("modelViewMatrix");
        this.shader.setUniform("color");
        this.shader.setUniform("scale");
        this.transform = Matrix4.getIdentity();
    }
    setMesh(mesh) {
        this.vertexCount = mesh.getVertexCount() * 2;
        this.vertices = mesh.createWireframeVertexBuffer();
    }
    render(camera) {
        if (!this.enabled) {
            return;
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, this.vertices);
        gl.vertexAttribPointer(this.shader.attributes["vertexPosition"], 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(this.shader.attributes["vertexPosition"]);
        gl.useProgram(this.shader.program);
        gl.uniformMatrix4fv(this.shader.attributes["projectionMatrix"], false, camera.getProjectionMatrix().elements);
        gl.uniformMatrix4fv(this.shader.attributes["modelViewMatrix"], false, this.transform.times(camera.transform).elements);
        gl.uniform3f(this.shader.attributes["scale"], 1, 1, 1);
        gl.uniform4f(this.shader.attributes["color"], this.color.x, this.color.y, this.color.z, this.alpha);
        gl.drawArrays(gl.LINES, 0, this.vertexCount);
    }
}
const VERTEX_SHADER = `
    attribute vec4 vertexPosition;
    attribute vec4 normal;

    uniform mat4 modelViewMatrix;
    uniform mat4 projectionMatrix;

    varying vec3 v2fNormal;

    void main() {
        v2fNormal = (modelViewMatrix * vec4(normal.xyz, 0.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vertexPosition;
    }
`;
const FRAGMENT_SHADER = `
    precision mediump float;

    const vec3 lightDirection = vec3(-0.7, -0.7, 0.14);
    const float ambient = 0.2;
    const float diffuse = 0.8;
    const float specular = 0.3;
    const vec3 viewDirection = vec3(0.0, 0.0, 1.0);

    varying vec3 v2fNormal;

    uniform vec3 albedo;
    uniform float alpha;

    void main() {
        vec3 color = albedo * (ambient
             + diffuse * (0.5 + 0.5 * dot(lightDirection, v2fNormal))
             + specular * pow(max(0.0, dot(reflect(-lightDirection, v2fNormal), viewDirection)), 2.0));

        gl_FragColor = vec4(color.r, color.g, color.b, alpha);
    }
`;
const NORMAL_FRAGMENT_SHADER = `
    precision mediump float;

    varying vec3 v2fNormal;

    void main() {
        vec3 normal = vec3(0.5) + 0.5 * normalize(v2fNormal);
        gl_FragColor = vec4(normal, 1.0);
    }
`;
const COUNTOUR_VERTEX = `
    attribute vec2 vertexPosition;

    varying vec2 uv;

    void main() {
        uv = vertexPosition / 2.0 + vec2(0.5);
        gl_Position = vec4(vertexPosition, 0.0, 1.0);
    }
`;
const CONTOUR_FRAGMENT = `
    precision mediump float;

    uniform sampler2D normalTexture;
    uniform sampler2D depthTexture;
    uniform vec2 resolution;

    varying vec2 uv;
    
    const float NORMAL_THRESHOLD = 0.5;

    vec3 getNormal(vec2 uv) {
        vec4 sample = texture2D(normalTexture, uv);
        return 2.0 * sample.xyz - vec3(1.0);
    }

    float getDepth(vec2 uv) {
        return texture2D(depthTexture, uv).r;
    }

    bool isContour(vec2 uv, float referenceDepth, vec3 referenceNormal) {
        float depth = getDepth(uv);
        vec3 normal = getNormal(uv);
        float angle = abs(referenceNormal.z);
        
        float threshold = mix(0.005, 0.0001, pow(-referenceNormal.z, 0.5));

        if (abs(depth - referenceDepth) > threshold) {
            return true;
        }

        if (abs(dot(normal, referenceNormal)) < NORMAL_THRESHOLD) {
            return true;
        }

        return false;
    }

    void main() {
        vec2 pixelSize = vec2(1.0 / resolution.x, 1.0 / resolution.y);

        float depth = getDepth(uv);
        vec3 normal = getNormal(uv);

        float count = 0.0;

        for (float x = -1.0; x <= 1.0; x++) {
            for (float y = -1.0; y <= 1.0; y++) {
                if ((x != 0.0 || y != 0.0) && isContour(uv + pixelSize * vec2(x, y), depth, normal)) {
                    count++;
                }
            }
        }
        float contour = count == 1.0 ? 0.0 : (count - 0.2) / 5.0;
        
        gl_FragColor = vec4(vec3(0.0), contour);
    }
`;
const SIMPLE_VERTEX_SHADER = `
    attribute vec4 vertexPosition;

    uniform mat4 modelViewMatrix;
    uniform mat4 projectionMatrix;

    uniform vec3 scale;

    void main() {
        gl_Position = projectionMatrix * modelViewMatrix * vec4((vertexPosition.xyz * scale), vertexPosition.a);
    }
`;
const COLOR_FRAGMENT_SHADER = `
    precision mediump float;

    uniform vec4 color;

    void main() {
        gl_FragColor = color;
    }
`;
