# Grade8

Modelador de peças compatíveis com LEGO® Technic para impressão 3D, no navegador.

- **Blocos** (`blocos/`): editor bloco a bloco, adaptado do [Part Designer](https://github.com/marian42/partdesigner) de Marian Kleineberg (MIT). A peça é feita de **partes**: cada parte de blocos tem a própria grade, e qualquer parte pode ser presa num furo de outra e girada em qualquer ângulo (36,87°, 53,13°, 90°…). Também aceita partes do tipo **viga curva**. Ao salvar, o motor (`blocos/motor.js`, JSCAD) une todas as partes e recorta os furos de novo, para nenhum ficar tapado. Exporta STL, 3MF e peça do BrickLink Studio; funciona no celular.
- **Vigas e curvas** (`vigas/`): vigas com trechos retos e curvos, ângulos na grade, suportes com parede. Usa JSCAD e three.js por CDN.

## Medidas testadas (P1S, PLA)

| | |
|---|---|
| Furo de pino | Ø4,9 mm, rebaixo Ø6,2 × 0,9 mm nas duas pontas |
| Furo em cruz | 4,8 × 4,8 mm, braço 1,9 mm |
| Passo | 8 mm |

## Montar

```
npm install
npm run build
```

O site pronto fica em `docs/` (dá para servir pelo GitHub Pages, pasta `/docs`).

## Licença

MIT. O código do Part Designer é © 2019 Marian Kleineberg; veja `LICENSE`.
LEGO® é marca registrada do LEGO Group, que não patrocina nem endossa este projeto.
