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

	public enforceConstraints() {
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
const ORIGINAL_PART_DESIGNER: { [nome: string]: number } = {
	interiorRadius: 3.2, pinHoleRadius: 2.475, pinHoleOffset: 0.89, axleHoleSize: 1.01
};
