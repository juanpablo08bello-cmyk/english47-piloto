// Voces pregrabadas (Kokoro, modelo libre). La app no depende de ninguna clave para hablar.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
export const GUIA = 'guia';                              // La voz que da el ejemplo.
export const CLIENTES_VOZ = { f: ['f1', 'f2'], m: ['m1', 'm2'] };
export const claveVoz = (texto, voz) => createHash('sha1').update(`${voz}|${texto.trim()}`).digest('hex').slice(0, 16);
const indice = new URL('../medios/voz/indice.txt', import.meta.url);
export const GRABADAS = new Set(existsSync(indice) ? readFileSync(indice, 'utf8').split('\n').filter(Boolean) : []);
export const urlVoz = (texto, voz = GUIA) => { if (!texto) return null; const k = claveVoz(texto, voz); return GRABADAS.has(k) ? `/voz/${k.slice(0, 2)}/${k}.mp3` : null; };
