import { describe, expect, it } from 'vitest';
import { buildLeadEmail, escapeHtml, type LeadEmailData } from './email.js';

const lead: LeadEmailData = {
  id: '0190aaaa-bbbb-7ccc-8ddd-eeeeffff0000',
  name: 'Cliente de Prueba',
  phone: '+573001234567',
  email: 'cliente@example.com',
  vehicleBrand: null,
  vehicleModel: null,
  message: 'Necesito cotizar una pieza.\nGracias.',
  marketingConsent: false,
  createdAt: new Date('2026-12-08T15:30:00Z'),
  target: { kind: 'product', name: 'Bumper de ejemplo' },
};

describe('escapeHtml', () => {
  it('escapa los cinco caracteres peligrosos', () => {
    expect(escapeHtml(`<a href="x" onclick='y'>&</a>`)).toBe('&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
  });
});

describe('buildLeadEmail', () => {
  it('lleva los datos de la cotización, la referencia y la hora de Colombia', () => {
    const { subject, html } = buildLeadEmail(lead);
    expect(subject).toBe('Nueva cotización: Bumper de ejemplo');
    for (const text of ['Cliente de Prueba', '+573001234567', 'cliente@example.com', 'Bumper de ejemplo', lead.id, '10:30']) {
      expect(html).toContain(text);
    }
    expect(html).toContain('Necesito cotizar una pieza.<br>Gracias.');
  });

  it('sin producto ni servicio usa un asunto fijo', () => {
    expect(buildLeadEmail({ ...lead, target: null }).subject).toBe('Nueva cotización de la web');
  });

  it('omite lo que el cliente no escribió', () => {
    const { html } = buildLeadEmail({ ...lead, email: null, target: null });
    expect(html).not.toContain('Correo');
    expect(html).not.toContain('Vehículo');
    expect(html).not.toContain('Producto');
  });

  it('une marca y modelo del vehículo cuando existen', () => {
    expect(buildLeadEmail({ ...lead, vehicleBrand: 'Marca X', vehicleModel: 'Modelo Y' }).html).toContain('Marca X Modelo Y');
    expect(buildLeadEmail({ ...lead, vehicleModel: 'Solo modelo' }).html).toContain('Solo modelo');
  });

  it('escapa todo lo que escribió el cliente', () => {
    const attack = '<script>alert(1)</script><img src=x onerror=alert(2)>';
    const { html } = buildLeadEmail({
      ...lead,
      name: attack,
      phone: attack,
      email: attack,
      vehicleBrand: attack,
      message: attack,
    });
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('el asunto no incluye nada escrito por el cliente', () => {
    const { subject } = buildLeadEmail({ ...lead, name: 'Pepe\r\nBcc: otro@example.com', message: 'Subject: hola\r\nBcc: x@example.com' });
    expect(subject).toBe('Nueva cotización: Bumper de ejemplo');
    expect(subject).not.toMatch(/[\r\n]/);
  });
});
