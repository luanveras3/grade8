# Grade8

Modelador de peças compatíveis com LEGO® Technic para impressão 3D, no navegador.

- **Blocos** (`blocos/`): editor bloco a bloco, adaptado do [Part Designer](https://github.com/marian42/partdesigner) de Marian Kleineberg (MIT). Medidas padrão testadas na Bambu Lab P1S com PLA, interface em português, exporta STL, 3MF e peça do BrickLink Studio, funciona no celular.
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
