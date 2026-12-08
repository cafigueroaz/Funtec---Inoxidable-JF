import type { MailMessage } from '../lib/mailer.js';

/** Lo que el worker lee de una cotización para armar el aviso. */
export type LeadEmailData = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  vehicleBrand: string | null;
  vehicleModel: string | null;
  message: string;
  marketingConsent: boolean;
  createdAt: Date;
  /** Producto o servicio por el que preguntó, con el nombre del catálogo. */
  target: { kind: 'product' | 'service'; name: string } | null;
};

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Todo lo que escribió el cliente pasa por aquí antes de entrar al HTML del correo. */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char] ?? char);
}

const dateFormat = new Intl.DateTimeFormat('es-CO', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'America/Bogota',
});

function row(label: string, value: string): string {
  return `<tr><td style="padding:4px 12px 4px 0;color:#555;vertical-align:top;white-space:nowrap">${label}</td><td style="padding:4px 0">${value}</td></tr>`;
}

/**
 * Arma el aviso de una cotización. El asunto no lleva nada escrito por el cliente (solo el nombre
 * del producto o servicio, que sale del catálogo) y el cuerpo escapa todo el texto del cliente.
 */
export function buildLeadEmail(lead: LeadEmailData): MailMessage {
  const subject = lead.target ? `Nueva cotización: ${lead.target.name}` : 'Nueva cotización de la web';

  const vehicle = [lead.vehicleBrand, lead.vehicleModel].filter((part): part is string => Boolean(part)).join(' ');
  const rows = [
    row('Nombre', escapeHtml(lead.name)),
    row('Teléfono', escapeHtml(lead.phone)),
    ...(lead.email ? [row('Correo', escapeHtml(lead.email))] : []),
    ...(lead.target ? [row(lead.target.kind === 'product' ? 'Producto' : 'Servicio', escapeHtml(lead.target.name))] : []),
    ...(vehicle ? [row('Vehículo', escapeHtml(vehicle))] : []),
    row('Mensaje', escapeHtml(lead.message).replace(/\n/g, '<br>')),
    row('Información comercial', lead.marketingConsent ? 'Sí la autoriza' : 'No'),
    row('Recibida', escapeHtml(dateFormat.format(lead.createdAt))),
    row('Referencia', escapeHtml(lead.id)),
  ];

  const html = [
    '<!doctype html>',
    '<html lang="es"><body style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#111">',
    '<h2 style="margin:0 0 12px">Nueva cotización desde la web de FUNTEC</h2>',
    `<table role="presentation" style="border-collapse:collapse">${rows.join('')}</table>`,
    '<p style="color:#555;font-size:13px;margin-top:16px">Responde directamente al cliente por teléfono o WhatsApp. ',
    'Si recibes este aviso dos veces con la misma referencia, es un reenvío del sistema: se atiende una sola vez.</p>',
    '</body></html>',
  ].join('');

  return { subject, html };
}
