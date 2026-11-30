// Copia o leitor de código de barras (WebAssembly) para public/, para servir
// pelo nosso domínio em vez de depender de CDN externa. Roda no postinstall.
import { copyFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const origem = fileURLToPath(new URL("../node_modules/zxing-wasm/dist/reader/zxing_reader.wasm", import.meta.url));
const destinoDir = fileURLToPath(new URL("../public/vendor/", import.meta.url));
mkdirSync(destinoDir, { recursive: true });
copyFileSync(origem, `${destinoDir}zxing_reader.wasm`);
console.log("✓ public/vendor/zxing_reader.wasm atualizado");
