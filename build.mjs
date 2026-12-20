// Monta a pasta docs/ (o site) a partir de blocos/ e vigas/.
import { cpSync, readFileSync, writeFileSync } from "node:fs";
for (const f of ["index.html", "app.css", "LICENSE.txt"]) cpSync(`blocos/${f}`, `docs/${f}`);
writeFileSync("docs/app.js", readFileSync("blocos/app.js", "utf8").replace(/\n\/\/# sourceMappingURL=.*\n?$/, "\n"));
for (const f of ["vigas.html", "core.js", "worker.js"]) cpSync(`vigas/${f}`, `docs/${f}`);
console.log("docs/ atualizado");
