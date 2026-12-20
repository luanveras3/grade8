// Monta a pasta docs/ (o site) a partir de blocos/ e vigas/.
import { cpSync, readFileSync, writeFileSync } from "node:fs";
for (const f of ["index.html", "app.css", "motor.js", "LICENSE.txt"]) cpSync(`blocos/${f}`, `docs/${f}`);
writeFileSync("docs/app.js", readFileSync("blocos/app.js", "utf8").replace(/\n\/\/# sourceMappingURL=.*\n?$/, "\n"));
for (const f of ["vigas.html", "core.js", "worker.js"]) cpSync(`vigas/${f}`, `docs/${f}`);
cpSync("vigas/core.js", "blocos/core.js"); // para testar blocos/ direto num servidor local
console.log("docs/ atualizado");
