import { createPrismaClient, type PrismaClient } from '../../src/lib/prisma.js';
import { AdminEnvError, isLocalDatabase, requireAdminDatabaseUrl } from './admin-env.js';
import { confirmWrite, type Ask } from './confirm.js';
import {
  countActiveMarketing,
  findLead,
  formatDetail,
  formatRow,
  LEAD_STATUSES,
  LeadsError,
  listLeads,
  markContacted,
  MARKETING_FILTERS,
  NOTIFICATION_STATUSES,
  withdrawMarketing,
  type LeadFilters,
} from './leads-core.js';

export type LeadsDeps = {
  env: NodeJS.ProcessEnv;
  ask: Ask;
  out: (line: string) => void;
  /** Solo para pruebas. */
  prisma?: PrismaClient;
};

const USAGE = [
  'Uso: npm run leads -- <comando>',
  '  list [--status PENDING|CONTACTED|CLOSED] [--notification PENDING|SENDING|SENT|FAILED]',
  '       [--from AAAA-MM-DD] [--to AAAA-MM-DD] [--product <slug>] [--service <slug>]',
  '       [--marketing yes|no|withdrawn] [--limit N]     consulta y filtra',
  '  show <id>                                           detalle de una cotización (id o prefijo de 8+ caracteres)',
  '  contact <id>                                        la marca como CONTACTADA',
  '  withdraw-marketing <teléfono>                       registra el retiro del consentimiento comercial',
];

function oneOf<T extends string>(name: string, value: string, allowed: readonly T[]): T {
  if (!(allowed as readonly string[]).includes(value)) throw new LeadsError(`${name} debe ser uno de: ${allowed.join(', ')}.`);
  return value as T;
}

/** AAAA-MM-DD en hora de Colombia (UTC-5, sin horario de verano). */
function bogotaDay(name: string, value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new LeadsError(`${name} debe tener la forma AAAA-MM-DD.`);
  const date = new Date(`${value}T00:00:00-05:00`);
  if (Number.isNaN(date.getTime())) throw new LeadsError(`${name} no es una fecha válida.`);
  return date;
}

export function parseFilters(args: string[]): LeadFilters {
  const filters: LeadFilters = { limit: 20 };
  for (let i = 0; i < args.length; i++) {
    const flag = args[i]!;
    const value = args[++i];
    if (value === undefined) throw new LeadsError(`Falta el valor de ${flag}.`);
    switch (flag) {
      case '--status': filters.status = oneOf('--status', value, LEAD_STATUSES); break;
      case '--notification': filters.notification = oneOf('--notification', value, NOTIFICATION_STATUSES); break;
      case '--marketing': filters.marketing = oneOf('--marketing', value, MARKETING_FILTERS); break;
      case '--from': filters.from = bogotaDay('--from', value); break;
      case '--to': filters.to = new Date(bogotaDay('--to', value).getTime() + 24 * 60 * 60 * 1000); break; // inclusivo
      case '--product': filters.productSlug = value; break;
      case '--service': filters.serviceSlug = value; break;
      case '--limit': {
        if (!/^\d+$/.test(value) || Number(value) < 1) throw new LeadsError('--limit debe ser un entero positivo.');
        filters.limit = Number(value);
        break;
      }
      default: throw new LeadsError(`Opción desconocida: ${flag}`);
    }
  }
  return filters;
}

/** Punto de entrada de scripts/leads.ts. Devuelve el código de salida. */
export async function runLeads(argv: string[], deps: LeadsDeps): Promise<number> {
  const { out } = deps;
  const [command, ...rest] = argv;
  if (!command || !['list', 'show', 'contact', 'withdraw-marketing'].includes(command)) {
    for (const line of USAGE) out(line);
    return 2;
  }

  let ownPrisma: PrismaClient | undefined;
  try {
    const url = deps.prisma ? undefined : requireAdminDatabaseUrl(deps.env);
    const prisma = deps.prisma ?? (ownPrisma = createPrismaClient(url!));
    // Con una base inyectada (pruebas) se usa la URL del entorno, si hay, para decidir si es local.
    const checkedUrl = url ?? deps.env['ADMIN_DATABASE_URL'];
    const isLocal = checkedUrl ? isLocalDatabase(checkedUrl) : true;

    if (command === 'list') {
      const rows = await listLeads(prisma, parseFilters(rest));
      out(`Base de datos: ${isLocal ? 'LOCAL' : 'NO LOCAL (producción)'}. Cotizaciones: ${rows.length}`);
      for (const row of rows) out(formatRow(row));
      return 0;
    }

    const argument = rest[0];
    if (!argument || rest.length > 1) {
      for (const line of USAGE) out(line);
      return 2;
    }

    if (command === 'show') {
      for (const line of formatDetail(await findLead(prisma, argument))) out(line);
      return 0;
    }

    if (command === 'contact') {
      const lead = await findLead(prisma, argument);
      if (lead.status !== 'PENDING') {
        out(`La cotización ${lead.id.slice(0, 8)} ya está ${lead.status}: no se cambia.`);
        return 1;
      }
      out(formatRow(lead));
      if (!(await confirmWrite(deps.ask, isLocal, 'Se marcará como CONTACTADA.'))) {
        out('Cancelado. No se cambió nada.');
        return 1;
      }
      out((await markContacted(prisma, lead.id)) ? 'Marcada como CONTACTADA.' : 'No se cambió: ya no estaba pendiente.');
      return 0;
    }

    // withdraw-marketing
    const { phone, count } = await countActiveMarketing(prisma, argument);
    if (count === 0) {
      out(`El teléfono ${phone} no tiene consentimiento comercial vigente: no hay nada que retirar.`);
      return 0;
    }
    if (!(await confirmWrite(deps.ask, isLocal, `Se registrará el retiro del consentimiento comercial en ${count} cotización(es) de ${phone}. No se borra nada.`))) {
      out('Cancelado. No se cambió nada.');
      return 1;
    }
    out(`Retiro registrado en ${await withdrawMarketing(prisma, phone)} cotización(es).`);
    return 0;
  } catch (error) {
    out(error instanceof LeadsError || error instanceof AdminEnvError ? error.message : `Error: ${error instanceof Error ? error.message : 'desconocido'}`);
    return 1;
  } finally {
    await ownPrisma?.$disconnect();
  }
}
