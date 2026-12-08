// Cotizaciones: consultar, filtrar, marcar como contactada y registrar el retiro del consentimiento
// comercial. Herramienta LOCAL del propietario: usa la conexión de administración de backend/.env.admin.
// Muestra los datos en la terminal; no los exporta. Nunca se importa desde src/ ni se despliega.
// Uso: npm run leads -- list --status PENDING
import { terminalAsk } from './lib/confirm.js';
import { runLeads } from './lib/leads-run.js';

const code = await runLeads(process.argv.slice(2), {
  env: process.env,
  ask: terminalAsk(),
  out: (line) => console.log(line),
});
process.exit(code);
