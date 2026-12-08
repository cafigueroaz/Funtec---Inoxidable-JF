// Carga del catálogo (categorías, servicios, productos y galería) desde backend/data/catalog/.
// Herramienta LOCAL del propietario: usa la conexión de administración de backend/.env.admin.
// Nunca se importa desde src/ ni se despliega. Uso: npm run catalog:load -- --dry-run
import path from 'node:path';
import { terminalAsk } from './lib/confirm.js';
import { runLoadCatalog } from './lib/load-catalog-run.js';

const code = await runLoadCatalog(process.argv.slice(2), {
  env: process.env,
  ask: terminalAsk(),
  out: (line) => console.log(line),
  repoRoot: path.resolve(process.cwd(), '..'),
});
process.exit(code);
