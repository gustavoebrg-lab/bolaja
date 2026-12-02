// Recria public/img/* a partir de data/img-b64.json (imagens pequenas guardadas como texto).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const root = new URL('../', import.meta.url);
const imgs = JSON.parse(readFileSync(new URL('data/img-b64.json', root), 'utf8'));
mkdirSync(new URL('public/img/', root), { recursive: true });
for (const [name, b64] of Object.entries(imgs)) writeFileSync(new URL(`public/img/${name}`, root), Buffer.from(b64, 'base64'));
console.log(`Imagens restauradas: ${Object.keys(imgs).length}`);
