// Limpieza de texto que escribe el cliente (web-security-review, "Validación de entrada").
// No se convierte a HTML: se guarda como texto y se escapa al mostrarlo.

// Controles C0 (salvo \t \n \r) y C1, DEL, y caracteres invisibles que cambian cómo se ve un texto
// (espacios de ancho cero, marcas y anulaciones de dirección, BOM).
// Los caracteres de control y los invisibles son justamente lo que esta expresión busca y elimina.
// eslint-disable-next-line no-control-regex
const INVISIBLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

/** Texto de una sola línea: sin controles, saltos ni tabulaciones; espacios recortados y colapsados. */
export function cleanLine(value: string): string {
  return value.normalize('NFC').replace(INVISIBLE, '').replace(/\s+/g, ' ').trim();
}

/** Texto de varias líneas (el mensaje): conserva los saltos de línea, pero no los excesos. */
export function cleanMultiline(value: string): string {
  return value
    .normalize('NFC')
    .replace(INVISIBLE, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Cuenta enlaces en un texto: direcciones con http(s):// o que empiezan por www. */
export function countLinks(value: string): number {
  return value.match(/(?:https?:\/\/|www\.)\S+/gi)?.length ?? 0;
}

/** Forma comparable de un texto: minúsculas, espacios colapsados. Sirve para la huella de duplicados. */
export function normalizeForComparison(value: string): string {
  return value.normalize('NFC').toLocaleLowerCase('es-CO').replace(/\s+/g, ' ').trim();
}
