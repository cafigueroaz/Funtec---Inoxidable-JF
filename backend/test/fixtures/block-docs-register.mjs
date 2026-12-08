// Se pasa a Node con --import: registra el gancho de block-docs-hooks.mjs.
import { register } from 'node:module';

register('./block-docs-hooks.mjs', import.meta.url);
