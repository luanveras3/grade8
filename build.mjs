// Monta a pasta docs/ (o site) a partir de blocos/ e vigas/.
// Os scripts ganham ?v=<hash> no HTML, para o navegador não usar versão velha do cache.
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const hash = f => createHash("sha256").update(readFileSync(f)).digest("hex").slice(0, 10);
for (const f of ["app.css", "motor.js", "LICENSE.txt"]) cpSync(`blocos/${f}`, `docs/${f}`);
writeFileSync("docs/app.js", readFileSync("blocos/app.js", "utf8").replace(/\n\/\/# sourceMappingURL=.*\n?$/, "\n"));
for (const f of ["core.js", "worker.js"]) cpSync(`vigas/${f}`, `docs/${f}`);
const versionar = (html) => html.replace(/(src|href)="((?:app|core|motor)\.(?:js|css))"/g, (m, a, f) =>
  `${a}="${f}?v=${hash("docs/" + f)}${f == "motor.js" ? "&amp;c=" + hash("docs/core.js") : ""}"`);
writeFileSync("docs/index.html", versionar(readFileSync("blocos/index.html", "utf8")));
writeFileSync("docs/vigas.html", versionar(readFileSync("vigas/vigas.html", "utf8")));
cpSync("vigas/core.js", "blocos/core.js"); // para testar blocos/ direto num servidor local
console.log("docs/ atualizado");
